// Hiking mapa — Real WebGL 3D Mountain Relief Engine (Zero-dependency, Offline-capable)
// Activates ONLY in free browsing mode via two-finger vertical drag (touch) or middle-mouse drag (PC).
// Zero 2D/3D icon buttons; tilting flat (~0 deg) or pressing Back/Esc smoothly returns to exact 2D Leaflet.

(function () {
  'use strict';

  const DEG = Math.PI / 180;
  const EARTH_R = 6378137;
  const MAX_LAT = 82;
  const FOV_DEG = 46;

  // Engine state
  let active = false;
  let wrapEl = null, glCvs = null, hudCvs = null, hudCtx = null;
  let gl = null, isWebGL2 = false, isSoftwareGl = false;
  let skyProg = null, terProg = null;
  let skyVbo = null, terVbo = null, terIbo = null, terIndexCount = 0;
  let terTex = null, terAnisoExt = null, terMaxAniso = 1;
  let texCanvas = null, texCtx = null;
  let rafId = 0, pendingRender = false, afterDrawLock = false;
  let guardTimer = 0, rebuildTimer = 0;

  // Camera state (synced to Leaflet center/zoom on entry and exit)
  const cam = {
    lat: 43.85,
    lon: 18.41,
    zoom: 13,
    pitchDeg: 0,
    bearingDeg: 0
  };

  // Terrain patch state (local ENU meters relative to patch origin)
  const patch = {
    lat: 0,
    lon: 0,
    zoom: 0,
    layerIdx: -1,
    halfSpanM: 6000,
    gridN: 113,
    elevGrid: null,      // Float32Array(gridN * gridN)
    minElevM: 0,
    maxElevM: 1000,
    centerElevM: 500,
    exag: 1.35,
    demReady: false,
    texTilesDrawn: 0,
    buildSeq: 0,
    labels: []           // Cached 3D feature labels in patch
  };

  // Gesture state
  let mapMouseTilt = null;     // Middle-mouse tilt started on 2D #map
  let mapTouchTrack = null;    // Two-finger tilt detection on 2D #map
  let t3dMouseDrag = null;     // Drag state inside #t3dWrap
  let t3dTouchDrag = null;     // 1-finger or 2-finger drag inside #t3dWrap

  /* ---------- Free-mode strict predicate ---------- */
  function getFreeModeSnapshot() {
    const gMenu = typeof $ === 'function' ? $('gMenu') : document.getElementById('gMenu');
    const sb = typeof $ === 'function' ? $('sb') : document.getElementById('sb');
    const sh = typeof $ === 'function' ? $('sheet') : document.getElementById('sheet');
    const ip = typeof $ === 'function' ? $('ip') : document.getElementById('ip');
    return {
      navActive: typeof navT !== 'undefined' && !!navT,
      recActive: typeof rec !== 'undefined' && !!rec,
      mode: typeof mode !== 'undefined' ? mode : null,
      pickCb: typeof pickCb !== 'undefined' && !!pickCb,
      markMode: typeof gMarkMode !== 'undefined' && !!gMarkMode,
      objPick: typeof gObjPick !== 'undefined' && !!gObjPick,
      calOn: typeof calOn !== 'undefined' && !!calOn,
      radOn: typeof gRadOn !== 'undefined' && !!gRadOn,
      wxOn: typeof gWxOn !== 'undefined' && !!gWxOn,
      menuOpen: !!(gMenu && gMenu.classList.contains('on')),
      searchOpen: !!(sb && (sb.classList.contains('g-open') || sb.style.display === 'flex' || sb.style.display === 'block')),
      sheetOpen: !!(sh && sh.style.display === 'block'),
      dockOpen: !!(ip && ip.style.display === 'block' && ip.classList.contains('route-dock')),
      horizOpen: typeof gHorizOn !== 'undefined' && !!gHorizOn,
      offOpen: (typeof gOffHubOn !== 'undefined' && !!gOffHubOn) || (typeof gOffFrameOn !== 'undefined' && !!gOffFrameOn),
      oledOn: typeof gOledOn !== 'undefined' && !!gOledOn
    };
  }

  function isFreeMode() {
    if (typeof HikeMath !== 'undefined' && HikeMath.isTerrain3dFreeMode) {
      return HikeMath.isTerrain3dFreeMode(getFreeModeSnapshot());
    }
    const s = getFreeModeSnapshot();
    return !s.navActive && !s.recActive && !s.mode && !s.menuOpen && !s.searchOpen && !s.sheetOpen && !s.horizOpen && !s.offOpen && !s.calOn && !s.oledOn;
  }

  /* ---------- Geo <-> Local ENU meters relative to patch origin ---------- */
  function geoToLocal(lat, lon) {
    const cosLat = Math.max(0.15, Math.cos(patch.lat * DEG));
    const wx = (lon - patch.lon) * 111320 * cosLat;
    const wz = -(lat - patch.lat) * 111320; // North is -Z, South is +Z
    return { wx, wz };
  }

  function localToGeo(wx, wz) {
    const cosLat = Math.max(0.15, Math.cos(patch.lat * DEG));
    const lat = Math.max(-MAX_LAT, Math.min(MAX_LAT, patch.lat - wz / 111320));
    const lon = patch.lon + wx / (111320 * cosLat);
    return { lat, lon };
  }

  function samplePatchElevM(wx, wz) {
    if (!patch.elevGrid) return patch.centerElevM || 0;
    const N = patch.gridN;
    const half = patch.halfSpanM;
    const u = (wx / (2 * half)) + 0.5;
    const v = (wz / (2 * half)) + 0.5;
    const fx = Math.max(0, Math.min(N - 1, u * (N - 1)));
    const fy = Math.max(0, Math.min(N - 1, v * (N - 1)));
    const x0 = fx | 0, y0 = fy | 0;
    const x1 = x0 < N - 1 ? x0 + 1 : N - 1;
    const y1 = y0 < N - 1 ? y0 + 1 : N - 1;
    const tx = fx - x0, ty = fy - y0;
    const g = patch.elevGrid;
    const r0 = y0 * N, r1 = y1 * N;
    const top = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * tx;
    const bot = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * tx;
    return top + (bot - top) * ty;
  }

  /* ---------- WebGL Shaders & Setup ---------- */
  const SKY_VS = `
    attribute vec2 aPos;
    varying vec2 vNdc;
    void main() {
      vNdc = aPos;
      gl_Position = vec4(aPos, 0.9999, 1.0);
    }
  `;

  const SKY_FS = `
    precision mediump float;
    varying vec2 vNdc;
    uniform vec3 uForward;
    uniform vec3 uRight;
    uniform vec3 uUp;
    uniform float uTanHalfFov;
    uniform float uAspect;
    uniform vec3 uZenith;
    uniform vec3 uMidSky;
    uniform vec3 uHorizon;
    uniform vec3 uSunDir;
    uniform vec3 uSunTint;
    void main() {
      vec3 dir = normalize(uForward + uRight * (vNdc.x * uAspect * uTanHalfFov) + uUp * (vNdc.y * uTanHalfFov));
      float h = clamp(dir.y, -0.25, 1.0);
      vec3 col;
      if (h >= 0.0) {
        float t1 = smoothstep(0.0, 0.24, h);
        float t2 = smoothstep(0.20, 0.85, h);
        col = mix(uHorizon, uMidSky, t1);
        col = mix(col, uZenith, t2);
      } else {
        col = mix(uHorizon, uHorizon * 0.92, clamp(-h * 3.0, 0.0, 1.0));
      }
      float sunDot = max(dot(dir, uSunDir), 0.0);
      col += uSunTint * pow(sunDot, 16.0) * 0.22 * smoothstep(-0.05, 0.25, h);
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const TER_VS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUv;
    uniform mat4 uViewProj;
    uniform vec3 uEyePos;
    varying vec2 vUv;
    varying vec3 vNorm;
    varying float vDist;
    varying float vEdgeFade;
    void main() {
      vUv = aUv;
      vNorm = aNorm;
      vec3 d = aPos - uEyePos;
      vDist = length(d);
      vec2 edge = (aUv - vec2(0.5)) * 2.0;
      float radial = length(edge);
      vEdgeFade = smoothstep(0.70, 0.99, radial);
      gl_Position = uViewProj * vec4(aPos, 1.0);
    }
  `;

  const TER_FS = `
    precision mediump float;
    uniform sampler2D uMapTex;
    uniform vec3 uSunDir;
    uniform vec3 uFogColor;
    uniform float uFogStart;
    uniform float uFogEnd;
    uniform float uNight;
    varying vec2 vUv;
    varying vec3 vNorm;
    varying float vDist;
    varying float vEdgeFade;
    void main() {
      vec3 texCol = texture2D(uMapTex, vUv).rgb;
      vec3 n = normalize(vNorm);
      float ndl = clamp(dot(n, uSunDir), 0.0, 1.0);
      // Crisp sculptural NW alpine sun + cool sky ambient in shaded valleys
      vec3 lit = mix(vec3(0.74, 0.80, 0.91), vec3(1.18, 1.14, 1.06), ndl);
      float slope = 1.0 - clamp(n.y, 0.0, 1.0);
      lit += vec3(0.08, 0.06, 0.03) * slope * ndl;
      vec3 col = texCol * lit;
      if (uNight > 0.5) {
        col = col * vec3(0.62, 0.68, 0.80);
      }
      // Smooth aerial perspective fog + circular perimeter fade into horizon sky
      float distFog = clamp((vDist - uFogStart) / max(1.0, uFogEnd - uFogStart), 0.0, 1.0);
      distFog = distFog * distFog * (3.0 - 2.0 * distFog);
      float fogAmt = clamp(max(distFog * 0.85, vEdgeFade), 0.0, 1.0);
      col = mix(col, uFogColor, fogAmt);
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  function compileShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  function linkProgram(vsSrc, fsSrc) {
    const vs = compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      gl.deleteProgram(p);
      return null;
    }
    return p;
  }

  function ensureDomAndGl() {
    if (!wrapEl) {
      const scr = document.getElementById('gScreen') || document.body;
      wrapEl = document.createElement('div');
      wrapEl.id = 't3dWrap';
      wrapEl.setAttribute('aria-label', '3D reljef karte');

      glCvs = document.createElement('canvas');
      glCvs.id = 't3dGl';
      glCvs.setAttribute('data-testid', 'terrain3d-canvas');

      hudCvs = document.createElement('canvas');
      hudCvs.id = 't3dHud';
      hudCvs.setAttribute('aria-hidden', 'true');

      wrapEl.appendChild(glCvs);
      wrapEl.appendChild(hudCvs);
      const mapEl = document.getElementById('map');
      if (mapEl && mapEl.nextSibling) scr.insertBefore(wrapEl, mapEl.nextSibling);
      else scr.appendChild(wrapEl);

      hudCtx = hudCvs.getContext('2d');
      bind3dInteractions(wrapEl);
    }

    if (!gl) {
      const opts = { alpha: false, antialias: true, depth: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
      gl = glCvs.getContext('webgl2', opts);
      isWebGL2 = !!gl;
      if (!gl) gl = glCvs.getContext('webgl', opts) || glCvs.getContext('experimental-webgl', opts);
      if (!gl) return false;

      // Software WebGL detection (SwiftShader / llvmpipe in headless Chromium)
      try {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const rend = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : String(gl.getParameter(gl.RENDERER) || '');
        isSoftwareGl = /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(rend);
      } catch (e) { isSoftwareGl = false; }

      terAnisoExt = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      if (terAnisoExt) {
        terMaxAniso = Math.min(8, gl.getParameter(terAnisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1);
      }

      skyProg = linkProgram(SKY_VS, SKY_FS);
      terProg = linkProgram(TER_VS, TER_FS);
      if (!skyProg || !terProg) return false;

      // Cache uniform/attrib locations
      skyProg._u = {
        aPos: gl.getAttribLocation(skyProg, 'aPos'),
        uForward: gl.getUniformLocation(skyProg, 'uForward'),
        uRight: gl.getUniformLocation(skyProg, 'uRight'),
        uUp: gl.getUniformLocation(skyProg, 'uUp'),
        uTanHalfFov: gl.getUniformLocation(skyProg, 'uTanHalfFov'),
        uAspect: gl.getUniformLocation(skyProg, 'uAspect'),
        uZenith: gl.getUniformLocation(skyProg, 'uZenith'),
        uMidSky: gl.getUniformLocation(skyProg, 'uMidSky'),
        uHorizon: gl.getUniformLocation(skyProg, 'uHorizon'),
        uSunDir: gl.getUniformLocation(skyProg, 'uSunDir'),
        uSunTint: gl.getUniformLocation(skyProg, 'uSunTint')
      };
      terProg._u = {
        aPos: gl.getAttribLocation(terProg, 'aPos'),
        aNorm: gl.getAttribLocation(terProg, 'aNorm'),
        aUv: gl.getAttribLocation(terProg, 'aUv'),
        uViewProj: gl.getUniformLocation(terProg, 'uViewProj'),
        uEyePos: gl.getUniformLocation(terProg, 'uEyePos'),
        uMapTex: gl.getUniformLocation(terProg, 'uMapTex'),
        uSunDir: gl.getUniformLocation(terProg, 'uSunDir'),
        uFogColor: gl.getUniformLocation(terProg, 'uFogColor'),
        uFogStart: gl.getUniformLocation(terProg, 'uFogStart'),
        uFogEnd: gl.getUniformLocation(terProg, 'uFogEnd'),
        uNight: gl.getUniformLocation(terProg, 'uNight')
      };

      skyVbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

      terVbo = gl.createBuffer();
      terIbo = gl.createBuffer();
      terTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, terTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      // 1x1 alpine seed texture
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([212, 224, 206, 255]));

      texCanvas = document.createElement('canvas');
      texCanvas.width = 1024;
      texCanvas.height = 1024;
      texCtx = texCanvas.getContext('2d');

      glCvs.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        exit3d(true);
      });
    }
    return true;
  }

  function resizeCanvases() {
    if (!wrapEl || !glCvs || !hudCvs) return { w: 1, h: 1 };
    const rect = wrapEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight));
    const glDpr = isSoftwareGl ? 1 : Math.min(2, window.devicePixelRatio || 1);
    const hudDpr = Math.min(2, window.devicePixelRatio || 1);
    const gw = Math.round(w * glDpr), gh = Math.round(h * glDpr);
    if (glCvs.width !== gw || glCvs.height !== gh) {
      glCvs.width = gw;
      glCvs.height = gh;
    }
    const hw = Math.round(w * hudDpr), hh = Math.round(h * hudDpr);
    if (hudCvs.width !== hw || hudCvs.height !== hh) {
      hudCvs.width = hw;
      hudCvs.height = hh;
    }
    return { w, h, glDpr, hudDpr };
  }

  /* ---------- Terrain Heightfield + Draped Map Texture Builder ---------- */
  function uploadTextureCanvas() {
    if (!gl || !terTex || !texCanvas) return;
    gl.bindTexture(gl.TEXTURE_2D, terTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texCanvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (terAnisoExt && terMaxAniso > 1) {
        gl.texParameterf(gl.TEXTURE_2D, terAnisoExt.TEXTURE_MAX_ANISOTROPY_EXT, terMaxAniso);
      }
    } catch (e) {
      // Fallback safely if canvas was ever tainted
    }
  }

  function paintHypsometricFallbackTexture() {
    if (!texCtx || !patch.elevGrid) return;
    const S = 256;
    const N = patch.gridN;
    const g = patch.elevGrid;
    const tmp = document.createElement('canvas');
    tmp.width = S; tmp.height = S;
    const tctx = tmp.getContext('2d');
    const img = tctx.createImageData(S, S);
    const d = img.data;
    const hasRamp = typeof HikeMath !== 'undefined' && typeof HikeMath.alpTopoHypsometricRgb === 'function';
    for (let py = 0; py < S; py++) {
      const fy = (py / (S - 1)) * (N - 1);
      const y0 = fy | 0, y1 = y0 < N - 1 ? y0 + 1 : N - 1, ty = fy - y0;
      const r0 = y0 * N, r1 = y1 * N;
      for (let px = 0; px < S; px++) {
        const fx = (px / (S - 1)) * (N - 1);
        const x0 = fx | 0, x1 = x0 < N - 1 ? x0 + 1 : N - 1, tx = fx - x0;
        const top = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * tx;
        const bot = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * tx;
        const el = top + (bot - top) * ty;
        const rgb = hasRamp ? HikeMath.alpTopoHypsometricRgb(el) : [208, 222, 198];
        const idx = (py * S + px) * 4;
        d[idx] = rgb[0]; d[idx + 1] = rgb[1]; d[idx + 2] = rgb[2]; d[idx + 3] = 255;
      }
    }
    tctx.putImageData(img, 0, 0);
    texCtx.drawImage(tmp, 0, 0, texCanvas.width, texCanvas.height);
    uploadTextureCanvas();
  }

  function uploadTerrainMesh() {
    if (!gl || !terVbo || !terIbo || !patch.elevGrid) return;
    const N = patch.gridN;
    const half = patch.halfSpanM;
    const stepM = (2 * half) / (N - 1);
    const exag = patch.exag;
    const g = patch.elevGrid;

    // Main N*N grid + 4 perimeter skirt rows (4 * N vertices) so edges never float in thin air
    const mainVerts = N * N;
    const totalVerts = mainVerts + 4 * N;
    const verts = new Float32Array(totalVerts * 8);

    for (let j = 0; j < N; j++) {
      const v = j / (N - 1);
      const wz = (v - 0.5) * 2 * half;
      const jm = j > 0 ? j - 1 : 0;
      const jp = j < N - 1 ? j + 1 : N - 1;
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        const wx = (u - 0.5) * 2 * half;
        const im = i > 0 ? i - 1 : 0;
        const ip = i < N - 1 ? i + 1 : N - 1;

        const el = g[j * N + i];
        const wy = el * exag;

        // Metric normal from central differences
        const dEdx = ((g[j * N + ip] - g[j * N + im]) * exag) / ((ip - im) * stepM);
        const dEdz = ((g[jp * N + i] - g[jm * N + i]) * exag) / ((jp - jm) * stepM);
        let nx = -dEdx, ny = 1.0, nz = -dEdz;
        const inv = 1 / Math.hypot(nx, ny, nz);
        nx *= inv; ny *= inv; nz *= inv;

        const o = (j * N + i) * 8;
        verts[o] = wx; verts[o + 1] = wy; verts[o + 2] = wz;
        verts[o + 3] = nx; verts[o + 4] = ny; verts[o + 5] = nz;
        verts[o + 6] = u; verts[o + 7] = v;
      }
    }

    // Perimeter skirts dropping smoothly below valley floor
    const skirtFloorY = (patch.minElevM - 700) * exag;
    const writeSkirtVert = (dstIdx, srcIdx) => {
      const so = srcIdx * 8, doff = dstIdx * 8;
      verts[doff] = verts[so];
      verts[doff + 1] = skirtFloorY;
      verts[doff + 2] = verts[so + 2];
      verts[doff + 3] = 0; verts[doff + 4] = 1; verts[doff + 5] = 0;
      verts[doff + 6] = verts[so + 6];
      verts[doff + 7] = verts[so + 7];
    };
    const skTop = mainVerts;
    const skBot = mainVerts + N;
    const skLeft = mainVerts + 2 * N;
    const skRight = mainVerts + 3 * N;
    for (let i = 0; i < N; i++) {
      writeSkirtVert(skTop + i, i);
      writeSkirtVert(skBot + i, (N - 1) * N + i);
      writeSkirtVert(skLeft + i, i * N);
      writeSkirtVert(skRight + i, i * N + (N - 1));
    }

    const mainTris = (N - 1) * (N - 1) * 2;
    const skirtTris = 4 * (N - 1) * 2;
    const indices = new Uint16Array((mainTris + skirtTris) * 3);
    let ptr = 0;
    for (let j = 0; j < N - 1; j++) {
      const r0 = j * N, r1 = (j + 1) * N;
      for (let i = 0; i < N - 1; i++) {
        const a = r0 + i, b = r0 + i + 1, c = r1 + i, d = r1 + i + 1;
        indices[ptr++] = a; indices[ptr++] = c; indices[ptr++] = b;
        indices[ptr++] = b; indices[ptr++] = c; indices[ptr++] = d;
      }
    }
    // Stitch 4 skirts
    const addStrip = (a0, b0, aStep, bStep, flip) => {
      for (let k = 0; k < N - 1; k++) {
        const p0 = a0 + k * aStep, p1 = a0 + (k + 1) * aStep;
        const q0 = b0 + k * bStep, q1 = b0 + (k + 1) * bStep;
        if (!flip) {
          indices[ptr++] = p0; indices[ptr++] = p1; indices[ptr++] = q0;
          indices[ptr++] = p1; indices[ptr++] = q1; indices[ptr++] = q0;
        } else {
          indices[ptr++] = p0; indices[ptr++] = q0; indices[ptr++] = p1;
          indices[ptr++] = p1; indices[ptr++] = q0; indices[ptr++] = q1;
        }
      }
    };
    addStrip(0, skTop, 1, 1, false);
    addStrip((N - 1) * N, skBot, 1, 1, true);
    addStrip(0, skLeft, N, 1, true);
    addStrip(N - 1, skRight, N, 1, false);

    gl.bindBuffer(gl.ARRAY_BUFFER, terVbo);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, terIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    terIndexCount = ptr;
  }

  function mercatorTileCoords(lat, lon, z) {
    const n = Math.pow(2, z);
    const x = ((lon + 180) / 360) * n;
    const rad = Math.max(-85, Math.min(85, lat)) * DEG;
    const y = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) * 0.5 * n;
    return { x, y };
  }

  function tileBoundsLatLon(tx, ty, z) {
    const n = Math.pow(2, z);
    const lonW = (tx / n) * 360 - 180;
    const lonE = ((tx + 1) / n) * 360 - 180;
    const latN = Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n))) / DEG;
    const latS = Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + 1)) / n))) / DEG;
    return { latN, latS, lonW, lonE };
  }

  function loadCorsImage(url, timeoutMs = 6000) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      let done = false;
      const finish = (v) => { if (!done) { done = true; clearTimeout(tid); resolve(v); } };
      const tid = setTimeout(() => finish(null), timeoutMs);
      img.onload = () => finish(img);
      img.onerror = () => finish(null);
      img.src = url;
    });
  }

  async function buildPatch(force = false) {
    if (!active || !gl) return;
    const h = wrapEl ? wrapEl.clientHeight || window.innerHeight : window.innerHeight;
    const cosLat = Math.max(0.15, Math.cos(cam.lat * DEG));
    const mpp = (156543.03392 * cosLat) / Math.pow(2, cam.zoom);
    const camDist = (h * 0.5 * mpp) / Math.tan((FOV_DEG * 0.5) * DEG);
    const halfSpanM = Math.max(3600, Math.min(34000, Math.round(camDist * 2.25)));
    const curLayIdx = typeof gLayIdx !== 'undefined' ? gLayIdx : 4;

    if (!force && patch.elevGrid && patch.layerIdx === curLayIdx) {
      const loc = geoToLocal(cam.lat, cam.lon);
      const drift = Math.hypot(loc.wx, loc.wz);
      const zoomDiff = Math.abs(cam.zoom - patch.zoom);
      if (drift < patch.halfSpanM * 0.22 && zoomDiff < 0.72) return;
    }

    const seq = ++patch.buildSeq;
    const N = isSoftwareGl ? 89 : 113;
    patch.lat = cam.lat;
    patch.lon = cam.lon;
    patch.zoom = cam.zoom;
    patch.layerIdx = curLayIdx;
    patch.halfSpanM = halfSpanM;
    patch.gridN = N;
    patch.exag = (typeof HikeMath !== 'undefined' && HikeMath.calcTerrain3dExag) ? HikeMath.calcTerrain3dExag(cam.zoom) : 1.35;
    patch.demReady = false;
    patch.texTilesDrawn = 0;

    // Immediate flat placeholder only if we have zero mesh yet
    if (!patch.elevGrid || patch.elevGrid.length !== N * N) {
      patch.elevGrid = new Float32Array(N * N);
      patch.elevGrid.fill(patch.centerElevM || 500);
      patch.minElevM = patch.centerElevM || 500;
      patch.maxElevM = patch.minElevM + 100;
      uploadTerrainMesh();
      paintHypsometricFallbackTexture();
      requestRender();
    }

    // 1) Fetch Terrarium DEM tiles covering patch bounding box
    const dLat = halfSpanM / 111320;
    const dLon = halfSpanM / (111320 * cosLat);
    const latN = Math.min(MAX_LAT, patch.lat + dLat);
    const latS = Math.max(-MAX_LAT, patch.lat - dLat);
    const lonW = patch.lon - dLon;
    const lonE = patch.lon + dLon;

    const demZ = Math.max(9, Math.min(12, Math.round(cam.zoom) - 2));
    const maxDemCoord = (1 << demZ) - 1;
    const tNW = mercatorTileCoords(latN, lonW, demZ);
    const tSE = mercatorTileCoords(latS, lonE, demZ);
    const dx0 = Math.max(0, Math.floor(tNW.x));
    const dx1 = Math.min(maxDemCoord, Math.floor(tSE.x));
    const dy0 = Math.max(0, Math.floor(tNW.y));
    const dy1 = Math.min(maxDemCoord, Math.floor(tSE.y));

    const demMap = new Map();
    const demJobs = [];
    if (typeof gAtFetchDemTile === 'function') {
      for (let tx = dx0; tx <= dx1; tx++) {
        for (let ty = dy0; ty <= dy1; ty++) {
          demJobs.push(
            gAtFetchDemTile(demZ, tx, ty, false).then(arr => {
              if (arr) demMap.set(tx + '/' + ty, arr);
            }).catch(() => {})
          );
        }
      }
    }
    await Promise.all(demJobs);
    if (!active || seq !== patch.buildSeq) return;

    // Sample DEM into gridN x gridN heightfield
    const grid = new Float32Array(N * N);
    let minE = Infinity, maxE = -Infinity;
    const hasDem = demMap.size > 0;
    const nDem = Math.pow(2, demZ);
    for (let j = 0; j < N; j++) {
      const wz = ((j / (N - 1)) - 0.5) * 2 * halfSpanM;
      const gLat = Math.max(-MAX_LAT, Math.min(MAX_LAT, patch.lat - wz / 111320));
      const rad = gLat * DEG;
      const tyF = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) * 0.5 * nDem;
      const ty = Math.max(0, Math.min(maxDemCoord, Math.floor(tyF)));
      const py = (tyF - ty) * 255;

      for (let i = 0; i < N; i++) {
        const wx = ((i / (N - 1)) - 0.5) * 2 * halfSpanM;
        const gLon = patch.lon + wx / (111320 * cosLat);
        const txF = ((gLon + 180) / 360) * nDem;
        const tx = Math.max(0, Math.min(maxDemCoord, Math.floor(txF)));
        const px = (txF - tx) * 255;
        const tile = demMap.get(tx + '/' + ty);
        let el = 0;
        if (tile && typeof gAtSampleBilinear === 'function') {
          el = gAtSampleBilinear(tile, px, py);
        } else if (tile) {
          el = tile[(py | 0) * 256 + (px | 0)] || 0;
        }
        if (!Number.isFinite(el)) el = 0;
        grid[j * N + i] = el;
        if (el < minE) minE = el;
        if (el > maxE) maxE = el;
      }
    }

    if (hasDem && typeof gAtSmoothGrid === 'function') {
      const smoothed = gAtSmoothGrid(grid, N, N, 0.28);
      patch.elevGrid = smoothed;
    } else {
      patch.elevGrid = grid;
    }
    patch.minElevM = Number.isFinite(minE) ? minE : 0;
    patch.maxElevM = Number.isFinite(maxE) ? maxE : 500;
    patch.centerElevM = samplePatchElevM(0, 0);
    patch.demReady = hasDem;

    uploadTerrainMesh();
    paintHypsometricFallbackTexture();
    collectPatch3dLabels(latN, latS, lonW, lonE, Math.max(9, Math.min(14, Math.round(cam.zoom))));
    requestRender();

    // 2) Composite draped map texture from the active map layer + harvest 3D labels
    await compositeDrapedMapTexture(seq, latN, latS, lonW, lonE, curLayIdx);
  }

  async function compositeDrapedMapTexture(seq, latN, latS, lonW, lonE, layIdx) {
    if (!active || seq !== patch.buildSeq || !texCtx) return;
    const S = texCanvas.width;
    const half = patch.halfSpanM;
    const cosLat = Math.max(0.15, Math.cos(patch.lat * DEG));

    // Pick a crisp tile zoom so we cover the patch with ~4x4 to 6x6 tiles (1024px texture)
    const patchWorldPx = (2 * half) / ((156543.03392 * cosLat) / Math.pow(2, cam.zoom));
    let tileZ = Math.round(cam.zoom - Math.log2(Math.max(1, patchWorldPx / 1024)));
    tileZ = Math.max(9, Math.min(15, tileZ));
    const maxTile = (1 << tileZ) - 1;
    const tNW = mercatorTileCoords(latN, lonW, tileZ);
    const tSE = mercatorTileCoords(latS, lonE, tileZ);
    const x0 = Math.max(0, Math.floor(tNW.x));
    const x1 = Math.min(maxTile, Math.floor(tSE.x));
    const y0 = Math.max(0, Math.floor(tNW.y));
    const y1 = Math.min(maxTile, Math.floor(tSE.y));

    const maxTiles = 49;
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > maxTiles) {
      tileZ = Math.max(9, tileZ - 1);
    }

    const txNW = mercatorTileCoords(latN, lonW, tileZ);
    const txSE = mercatorTileCoords(latS, lonE, tileZ);
    const bx0 = Math.max(0, Math.floor(txNW.x));
    const bx1 = Math.min((1 << tileZ) - 1, Math.floor(txSE.x));
    const by0 = Math.max(0, Math.floor(txNW.y));
    const by1 = Math.min((1 << tileZ) - 1, Math.floor(txSE.y));

    const drawTileToPatch = (srcEl, tx, ty) => {
      const b = tileBoundsLatLon(tx, ty, tileZ);
      const nw = geoToLocal(b.latN, b.lonW);
      const se = geoToLocal(b.latS, b.lonE);
      const u0 = (nw.wx / (2 * half)) + 0.5;
      const v0 = (nw.wz / (2 * half)) + 0.5;
      const u1 = (se.wx / (2 * half)) + 0.5;
      const v1 = (se.wz / (2 * half)) + 0.5;
      const dx = u0 * S, dy = v0 * S;
      const dw = (u1 - u0) * S, dh = (v1 - v0) * S;
      if (dw > 0.5 && dh > 0.5) {
        texCtx.drawImage(srcEl, dx - 0.5, dy - 0.5, dw + 1, dh + 1);
      }
    };

    const jobs = [];
    const vecTileZ = Math.min(14, tileZ);
    const scratch = document.createElement('canvas');
    scratch.width = 256;
    scratch.height = 256;

    const useVectorAlps = (layIdx === 4 || layIdx === 1);
    const demTexZ = Math.max(9, Math.min(12, tileZ));

    for (let tx = bx0; tx <= bx1; tx++) {
      for (let ty = by0; ty <= by1; ty++) {
        jobs.push((async () => {
          if (!active || seq !== patch.buildSeq) return;
          if (useVectorAlps && typeof gVecFetchDecodedTile === 'function') {
            const dz = tileZ - vecTileZ;
            const scale = 1 << dz;
            const sx = tx >> dz, sy = ty >> dz;
            const offX = (tx - sx * scale) * 256;
            const offY = (ty - sy * scale) * 256;
            const layers = await gVecFetchDecodedTile(vecTileZ, sx, sy, false, 6500);
            if (!active || seq !== patch.buildSeq) return;
            const tileCvs = document.createElement('canvas');
            tileCvs.width = 256;
            tileCvs.height = 256;
            if (layIdx === 4 && typeof gAtDrawBaseTileCanvas === 'function') {
              let demInfo = null;
              if (typeof gAtFetchDemTile === 'function') {
                const ddz = Math.max(0, tileZ - demTexZ);
                const dScale = 1 << ddz;
                const dtx = tx >> ddz, dty = ty >> ddz;
                const elev = await gAtFetchDemTile(demTexZ, dtx, dty, false);
                if (elev) {
                  const midLat = (tileBoundsLatLon(tx, ty, tileZ).latN + tileBoundsLatLon(tx, ty, tileZ).latS) * 0.5;
                  demInfo = {
                    elev,
                    subOffX: (tx - dtx * dScale) / dScale,
                    subOffY: (ty - dty * dScale) / dScale,
                    subScale: dScale,
                    mpp: (156543.03392 * Math.cos(midLat * DEG)) / Math.pow(2, tileZ)
                  };
                }
              }
              if (!active || seq !== patch.buildSeq) return;
              gAtDrawBaseTileCanvas(tileCvs, layers, demInfo, scale, offX, offY, tileZ);
            } else if (typeof gVecDrawTileCanvas === 'function') {
              gVecDrawTileCanvas(tileCvs, layers, scale, offX, offY, tileZ);
            }
            drawTileToPatch(tileCvs, tx, ty);
            patch.texTilesDrawn++;
            if (patch.texTilesDrawn % 4 === 0) {
              uploadTextureCanvas();
              requestRender();
            }
          } else {
            // Raster layers: Satelit (3), Topo (0), Street (2)
            let url = '';
            if (layIdx === 3) {
              url = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/' + tileZ + '/' + ty + '/' + tx;
            } else if (layIdx === 0) {
              const sub = ['a', 'b', 'c'][(tx + ty) % 3];
              url = 'https://' + sub + '.tile.opentopomap.org/' + tileZ + '/' + tx + '/' + ty + '.png';
            } else {
              url = 'https://tile.openstreetmap.org/' + tileZ + '/' + tx + '/' + ty + '.png';
            }
            // Check IndexedDB offline cache first for topo/street
            let img = null;
            if ((layIdx === 0 || layIdx === 2) && typeof dbGet === 'function') {
              try {
                const blob = await dbGet('tiles', (layIdx === 0 ? 'topo' : 'street') + '/' + tileZ + '/' + tx + '/' + ty);
                if (blob) {
                  const bUrl = URL.createObjectURL(blob);
                  img = await loadCorsImage(bUrl, 3000);
                  URL.revokeObjectURL(bUrl);
                }
              } catch (e) {}
            }
            if (!img) img = await loadCorsImage(url, 6500);
            if (!active || seq !== patch.buildSeq) return;
            if (img) {
              drawTileToPatch(img, tx, ty);
              patch.texTilesDrawn++;
              if (patch.texTilesDrawn % 4 === 0) {
                uploadTextureCanvas();
                requestRender();
              }
            }
          }
        })());
      }
    }

    await Promise.all(jobs);
    if (!active || seq !== patch.buildSeq) return;
    uploadTextureCanvas();
    collectPatch3dLabels(latN, latS, lonW, lonE, vecTileZ);
    requestRender();
  }

  /* ---------- Harvest 3D Mountain Peaks, Cities, Villages & Lakes ---------- */
  function collectPatch3dLabels(latN, latS, lonW, lonE, vecTileZ) {
    const out = [];
    const seen = new Set();

    const addItem = (kind, name, lat, lon, eleM, priority, fontTier) => {
      if (!name || lat < latS || lat > latN || lon < lonW || lon > lonE) return;
      const key = kind + ':' + name.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      const loc = geoToLocal(lat, lon);
      const terrainElev = samplePatchElevM(loc.wx, loc.wz);
      const useElev = (eleM != null && Number.isFinite(eleM) && eleM > 0) ? Math.max(eleM, terrainElev) : terrainElev;
      out.push({
        kind,
        name,
        lat,
        lon,
        wx: loc.wx,
        wz: loc.wz,
        elevM: useElev,
        eleDisp: (eleM != null && Number.isFinite(eleM) && eleM > 0) ? Math.round(eleM) : null,
        priority,
        fontTier
      });
    };

    // 1) Harvest from already-decoded OpenFreeMap MVT vector tiles in gVecDecodedCache
    if (typeof gVecDecodedCache !== 'undefined' && gVecDecodedCache && gVecDecodedCache.size > 0) {
      const zUse = Math.max(9, Math.min(14, vecTileZ));
      const tNW = mercatorTileCoords(latN, lonW, zUse);
      const tSE = mercatorTileCoords(latS, lonE, zUse);
      const x0 = Math.max(0, Math.floor(tNW.x));
      const x1 = Math.min((1 << zUse) - 1, Math.floor(tSE.x));
      const y0 = Math.max(0, Math.floor(tNW.y));
      const y1 = Math.min((1 << zUse) - 1, Math.floor(tSE.y));

      const toGeo = (tx, ty, z, extent, fx, fy) => {
        const n = Math.pow(2, z);
        const gx = tx + fx / extent;
        const gy = ty + fy / extent;
        const lon = (gx / n) * 360 - 180;
        const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * gy) / n))) / DEG;
        return { lat, lon };
      };

      const pickName = (p) => {
        if (!p) return '';
        return String(p['name:bs'] || p['name:hr'] || p['name:sr-Latn'] || p.name || p['name:latin'] || p['name:en'] || '').trim();
      };

      for (let tx = x0; tx <= x1; tx++) {
        for (let ty = y0; ty <= y1; ty++) {
          let layers = gVecDecodedCache.get(zUse + '/' + tx + '/' + ty);
          let lz = zUse, lx = tx, ly = ty;
          if (!layers && zUse > 10) {
            // Try parent tile
            const pKey = (zUse - 1) + '/' + (tx >> 1) + '/' + (ty >> 1);
            layers = gVecDecodedCache.get(pKey);
            if (layers) { lz = zUse - 1; lx = tx >> 1; ly = ty >> 1; }
          }
          if (!layers) continue;

          // Mountain peaks
          if (layers.mountain_peak && layers.mountain_peak.features) {
            const ext = layers.mountain_peak.extent || 4096;
            for (const f of layers.mountain_peak.features) {
              if (!f.rings || !f.rings[0] || f.rings[0].length < 2) continue;
              const nm = pickName(f.props);
              if (!nm) continue;
              const ele = Number(f.props && f.props.ele);
              const g = toGeo(lx, ly, lz, ext, f.rings[0][0], f.rings[0][1]);
              const prio = 2000 + (Number.isFinite(ele) ? ele : 600);
              addItem('peak', nm, g.lat, g.lon, Number.isFinite(ele) ? ele : null, prio, 'peak');
            }
          }

          // Cities, towns, villages
          if (layers.place && layers.place.features) {
            const ext = layers.place.extent || 4096;
            for (const f of layers.place.features) {
              if (!f.rings || !f.rings[0] || f.rings[0].length < 2) continue;
              const cls = f.props && f.props.class;
              if (cls !== 'city' && cls !== 'town' && cls !== 'village' && cls !== 'hamlet') continue;
              if (cls === 'hamlet' && cam.zoom < 13.5) continue;
              const nm = pickName(f.props);
              if (!nm) continue;
              const g = toGeo(lx, ly, lz, ext, f.rings[0][0], f.rings[0][1]);
              const prio = cls === 'city' ? 5000 : cls === 'town' ? 4200 : cls === 'village' ? 3200 : 1400;
              addItem('place', nm, g.lat, g.lon, null, prio, cls);
            }
          }

          // Lakes
          if (layers.water_name && layers.water_name.features) {
            const ext = layers.water_name.extent || 4096;
            for (const f of layers.water_name.features) {
              if (!f.rings || !f.rings[0] || f.rings[0].length < 2) continue;
              const nm = pickName(f.props);
              if (!nm) continue;
              const g = toGeo(lx, ly, lz, ext, f.rings[0][0], f.rings[0][1]);
              addItem('water', nm, g.lat, g.lon, null, 2800, 'water');
            }
          }
        }
      }
    }

    // 2) Curated regional peaks fallback (works 100% offline even before vector tiles load!)
    if (typeof HikeMath !== 'undefined' && Array.isArray(HikeMath.BALKAN_PEAKS)) {
      for (const p of HikeMath.BALKAN_PEAKS) {
        if (p.lat >= latS && p.lat <= latN && p.lng >= lonW && p.lng <= lonE) {
          addItem('peak', p.name, p.lat, p.lng, p.ele, 2300 + (p.ele || 1000), 'peak');
        }
      }
    }

    out.sort((a, b) => b.priority - a.priority);
    patch.labels = out;
  }

  /* ---------- Render Frame (WebGL Sky + Terrain + 2D Crisp 3D HUD) ---------- */
  function renderNow() {
    pendingRender = false;
    if (!active || !gl || !wrapEl) return;

    const { w, h, hudDpr } = resizeCanvases();
    const loc = geoToLocal(cam.lat, cam.lon);
    const groundY = samplePatchElevM(loc.wx, loc.wz) * patch.exag;

    const mats = HikeMath.calcTerrain3dCameraMatrices({
      lat: cam.lat,
      lon: cam.lon,
      zoom: cam.zoom,
      pitchDeg: cam.pitchDeg,
      bearingDeg: cam.bearingDeg,
      targetX: loc.wx,
      targetY: groundY,
      targetZ: loc.wz
    }, { width: w, height: h, fovDeg: FOV_DEG });

    const isNight = document.body.getAttribute('data-theme') === 'night';
    const sunDir = [-0.60, 0.56, -0.57];
    const sunLen = Math.hypot(sunDir[0], sunDir[1], sunDir[2]);
    sunDir[0] /= sunLen; sunDir[1] /= sunLen; sunDir[2] /= sunLen;

    const fogColor = isNight ? [0.10, 0.16, 0.25] : [0.83, 0.90, 0.96];
    const zenith = isNight ? [0.04, 0.08, 0.16] : [0.22, 0.48, 0.77];
    const midSky = isNight ? [0.08, 0.14, 0.25] : [0.51, 0.73, 0.90];
    const sunTint = isNight ? [0.16, 0.24, 0.36] : [1.0, 0.94, 0.80];

    gl.viewport(0, 0, glCvs.width, glCvs.height);
    gl.clearColor(fogColor[0], fogColor[1], fogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1) Sky dome pass (no depth write)
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.useProgram(skyProg);
    const su = skyProg._u;
    gl.uniform3f(su.uForward, mats.forward.x, mats.forward.y, mats.forward.z);
    gl.uniform3f(su.uRight, mats.right.x, mats.right.y, mats.right.z);
    gl.uniform3f(su.uUp, mats.up.x, mats.up.y, mats.up.z);
    gl.uniform1f(su.uTanHalfFov, Math.tan((FOV_DEG * 0.5) * DEG));
    gl.uniform1f(su.uAspect, w / h);
    gl.uniform3fv(su.uZenith, zenith);
    gl.uniform3fv(su.uMidSky, midSky);
    gl.uniform3fv(su.uHorizon, fogColor);
    gl.uniform3fv(su.uSunDir, sunDir);
    gl.uniform3fv(su.uSunTint, sunTint);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyVbo);
    gl.enableVertexAttribArray(su.aPos);
    gl.vertexAttribPointer(su.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 2) 3D Terrain relief mesh pass
    if (terIndexCount > 0) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);

      gl.useProgram(terProg);
      const tu = terProg._u;
      gl.uniformMatrix4fv(tu.uViewProj, false, mats.viewProj);
      gl.uniform3f(tu.uEyePos, mats.eye.x, mats.eye.y, mats.eye.z);
      gl.uniform3fv(tu.uSunDir, sunDir);
      gl.uniform3fv(tu.uFogColor, fogColor);
      gl.uniform1f(tu.uFogStart, mats.camDist * 1.15);
      gl.uniform1f(tu.uFogEnd, Math.max(patch.halfSpanM * 1.45, mats.camDist * 3.1));
      gl.uniform1f(tu.uNight, isNight ? 1.0 : 0.0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, terTex);
      gl.uniform1i(tu.uMapTex, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, terVbo);
      gl.enableVertexAttribArray(tu.aPos);
      gl.vertexAttribPointer(tu.aPos, 3, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(tu.aNorm);
      gl.vertexAttribPointer(tu.aNorm, 3, gl.FLOAT, false, 32, 12);
      gl.enableVertexAttribArray(tu.aUv);
      gl.vertexAttribPointer(tu.aUv, 2, gl.FLOAT, false, 32, 24);

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, terIbo);
      gl.drawElements(gl.TRIANGLES, terIndexCount, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.CULL_FACE);
    }

    // 3) Crisp native-DPR 3D overlay (routes, tracks, GPS beacon, 3D summit & place labels)
    const drawnLabels = renderHudOverlay(mats, w, h, hudDpr, isNight);

    // Update top HUD heading & altitude readout cleanly
    const hdgEl = document.getElementById('gHdgTop');
    if (hdgEl) hdgEl.textContent = Math.round(cam.bearingDeg) + '°';
    const altEl = document.getElementById('gAlt');
    if (altEl && patch.demReady) altEl.textContent = '▲ ' + Math.round(samplePatchElevM(loc.wx, loc.wz)) + ' m';

    // Expose inspection state for automated tests (never visible in UI)
    window.__terrain3dState = {
      active: true,
      pitchDeg: +cam.pitchDeg.toFixed(1),
      bearingDeg: +cam.bearingDeg.toFixed(1),
      lat: +cam.lat.toFixed(5),
      lon: +cam.lon.toFixed(5),
      zoom: +cam.zoom.toFixed(2),
      demReady: patch.demReady,
      texTilesDrawn: patch.texTilesDrawn,
      labelCount: drawnLabels,
      isSoftwareGl
    };
  }

  function renderHudOverlay(mats, w, h, dpr, isNight) {
    if (!hudCtx) return 0;
    hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    hudCtx.clearRect(0, 0, w, h);

    const vp = mats.viewProj;
    const exag = patch.exag;
    const drawGeoPolyline = (pts, strokeCol, widthPx) => {
      if (!Array.isArray(pts) || pts.length < 2) return;
      const step = Math.max(1, Math.floor(pts.length / 240));
      hudCtx.beginPath();
      let started = false;
      for (let i = 0; i < pts.length; i += step) {
        const pt = pts[i];
        const lat = pt.lat != null ? pt.lat : pt[0];
        const lon = pt.lng != null ? pt.lng : (pt.lon != null ? pt.lon : pt[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const loc = geoToLocal(lat, lon);
        if (Math.abs(loc.wx) > patch.halfSpanM || Math.abs(loc.wz) > patch.halfSpanM) { started = false; continue; }
        const wy = (samplePatchElevM(loc.wx, loc.wz) + 8) * exag;
        const sp = HikeMath.projectWorldTo3dScreen(loc.wx, wy, loc.wz, vp, w, h);
        if (!sp.visible) { started = false; continue; }
        if (!started) { hudCtx.moveTo(sp.x, sp.y); started = true; }
        else hudCtx.lineTo(sp.x, sp.y);
      }
      if (!started) return;
      hudCtx.lineCap = 'round';
      hudCtx.lineJoin = 'round';
      hudCtx.strokeStyle = 'rgba(15, 23, 30, 0.72)';
      hudCtx.lineWidth = widthPx + 2.6;
      hudCtx.stroke();
      hudCtx.strokeStyle = strokeCol;
      hudCtx.lineWidth = widthPx;
      hudCtx.stroke();
    };

    // Loaded GPX track
    if (typeof curTrack !== 'undefined' && curTrack && Array.isArray(curTrack.pts)) {
      drawGeoPolyline(curTrack.pts, '#ff6b35', 3.4);
    }
    // Active planned route segments
    if (typeof rSegs !== 'undefined' && Array.isArray(rSegs) && rSegs.length > 0) {
      for (const seg of rSegs) {
        if (seg && Array.isArray(seg.pts)) drawGeoPolyline(seg.pts, '#22c55e', 3.6);
      }
    }

    // GPS blue beacon if inside terrain patch
    if (typeof me !== 'undefined' && me && Number.isFinite(me.lat) && Number.isFinite(me.lng)) {
      const ml = geoToLocal(me.lat, me.lng);
      if (Math.abs(ml.wx) <= patch.halfSpanM && Math.abs(ml.wz) <= patch.halfSpanM) {
        const my = (samplePatchElevM(ml.wx, ml.wz) + 6) * exag;
        const sp = HikeMath.projectWorldTo3dScreen(ml.wx, my, ml.wz, vp, w, h);
        if (sp.visible) {
          hudCtx.beginPath();
          hudCtx.arc(sp.x, sp.y, 11, 0, Math.PI * 2);
          hudCtx.fillStyle = 'rgba(37, 99, 235, 0.25)';
          hudCtx.fill();
          hudCtx.beginPath();
          hudCtx.arc(sp.x, sp.y, 5.5, 0, Math.PI * 2);
          hudCtx.fillStyle = '#2563eb';
          hudCtx.fill();
          hudCtx.lineWidth = 2;
          hudCtx.strokeStyle = '#ffffff';
          hudCtx.stroke();
        }
      }
    }

    // Saved markers (MK)
    if (typeof MK !== 'undefined' && Array.isArray(MK) && MK.length > 0) {
      for (const mk of MK) {
        const ml = geoToLocal(mk.lat, mk.lng);
        if (Math.abs(ml.wx) > patch.halfSpanM || Math.abs(ml.wz) > patch.halfSpanM) continue;
        const wy = samplePatchElevM(ml.wx, ml.wz) * exag;
        const sp = HikeMath.projectWorldTo3dScreen(ml.wx, wy, ml.wz, vp, w, h);
        if (!sp.visible || sp.x < 16 || sp.x > w - 16 || sp.y < 36 || sp.y > h - 24) continue;
        hudCtx.beginPath();
        hudCtx.moveTo(sp.x, sp.y);
        hudCtx.lineTo(sp.x, sp.y - 16);
        hudCtx.strokeStyle = 'rgba(20, 26, 22, 0.78)';
        hudCtx.lineWidth = 2;
        hudCtx.stroke();
        hudCtx.beginPath();
        hudCtx.arc(sp.x, sp.y - 18, 4.5, 0, Math.PI * 2);
        hudCtx.fillStyle = '#ef4444';
        hudCtx.fill();
        hudCtx.strokeStyle = '#ffffff';
        hudCtx.lineWidth = 1.6;
        hudCtx.stroke();
      }
    }

    // 3D Projected Labels (Cities, Villages, Peaks, Lakes) with collision avoidance
    const fontFamily = typeof G_AT_FONT !== 'undefined' ? G_AT_FONT : '"Architects Daughter", cursive, sans-serif';
    const boxes = [];
    const collides = (x0, y0, x1, y1) => {
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return true;
      }
      return false;
    };

    let drawn = 0;
    const maxLabels = w < 520 ? 18 : 28;
    const maxDepth = Math.max(patch.halfSpanM * 1.4, mats.camDist * 2.8);

    for (let i = 0; i < patch.labels.length && drawn < maxLabels; i++) {
      const it = patch.labels[i];
      const wy = it.elevM * exag;
      const sp = HikeMath.projectWorldTo3dScreen(it.wx, wy, it.wz, vp, w, h);
      if (!sp.visible || sp.depth > maxDepth) continue;
      if (sp.x < 34 || sp.x > w - 34 || sp.y < 48 || sp.y > h - 68) continue;

      const depthT = Math.max(0, Math.min(1, (sp.depth - mats.camDist * 0.55) / (maxDepth * 0.72)));
      const alpha = Math.max(0.45, 1 - depthT * 0.52);

      const isPeak = it.kind === 'peak';
      const isWater = it.kind === 'water';
      const fSize = it.fontTier === 'city' ? 16 : it.fontTier === 'town' ? 14.5 : it.fontTier === 'village' ? 13 : isWater ? 13 : 12.2;
      const weight = (it.fontTier === 'city' || it.fontTier === 'town' || isPeak) ? '700' : '600';
      const italic = isWater ? 'italic ' : '';
      let text = it.name;
      if (isPeak && it.eleDisp) {
        const eleStr = String(it.eleDisp);
        text = it.name.endsWith(eleStr) ? (it.name + ' m') : (it.name + ' ' + eleStr + ' m');
      }

      hudCtx.font = italic + weight + ' ' + fSize + 'px ' + fontFamily;
      const tw = hudCtx.measureText(text).width;
      const pinH = isPeak ? 22 : (isWater ? 4 : 10);
      const lx = sp.x;
      const ly = sp.y - pinH;

      const bx0 = lx - tw * 0.5 - 6;
      const bx1 = lx + tw * 0.5 + 6;
      const by0 = ly - fSize - 3;
      const by1 = ly + 5;
      if (bx0 < 8 || bx1 > w - 8 || by0 < 38 || by1 > h - 66) continue;
      if (collides(bx0, by0, bx1, by1)) continue;
      boxes.push([bx0, by0, bx1, by1]);

      hudCtx.save();
      hudCtx.globalAlpha = alpha;
      hudCtx.textAlign = 'center';
      hudCtx.textBaseline = 'bottom';

      if (isPeak) {
        // Vertical alpine summit leader stem + crisp summit triangle
        hudCtx.beginPath();
        hudCtx.moveTo(sp.x, sp.y - 2);
        hudCtx.lineTo(sp.x, ly + 3);
        hudCtx.strokeStyle = isNight ? 'rgba(226, 232, 240, 0.72)' : 'rgba(30, 41, 59, 0.58)';
        hudCtx.lineWidth = 1.25;
        hudCtx.stroke();

        hudCtx.beginPath();
        hudCtx.moveTo(sp.x, sp.y - 6.5);
        hudCtx.lineTo(sp.x - 4.2, sp.y + 0.8);
        hudCtx.lineTo(sp.x + 4.2, sp.y + 0.8);
        hudCtx.closePath();
        hudCtx.fillStyle = isNight ? '#f8fafc' : '#26211c';
        hudCtx.fill();
      } else if (!isWater) {
        hudCtx.beginPath();
        hudCtx.arc(sp.x, sp.y, it.fontTier === 'city' ? 3.4 : 2.5, 0, Math.PI * 2);
        hudCtx.fillStyle = isNight ? '#f8fafc' : '#1f2933';
        hudCtx.fill();
        hudCtx.strokeStyle = isNight ? '#0f172a' : 'rgba(255,255,255,0.85)';
        hudCtx.lineWidth = 1.2;
        hudCtx.stroke();
      }

      // Clean stroke-free legibility with soft luminance shadow
      hudCtx.shadowColor = isNight ? 'rgba(0, 0, 0, 0.85)' : 'rgba(255, 255, 255, 0.92)';
      hudCtx.shadowBlur = 4;
      hudCtx.shadowOffsetX = 0;
      hudCtx.shadowOffsetY = 0;
      hudCtx.fillStyle = isWater
        ? (isNight ? '#93c5fd' : '#165a8a')
        : isPeak
          ? (isNight ? '#f1f5f9' : '#2c221b')
          : (isNight ? '#ffffff' : '#141a20');
      hudCtx.fillText(text, lx, ly);
      hudCtx.restore();
      drawn++;
    }
    return drawn;
  }

  let dirtyRender = false;
  function requestRender() {
    if (!active) return;
    dirtyRender = true;
    if (pendingRender || afterDrawLock) return;
    pendingRender = true;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      pendingRender = false;
      if (!active) { dirtyRender = false; return; }
      dirtyRender = false;
      renderNow();
      if (isSoftwareGl && isWebGL2 && gl && gl.fenceSync) {
        afterDrawLock = true;
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!fence) {
          afterDrawLock = false;
          if (dirtyRender) requestRender();
          return;
        }
        gl.flush();
        let tries = 0;
        const poll = () => {
          if (!gl || !active) {
            try { gl && gl.deleteSync(fence); } catch (e) {}
            afterDrawLock = false;
            return;
          }
          tries++;
          const st = gl.clientWaitSync(fence, 0, 0);
          if (st === gl.ALREADY_SIGNALED || st === gl.CONDITION_SATISFIED || st === gl.WAIT_FAILED || tries >= 20) {
            gl.deleteSync(fence);
            afterDrawLock = false;
            if (dirtyRender) requestRender();
          } else {
            setTimeout(poll, 16);
          }
        };
        setTimeout(poll, 16);
      } else if (dirtyRender) {
        requestRender();
      }
    });
  }

  function schedulePatchCheck() {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      if (active) buildPatch(false);
    }, 140);
  }

  /* ---------- Enter / Exit 3D Lifecycle ---------- */
  function enter3d(initialPitchDeg = 14) {
    if (active) return true;
    if (!isFreeMode()) return false;
    if (!ensureDomAndGl()) return false;

    const c = map.getCenter();
    cam.lat = c.lat;
    cam.lon = c.lng;
    cam.zoom = Math.max(9.5, Math.min(16.8, map.getZoom()));
    cam.pitchDeg = Math.max(6, Math.min(68, initialPitchDeg));
    cam.bearingDeg = (typeof mapAng !== 'undefined' && Number.isFinite(mapAng)) ? HikeMath.normAngle360(-mapAng) : 0;

    // Disable GPS follow lock so free 3D exploration doesn't fight GPS recenter
    if (typeof locLock !== 'undefined') locLock = false;

    active = true;
    wrapEl.style.display = 'block';
    document.body.dataset.terrain3d = 'on';
    document.body.classList.add('terrain3d-on');

    // Sync Back button so mobile/desktop users can also exit cleanly with Back/Esc
    if (typeof gUpdateCross === 'function') gUpdateCross();

    clearInterval(guardTimer);
    guardTimer = setInterval(() => {
      if (active && !isFreeMode()) exit3d(true);
    }, 300);

    buildPatch(true);
    requestRender();
    return true;
  }

  function exit3d(syncToMap = true) {
    if (!active) return;
    active = false;
    clearInterval(guardTimer);
    clearTimeout(rebuildTimer);
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    pendingRender = false;
    dirtyRender = false;
    afterDrawLock = false;
    t3dMouseDrag = null;
    t3dTouchDrag = null;
    mapMouseTilt = null;
    mapTouchTrack = null;

    if (wrapEl) wrapEl.style.display = 'none';
    document.body.dataset.terrain3d = 'off';
    document.body.classList.remove('terrain3d-on');

    if (syncToMap && typeof map !== 'undefined' && map) {
      map.setView([cam.lat, cam.lon], Math.round(cam.zoom * 2) / 2, { animate: false });
      if (typeof updScale === 'function') updScale();
    }
    if (typeof gUpdateCross === 'function') gUpdateCross();
    if (typeof gTickHud === 'function') gTickHud();

    window.__terrain3dState = {
      active: false,
      pitchDeg: 0,
      bearingDeg: 0,
      lat: +cam.lat.toFixed(5),
      lon: +cam.lon.toFixed(5),
      zoom: +cam.zoom.toFixed(2),
      demReady: patch.demReady,
      texTilesDrawn: patch.texTilesDrawn,
      labelCount: 0,
      isSoftwareGl
    };
  }

  function applyCameraStep(delta) {
    const next = HikeMath.stepTerrain3dCamera(cam, delta);
    cam.lat = next.lat;
    cam.lon = next.lon;
    cam.zoom = next.zoom;
    cam.pitchDeg = next.pitchDeg;
    cam.bearingDeg = next.bearingDeg;
    if (next.shouldExitTo2d) {
      exit3d(true);
      return;
    }
    requestRender();
    schedulePatchCheck();
  }

  /* ---------- Interactive Controls Inside 3D Viewport ---------- */
  function bind3dInteractions(el) {
    el.addEventListener('contextmenu', (e) => { if (active) e.preventDefault(); });
    el.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });

    // Mouse controls inside 3D: Left = Pan, Middle or Right = Pitch Tilt + Bearing Orbit
    el.addEventListener('mousedown', (e) => {
      if (!active) return;
      if (e.button === 1 || e.button === 2) {
        e.preventDefault();
        t3dMouseDrag = { kind: 'orbit', x: e.clientX, y: e.clientY };
      } else if (e.button === 0) {
        t3dMouseDrag = { kind: 'pan', x: e.clientX, y: e.clientY };
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (active && t3dMouseDrag) {
        const dx = e.clientX - t3dMouseDrag.x;
        const dy = e.clientY - t3dMouseDrag.y;
        t3dMouseDrag.x = e.clientX;
        t3dMouseDrag.y = e.clientY;
        if (t3dMouseDrag.kind === 'orbit') {
          applyCameraStep({ dPitchDeg: -dy * 0.34, dBearingDeg: dx * 0.34 });
        } else {
          applyCameraStep({ panPxX: dx, panPxY: dy });
        }
      }
    });

    window.addEventListener('mouseup', () => {
      if (active && t3dMouseDrag) {
        const wasOrbit = t3dMouseDrag.kind === 'orbit';
        t3dMouseDrag = null;
        if (wasOrbit) applyCameraStep({ released: true });
      }
    });

    el.addEventListener('wheel', (e) => {
      if (!active) return;
      e.preventDefault();
      const dz = e.deltaY < 0 ? 0.38 : -0.38;
      applyCameraStep({ dZoom: dz });
    }, { passive: false });

    // Touch controls inside 3D: 1-finger pan, 2-finger pinch + twist + parallel vertical tilt
    el.addEventListener('touchstart', (e) => {
      if (!active) return;
      e.preventDefault();
      if (e.touches.length === 1) {
        t3dTouchDrag = { mode: 'pan', x: e.touches[0].clientX, y: e.touches[0].clientY };
      } else if (e.touches.length >= 2) {
        const a = e.touches[0], b = e.touches[1];
        t3dTouchDrag = {
          mode: 'two',
          ax: a.clientX, ay: a.clientY,
          bx: b.clientX, by: b.clientY,
          dist: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY),
          ang: Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX),
          midY: (a.clientY + b.clientY) * 0.5
        };
      }
    }, { passive: false });

    el.addEventListener('touchmove', (e) => {
      if (!active || !t3dTouchDrag) return;
      e.preventDefault();
      if (e.touches.length === 1 && t3dTouchDrag.mode === 'pan') {
        const dx = e.touches[0].clientX - t3dTouchDrag.x;
        const dy = e.touches[0].clientY - t3dTouchDrag.y;
        t3dTouchDrag.x = e.touches[0].clientX;
        t3dTouchDrag.y = e.touches[0].clientY;
        applyCameraStep({ panPxX: dx, panPxY: dy });
      } else if (e.touches.length >= 2) {
        const a = e.touches[0], b = e.touches[1];
        const dist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
        const ang = Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX);
        const midY = (a.clientY + b.clientY) * 0.5;
        if (t3dTouchDrag.mode !== 'two') {
          t3dTouchDrag = { mode: 'two', ax: a.clientX, ay: a.clientY, bx: b.clientX, by: b.clientY, dist, ang, midY };
          return;
        }
        const dZoom = t3dTouchDrag.dist > 8 ? Math.log2(dist / t3dTouchDrag.dist) * 1.15 : 0;
        const dAng = HikeMath.normAngle180(((ang - t3dTouchDrag.ang) * 180) / Math.PI);
        const dMidY = midY - t3dTouchDrag.midY;
        const dyA = a.clientY - t3dTouchDrag.ay;
        const dyB = b.clientY - t3dTouchDrag.by;
        const parallelVert = (dyA * dyB) > 0 && Math.abs(dZoom) < 0.08;
        const dPitch = parallelVert ? (-dMidY * 0.34) : 0;

        t3dTouchDrag.ax = a.clientX; t3dTouchDrag.ay = a.clientY;
        t3dTouchDrag.bx = b.clientX; t3dTouchDrag.by = b.clientY;
        t3dTouchDrag.dist = dist;
        t3dTouchDrag.ang = ang;
        t3dTouchDrag.midY = midY;

        applyCameraStep({ dZoom, dBearingDeg: -dAng * 0.85, dPitchDeg: dPitch });
      }
    }, { passive: false });

    el.addEventListener('touchend', (e) => {
      if (!active) return;
      if (e.touches.length === 0) {
        const wasTwo = t3dTouchDrag && t3dTouchDrag.mode === 'two';
        t3dTouchDrag = null;
        if (wasTwo) applyCameraStep({ released: true });
      } else if (e.touches.length === 1) {
        t3dTouchDrag = { mode: 'pan', x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
    });
  }

  /* ---------- Free-Mode Entry Gestures on 2D Leaflet #map ---------- */
  function bindMapEntryGestures() {
    const mapEl = document.getElementById('map');
    if (!mapEl) return;

    // 1) PC: Middle mouse button drag UP/sideways enters real 3D terrain (free mode only)
    mapEl.addEventListener('auxclick', (e) => {
      if (e.button === 1 && isFreeMode()) e.preventDefault();
    }, true);

    mapEl.addEventListener('mousedown', (e) => {
      if (active || e.button !== 1) return;
      if (!isFreeMode()) return;
      e.preventDefault();
      e.stopPropagation();
      mapMouseTilt = { startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, accPitch: 0, accBearing: 0 };
    }, true);

    window.addEventListener('mousemove', (e) => {
      if (!mapMouseTilt) return;
      const dx = e.clientX - mapMouseTilt.lastX;
      const dy = e.clientY - mapMouseTilt.lastY;
      mapMouseTilt.lastX = e.clientX;
      mapMouseTilt.lastY = e.clientY;

      if (!active) {
        mapMouseTilt.accPitch = Math.max(0, Math.min(68, mapMouseTilt.accPitch - dy * 0.36));
        mapMouseTilt.accBearing += dx * 0.34;
        if (mapMouseTilt.accPitch >= 5 || Math.abs(e.clientY - mapMouseTilt.startY) >= 14) {
          const p0 = Math.max(10, mapMouseTilt.accPitch);
          if (enter3d(p0)) {
            cam.bearingDeg = HikeMath.normAngle360(cam.bearingDeg + mapMouseTilt.accBearing);
            t3dMouseDrag = { kind: 'orbit', x: e.clientX, y: e.clientY };
            mapMouseTilt = null;
            requestRender();
          } else {
            mapMouseTilt = null;
          }
        }
      }
    }, true);

    window.addEventListener('mouseup', (e) => {
      if (mapMouseTilt && e.button === 1) {
        mapMouseTilt = null;
      }
    }, true);

    // 2) Mobile Touch: Two-finger parallel vertical drag UP enters real 3D terrain (free mode only)
    mapEl.addEventListener('touchstart', (e) => {
      if (active) return;
      if (e.touches.length === 2 && isFreeMode()) {
        mapTouchTrack = {
          p0a: { x: e.touches[0].clientX, y: e.touches[0].clientY },
          p0b: { x: e.touches[1].clientX, y: e.touches[1].clientY },
          decided: 'undecided'
        };
      } else {
        mapTouchTrack = null;
      }
    }, { capture: true, passive: true });

    mapEl.addEventListener('touchmove', (e) => {
      if (active || !mapTouchTrack || e.touches.length < 2) return;
      if (mapTouchTrack.decided === 'pinch') return;
      const p1a = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      const p1b = { x: e.touches[1].clientX, y: e.touches[1].clientY };
      const res = HikeMath.classifyTwoFingerGesture(mapTouchTrack.p0a, mapTouchTrack.p0b, p1a, p1b);
      if (res.kind === 'pinch') {
        mapTouchTrack.decided = 'pinch';
        return;
      }
      if (res.kind === 'tilt' && res.avgDy < -12) {
        // Two fingers dragged upward in parallel -> enter real 3D terrain!
        e.preventDefault();
        e.stopPropagation();
        const initPitch = Math.max(12, Math.min(62, -res.avgDy * 0.42));
        if (enter3d(initPitch)) {
          const dist = Math.hypot(p1b.x - p1a.x, p1b.y - p1a.y);
          const ang = Math.atan2(p1b.y - p1a.y, p1b.x - p1a.x);
          t3dTouchDrag = {
            mode: 'two',
            ax: p1a.x, ay: p1a.y,
            bx: p1b.x, by: p1b.y,
            dist, ang,
            midY: (p1a.y + p1b.y) * 0.5
          };
          mapTouchTrack = null;
        }
      }
    }, { capture: true, passive: false });

    mapEl.addEventListener('touchend', (e) => {
      if (e.touches.length < 2) mapTouchTrack = null;
    }, { capture: true, passive: true });

    // Keyboard shortcuts while 3D is active
    window.addEventListener('keydown', (e) => {
      if (!active) return;
      if (e.key === 'Escape') { e.preventDefault(); exit3d(true); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); applyCameraStep({ dZoom: 0.6 }); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); applyCameraStep({ dZoom: -0.6 }); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); applyCameraStep({ dBearingDeg: -10 }); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); applyCameraStep({ dBearingDeg: 10 }); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); applyCameraStep({ dPitchDeg: 6 }); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); applyCameraStep({ dPitchDeg: -6, released: cam.pitchDeg - 6 < 4.5 }); }
    });

    window.addEventListener('resize', () => {
      if (active) requestRender();
    });
  }

  /* ---------- Global Integration Hooks ---------- */
  window.gTerrain3dIsActive = () => active;
  window.gTerrain3dExit = (syncMap = true) => exit3d(syncMap);
  window.gTerrain3dRedrawTheme = () => { if (active) requestRender(); };
  window.gTerrain3dHandleKey = (k) => {
    if (!active) return false;
    if (k === 'back') { exit3d(true); return true; }
    if (k === 'zin') { applyCameraStep({ dZoom: 0.65 }); return true; }
    if (k === 'zout') { applyCameraStep({ dZoom: -0.65 }); return true; }
    if (k === 'menu' || k === 'sos') { exit3d(true); return false; }
    return false;
  };

  document.body.dataset.terrain3d = 'off';
  window.__terrain3dState = { active: false, pitchDeg: 0, bearingDeg: 0, lat: 0, lon: 0, zoom: 0, demReady: false, texTilesDrawn: 0, labelCount: 0, isSoftwareGl: false };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindMapEntryGestures);
  } else {
    bindMapEntryGestures();
  }
})();
