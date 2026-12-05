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
  let outerTex = null, innerTex = null, terAnisoExt = null, terMaxAniso = 1;
  let outerCanvas = null, outerCtx = null, innerCanvas = null, innerCtx = null;
  let rafId = 0, pendingRender = false, afterDrawLock = false;
  let guardTimer = 0, rebuildTimer = 0, revealTimer = 0;
  let savedLeafletDrag = false, savedLeafletTouchZoom = false;
  let suppressCtxUntil = 0, swapCount = 0, baseTileCacheHits = 0;
  let inFlightJob = null;
  const hudTextWidthCache = new Map();
  const yieldFrameSlice = () => new Promise(r => setTimeout(r, 0));

  function measureHudText(font, text) {
    const key = font + '|' + text;
    const hit = hudTextWidthCache.get(key);
    if (hit !== undefined) return hit;
    hudCtx.font = font;
    const w = hudCtx.measureText(text).width;
    if (hudTextWidthCache.size >= 900) hudTextWidthCache.delete(hudTextWidthCache.keys().next().value);
    hudTextWidthCache.set(key, w);
    return w;
  }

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
    layerStyle: { id: 'alptopo', baseHex: '#f3efdc', reliefStrength: 0.32, bakedHillshade: true, useVector: true },
    halfSpanM: 6000,
    innerHalfM: 2200,
    innerScale: 2.7,
    innerReady: false,
    innerTileZ: 14,
    outerTileZ: 12,
    gridN: 129,
    elevGrid: null,      // Float32Array(gridN * gridN)
    minElevM: 0,
    maxElevM: 1000,
    centerElevM: 500,
    exag: 1.35,
    demReady: false,
    hasTexture: false,
    texTilesDrawn: 0,
    innerTilesDrawn: 0,
    outerTilesDrawn: 0,
    contoursDrawn: 0,
    buildSeq: 0,
    labels: [],          // Cached 3D feature labels in patch
    pois: []             // Cached 3D POI symbols + labels in patch (Alpska Topo)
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
  function geoToLocalFor(lat, lon, originLat, originLon) {
    const cosLat = Math.max(0.15, Math.cos(originLat * DEG));
    const wx = (lon - originLon) * 111320 * cosLat;
    const wz = -(lat - originLat) * 111320; // North is -Z, South is +Z
    return { wx, wz };
  }

  function geoToLocal(lat, lon) {
    return geoToLocalFor(lat, lon, patch.lat, patch.lon);
  }

  function localToGeo(wx, wz) {
    const cosLat = Math.max(0.15, Math.cos(patch.lat * DEG));
    const lat = Math.max(-MAX_LAT, Math.min(MAX_LAT, patch.lat - wz / 111320));
    const lon = patch.lon + wx / (111320 * cosLat);
    return { lat, lon };
  }

  function sampleElevFrom(grid, gridN, halfSpanM, wx, wz, fallbackElev = 0) {
    if (!grid) return fallbackElev;
    const N = gridN;
    const half = halfSpanM;
    const u = (wx / (2 * half)) + 0.5;
    const v = (wz / (2 * half)) + 0.5;
    const fx = Math.max(0, Math.min(N - 1, u * (N - 1)));
    const fy = Math.max(0, Math.min(N - 1, v * (N - 1)));
    const x0 = fx | 0, y0 = fy | 0;
    const x1 = x0 < N - 1 ? x0 + 1 : N - 1;
    const y1 = y0 < N - 1 ? y0 + 1 : N - 1;
    const tx = fx - x0, ty = fy - y0;
    const r0 = y0 * N, r1 = y1 * N;
    const top = grid[r0 + x0] + (grid[r0 + x1] - grid[r0 + x0]) * tx;
    const bot = grid[r1 + x0] + (grid[r1 + x1] - grid[r1 + x0]) * tx;
    return top + (bot - top) * ty;
  }

  function samplePatchElevM(wx, wz) {
    return sampleElevFrom(patch.elevGrid, patch.gridN, patch.halfSpanM, wx, wz, patch.centerElevM || 0);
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
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform sampler2D uOuterTex;
    uniform sampler2D uInnerTex;
    uniform float uInnerScale;
    uniform float uInnerReady;
    uniform float uReliefStrength;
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
      vec3 outerCol = texture2D(uOuterTex, vUv).rgb;
      vec3 texCol = outerCol;
      if (uInnerReady > 0.5) {
        vec2 innerUv = (vUv - vec2(0.5)) * uInnerScale + vec2(0.5);
        float edgeDist = max(abs(innerUv.x - 0.5), abs(innerUv.y - 0.5));
        if (edgeDist < 0.5) {
          vec3 innerCol = texture2D(uInnerTex, clamp(innerUv, 0.0005, 0.9995)).rgb;
          float blend = 1.0 - smoothstep(0.41, 0.495, edgeDist);
          texCol = mix(outerCol, innerCol, blend);
        }
      }
      vec3 n = normalize(vNorm);
      float ndl = clamp(dot(n, uSunDir), 0.0, 1.0);
      // Sculptural NW alpine sun + subtle cool sky ambient, scaled cleanly per layer
      // so baked-hillshade maps (Alpska Topo / Topo) preserve authentic colors & contours.
      vec3 rawLit = mix(vec3(0.76, 0.81, 0.90), vec3(1.16, 1.13, 1.06), ndl);
      float slope = 1.0 - clamp(n.y, 0.0, 1.0);
      rawLit += vec3(0.06, 0.05, 0.02) * slope * ndl;
      vec3 lit = mix(vec3(1.0), rawLit, uReliefStrength);
      vec3 col = texCol * lit;
      if (uNight > 0.5) {
        col = col * vec3(0.62, 0.68, 0.80);
      }
      // Smooth aerial perspective fog + circular perimeter fade into horizon sky
      float distFog = clamp((vDist - uFogStart) / max(1.0, uFogEnd - uFogStart), 0.0, 1.0);
      distFog = distFog * distFog * (3.0 - 2.0 * distFog);
      float fogAmt = clamp(max(distFog * 0.84, vEdgeFade), 0.0, 1.0);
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
        terMaxAniso = Math.min(16, gl.getParameter(terAnisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1);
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
        uOuterTex: gl.getUniformLocation(terProg, 'uOuterTex'),
        uInnerTex: gl.getUniformLocation(terProg, 'uInnerTex'),
        uInnerScale: gl.getUniformLocation(terProg, 'uInnerScale'),
        uInnerReady: gl.getUniformLocation(terProg, 'uInnerReady'),
        uReliefStrength: gl.getUniformLocation(terProg, 'uReliefStrength'),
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

      const initRingTex = () => {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([243, 239, 220, 255]));
        return tex;
      };
      outerTex = initRingTex();
      innerTex = initRingTex();

      const maxGpuTex = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048, 2048);
      outerCanvas = document.createElement('canvas');
      outerCanvas.width = isSoftwareGl ? 512 : maxGpuTex;
      outerCanvas.height = outerCanvas.width;
      outerCtx = outerCanvas.getContext('2d');

      innerCanvas = document.createElement('canvas');
      innerCanvas.width = isSoftwareGl ? 1024 : maxGpuTex;
      innerCanvas.height = innerCanvas.width;
      innerCtx = innerCanvas.getContext('2d');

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

  /* ---------- Terrain Heightfield + Dual-Ring Draped Map Texture Builder ---------- */
  function uploadRingTexture(tex, cvs) {
    if (!gl || !tex || !cvs) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cvs);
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

  async function buildDemStage(seq, originLat, originLon, halfSpanM, N, demZ) {
    const cosLat = Math.max(0.15, Math.cos(originLat * DEG));
    const dLat = halfSpanM / 111320;
    const dLon = halfSpanM / (111320 * cosLat);
    const latN = Math.min(MAX_LAT, originLat + dLat);
    const latS = Math.max(-MAX_LAT, originLat - dLat);
    const lonW = originLon - dLon;
    const lonE = originLon + dLon;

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
    if (!active || seq !== patch.buildSeq) return null;

    const grid = new Float32Array(N * N);
    let minE = Infinity, maxE = -Infinity;
    const hasDem = demMap.size > 0;
    const nDem = Math.pow(2, demZ);
    for (let j = 0; j < N; j++) {
      const wz = ((j / (N - 1)) - 0.5) * 2 * halfSpanM;
      const gLat = Math.max(-MAX_LAT, Math.min(MAX_LAT, originLat - wz / 111320));
      const rad = gLat * DEG;
      const tyF = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) * 0.5 * nDem;
      const ty = Math.max(0, Math.min(maxDemCoord, Math.floor(tyF)));
      const py = (tyF - ty) * 255;

      for (let i = 0; i < N; i++) {
        const wx = ((i / (N - 1)) - 0.5) * 2 * halfSpanM;
        const gLon = originLon + wx / (111320 * cosLat);
        const txF = ((gLon + 180) / 360) * nDem;
        const tx = Math.max(0, Math.min(maxDemCoord, Math.floor(txF)));
        const px = (txF - tx) * 255;
        const tile = demMap.get(tx + '/' + ty);
        let el = 0;
        if (tile && typeof HikeMath !== 'undefined' && typeof HikeMath.sampleDemBicubic === 'function') {
          el = HikeMath.sampleDemBicubic(tile, px, py);
        } else if (tile && typeof gAtSampleBilinear === 'function') {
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

    const finalGrid = (hasDem && typeof gAtSmoothGrid === 'function')
      ? gAtSmoothGrid(grid, N, N, 0.22)
      : grid;
    const minElevM = Number.isFinite(minE) ? minE : 0;
    const maxElevM = Number.isFinite(maxE) ? maxE : 500;
    const centerElevM = sampleElevFrom(finalGrid, N, halfSpanM, 0, 0, 500);
    return { elevGrid: finalGrid, minElevM, maxElevM, centerElevM, demReady: hasDem, latN, latS, lonW, lonE };
  }

  async function renderRingTiles(seq, originLat, originLon, ringHalfM, reqTileZ, ringSize, ringDpr, layIdx, layerStyle, scaleM, isBackground = false) {
    if (!active || seq !== patch.buildSeq) return null;
    const cosLat = Math.max(0.15, Math.cos(originLat * DEG));
    const dLat = ringHalfM / 111320;
    const dLon = ringHalfM / (111320 * cosLat);
    const latN = Math.min(MAX_LAT, originLat + dLat);
    const latS = Math.max(-MAX_LAT, originLat - dLat);
    const lonW = originLon - dLon;
    const lonE = originLon + dLon;

    let tileZ = Math.max(9, Math.min(16, reqTileZ));
    const calcBounds = (z) => {
      const maxT = (1 << z) - 1;
      const tNW = mercatorTileCoords(latN, lonW, z);
      const tSE = mercatorTileCoords(latS, lonE, z);
      return {
        x0: Math.max(0, Math.floor(tNW.x)),
        x1: Math.min(maxT, Math.floor(tSE.x)),
        y0: Math.max(0, Math.floor(tNW.y)),
        y1: Math.min(maxT, Math.floor(tSE.y))
      };
    };

    let b = calcBounds(tileZ);
    while ((b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1) > 36 && tileZ > 9) {
      tileZ--;
      b = calcBounds(tileZ);
    }

    const stageCvs = document.createElement('canvas');
    stageCvs.width = ringSize;
    stageCvs.height = ringSize;
    const stageCtx = stageCvs.getContext('2d');
    if (!stageCtx) return null;
    stageCtx.fillStyle = layerStyle.baseHex;
    stageCtx.fillRect(0, 0, ringSize, ringSize);
    stageCtx.imageSmoothingEnabled = true;
    stageCtx.imageSmoothingQuality = 'high';

    const drawTileToStage = (srcEl, tx, ty) => {
      const tb = tileBoundsLatLon(tx, ty, tileZ);
      const nw = geoToLocalFor(tb.latN, tb.lonW, originLat, originLon);
      const se = geoToLocalFor(tb.latS, tb.lonE, originLat, originLon);
      const u0 = (nw.wx / (2 * ringHalfM)) + 0.5;
      const v0 = (nw.wz / (2 * ringHalfM)) + 0.5;
      const u1 = (se.wx / (2 * ringHalfM)) + 0.5;
      const v1 = (se.wz / (2 * ringHalfM)) + 0.5;
      const dx = u0 * ringSize, dy = v0 * ringSize;
      const dw = (u1 - u0) * ringSize, dh = (v1 - v0) * ringSize;
      if (dw > 0.5 && dh > 0.5) {
        stageCtx.drawImage(srcEl, dx - 0.5, dy - 0.5, dw + 1, dh + 1);
      }
    };

    const vecTileZ = Math.min(14, tileZ);
    const useVectorAlps = (layIdx === 4 || layIdx === 1);
    let tilesDrawn = 0;
    let contoursCount = 0;
    let cacheHits = 0;
    const coordsList = [];
    for (let tx = b.x0; tx <= b.x1; tx++) {
      for (let ty = b.y0; ty <= b.y1; ty++) {
        coordsList.push([tx, ty]);
      }
    }

    // Cooperative frame-paced budget so background ring builds NEVER drop WebGL FPS!
    const sliceBudgetMs = isBackground ? 7 : 14;
    let sliceStart = performance.now();
    const maybeYield = async () => {
      if (performance.now() - sliceStart >= sliceBudgetMs) {
        await yieldFrameSlice();
        sliceStart = performance.now();
      }
    };

    const processTile = async (tx, ty) => {
      if (!active || seq !== patch.buildSeq) return;
      if (useVectorAlps && typeof gVecFetchDecodedTile === 'function') {
        // Fast path: reuse already-rendered 2D Alpska Topo base tile canvas in ~0.2 ms!
        if (layIdx === 4 && typeof gAtLookupBaseTileCanvas === 'function') {
          let cached = gAtLookupBaseTileCanvas(tileZ, tx, ty, ringDpr, scaleM);
          if (!cached) cached = gAtLookupBaseTileCanvas(tileZ, tx, ty, 2, scaleM);
          if (!cached && ringDpr <= 1.55) cached = gAtLookupBaseTileCanvas(tileZ, tx, ty, 1.5, scaleM);
          if (!cached) cached = gAtLookupBaseTileCanvas(tileZ, tx, ty, ringDpr, null);
          if (!cached && ringDpr <= 1.55) cached = gAtLookupBaseTileCanvas(tileZ, tx, ty, 1.5, null);
          if (!cached && ringDpr <= 1.25) cached = gAtLookupBaseTileCanvas(tileZ, tx, ty, 1, null);
          if (cached) {
            drawTileToStage(cached, tx, ty);
            tilesDrawn++;
            cacheHits++;
            baseTileCacheHits++;
            if (typeof HikeMath !== 'undefined' && HikeMath.getAlpTopoContourStyle) {
              const cs = HikeMath.getAlpTopoContourStyle(tileZ, scaleM);
              if (cs && cs.enabled) contoursCount++;
            }
            await maybeYield();
            return;
          }
        }

        const dz = tileZ - vecTileZ;
        let srcZ = vecTileZ, sx = tx >> dz, sy = ty >> dz;
        let layers = await gVecFetchDecodedTile(srcZ, sx, sy, false, 6500);
        // Offline ancestor fallback matching 2D AlpTopoLayer
        if (!layers && srcZ > 10) {
          for (let az = Math.min(srcZ - 1, 12); az >= 10; az--) {
            const ax = tx >> (tileZ - az), ay = ty >> (tileZ - az);
            const hit = await gVecFetchDecodedTile(az, ax, ay, true);
            if (hit) { layers = hit; srcZ = az; sx = ax; sy = ay; break; }
          }
        }
        if (!active || seq !== patch.buildSeq) return;
        const finalDz = tileZ - srcZ;
        const finalScale = 1 << finalDz;
        const offX = (tx - (sx << finalDz)) * 256;
        const offY = (ty - (sy << finalDz)) * 256;

        let demInfo = null;
        if (layIdx === 4 && typeof gAtBuildTileDemInfo === 'function') {
          demInfo = await gAtBuildTileDemInfo(tileZ, tx, ty, scaleM);
        }
        if (!active || seq !== patch.buildSeq) return;
        await maybeYield();
        if (!active || seq !== patch.buildSeq) return;

        const tileCvs = document.createElement('canvas');
        tileCvs.width = Math.round(256 * ringDpr);
        tileCvs.height = Math.round(256 * ringDpr);
        if (layIdx === 4 && typeof gAtDrawBaseTileCanvas === 'function') {
          if (demInfo && demInfo.contours && (demInfo.contours.minor.length || demInfo.contours.major.length)) {
            contoursCount++;
          }
          gAtDrawBaseTileCanvas(tileCvs, layers, demInfo, finalScale, offX, offY, tileZ, ringDpr);
          if (typeof gAtStoreBaseTileCanvas === 'function') {
            gAtStoreBaseTileCanvas(tileZ, tx, ty, ringDpr, scaleM, tileCvs);
          }
        } else if (typeof gVecDrawTileCanvas === 'function') {
          gVecDrawTileCanvas(tileCvs, layers, finalScale, offX, offY, tileZ);
        }
        drawTileToStage(tileCvs, tx, ty);
        tilesDrawn++;
        await maybeYield();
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
          drawTileToStage(img, tx, ty);
          tilesDrawn++;
          await maybeYield();
        }
      }
    };

    // Bounded worker pool prevents CPU/network spikes while panning or loading wide outer rings
    const concurrency = isBackground ? 3 : 6;
    let cursor = 0;
    const workers = [];
    for (let w = 0; w < Math.min(concurrency, coordsList.length); w++) {
      workers.push((async () => {
        while (cursor < coordsList.length) {
          if (!active || seq !== patch.buildSeq) return;
          const idx = cursor++;
          await processTile(coordsList[idx][0], coordsList[idx][1]);
        }
      })());
    }

    await Promise.all(workers);
    if (!active || seq !== patch.buildSeq) return null;
    return { canvas: stageCvs, tileZ, tilesDrawn, contoursCount, cacheHits };
  }

  function reveal3dViewport() {
    clearTimeout(revealTimer);
    revealTimer = 0;
    if (active && wrapEl && !wrapEl.classList.contains('t3d-ready')) {
      wrapEl.classList.add('t3d-ready');
    }
  }

  async function buildPatch(force = false) {
    if (!active || !gl) return;
    const h = wrapEl ? wrapEl.clientHeight || window.innerHeight : window.innerHeight;
    const jobLat = cam.lat;
    const jobLon = cam.lon;
    const jobZoom = cam.zoom;
    const cosLat = Math.max(0.15, Math.cos(jobLat * DEG));
    const mpp = (156543.03392 * cosLat) / Math.pow(2, jobZoom);
    const camDist = (h * 0.5 * mpp) / Math.tan((FOV_DEG * 0.5) * DEG);
    const halfSpanM = Math.max(3600, Math.min(34000, Math.round(camDist * 2.25)));
    const curLayIdx = typeof gLayIdx !== 'undefined' ? gLayIdx : 4;
    const layerStyle = (typeof HikeMath !== 'undefined' && HikeMath.getTerrain3dLayerStyle)
      ? HikeMath.getTerrain3dLayerStyle(curLayIdx)
      : { id: 'alptopo', baseHex: '#f3efdc', reliefStrength: 0.32, bakedHillshade: true, useVector: true };

    if (!force && patch.hasTexture && patch.elevGrid && patch.layerIdx === curLayIdx) {
      const loc = geoToLocal(jobLat, jobLon);
      const drift = Math.hypot(loc.wx, loc.wz);
      const zoomDiff = Math.abs(jobZoom - patch.zoom);
      if (drift < Math.min(patch.innerHalfM * 0.32, patch.halfSpanM * 0.22) && zoomDiff < 0.65) return;
    }

    const lod = (typeof HikeMath !== 'undefined' && HikeMath.calcTerrain3dLodPlan)
      ? HikeMath.calcTerrain3dLodPlan(jobZoom, jobLat, halfSpanM, isSoftwareGl)
      : { innerHalfM: Math.round(halfSpanM * 0.4), innerScale: 2.5, innerTileZ: Math.max(10, Math.min(15, Math.round(jobZoom))), outerTileZ: Math.max(9, Math.min(13, Math.round(jobZoom) - 2)), innerTexSize: isSoftwareGl ? 1024 : 2048, outerTexSize: isSoftwareGl ? 512 : 1024, innerDpr: isSoftwareGl ? 1.5 : 2, outerDpr: 1, demZ: 12 };

    // Do not cancel an identical in-flight build (e.g., mouseup right after entering 3D)
    if (!force && inFlightJob && inFlightJob.layerIdx === curLayIdx) {
      const fLoc = geoToLocalFor(jobLat, jobLon, inFlightJob.lat, inFlightJob.lon);
      const fDrift = Math.hypot(fLoc.wx, fLoc.wz);
      const fZoomDiff = Math.abs(jobZoom - inFlightJob.zoom);
      if (fDrift < Math.min(lod.innerHalfM * 0.28, halfSpanM * 0.2) && fZoomDiff < 0.45) return;
    }

    const isColdOrSwitch = (!patch.hasTexture || !patch.elevGrid || patch.layerIdx !== curLayIdx);
    const seq = ++patch.buildSeq;
    inFlightJob = { seq, lat: jobLat, lon: jobLon, zoom: jobZoom, layerIdx: curLayIdx };
    const N = isSoftwareGl ? 97 : 129;
    const jobExag = (typeof HikeMath !== 'undefined' && HikeMath.calcTerrain3dExag) ? HikeMath.calcTerrain3dExag(jobZoom) : 1.35;

    // Exact 2D scale-bar meters so Alpska Topo contours & detail match 2D 1:1
    const camScaleM = (typeof HikeMath !== 'undefined' && HikeMath.calcScaleBar)
      ? HikeMath.calcScaleBar(jobLat, jobZoom, 90).meters
      : 500;
    const outerScaleM = (typeof HikeMath !== 'undefined' && HikeMath.calcScaleBar)
      ? HikeMath.calcScaleBar(jobLat, lod.outerTileZ, 90).meters
      : 2000;

    // Double-buffered staging: build DEM + inner ring + outer ring COMPLETELY OFF-SCREEN
    // without ever mutating the live patch origin, mesh, or GPU textures!
    // On cold entry, prioritize ONLY DEM + crisp foreground inner ring FIRST so PC 3D opens
    // fast and razor-sharp, then fill the wide 2048px outer horizon ring cleanly in background!
    const demPromise = buildDemStage(seq, jobLat, jobLon, halfSpanM, N, lod.demZ);
    const innerPromise = renderRingTiles(
      seq, jobLat, jobLon, lod.innerHalfM, lod.innerTileZ,
      lod.innerTexSize, lod.innerDpr, curLayIdx, layerStyle, camScaleM,
      !isColdOrSwitch
    );

    const commitPatchState = (demRes, innerRes, outerRes) => {
      patch.lat = jobLat;
      patch.lon = jobLon;
      patch.zoom = jobZoom;
      patch.layerIdx = curLayIdx;
      patch.layerStyle = layerStyle;
      patch.halfSpanM = halfSpanM;
      patch.innerHalfM = lod.innerHalfM;
      patch.innerScale = lod.innerScale;
      patch.gridN = N;
      patch.exag = jobExag;
      patch.elevGrid = demRes.elevGrid;
      patch.minElevM = demRes.minElevM;
      patch.maxElevM = demRes.maxElevM;
      patch.centerElevM = demRes.centerElevM;
      patch.demReady = demRes.demReady;

      uploadTerrainMesh();

      if (innerCanvas && innerCtx && innerRes) {
        if (innerCanvas.width !== lod.innerTexSize) {
          innerCanvas.width = lod.innerTexSize;
          innerCanvas.height = lod.innerTexSize;
        }
        innerCtx.drawImage(innerRes.canvas, 0, 0);
        uploadRingTexture(innerTex, innerCanvas);
        patch.innerTileZ = innerRes.tileZ;
        patch.innerTilesDrawn = innerRes.tilesDrawn;
        patch.innerReady = innerRes.tilesDrawn > 0;
      }

      if (outerCanvas && outerCtx) {
        if (outerCanvas.width !== lod.outerTexSize) {
          outerCanvas.width = lod.outerTexSize;
          outerCanvas.height = lod.outerTexSize;
        }
        if (outerRes) {
          outerCtx.drawImage(outerRes.canvas, 0, 0);
          patch.outerTileZ = outerRes.tileZ;
          patch.outerTilesDrawn = outerRes.tilesDrawn;
        } else {
          // Stamp crisp inner foreground into outer while outer horizon ring finishes
          outerCtx.fillStyle = layerStyle.baseHex;
          outerCtx.fillRect(0, 0, outerCanvas.width, outerCanvas.height);
          const frac = 1 / Math.max(1, patch.innerScale);
          const ox = (0.5 - frac * 0.5) * outerCanvas.width;
          const ow = frac * outerCanvas.width;
          if (innerCanvas) outerCtx.drawImage(innerCanvas, ox, ox, ow, ow);
          patch.outerTileZ = lod.outerTileZ;
          patch.outerTilesDrawn = 0;
        }
        uploadRingTexture(outerTex, outerCanvas);
      }

      patch.hasTexture = true;
      patch.contoursDrawn = (innerRes ? innerRes.contoursCount : 0) + (outerRes ? outerRes.contoursCount : 0);
      patch.texTilesDrawn = (innerRes ? innerRes.tilesDrawn : 0) + (outerRes ? outerRes.tilesDrawn : 0);
      swapCount++;
      collectPatch3dLabels(demRes.latN, demRes.latS, demRes.lonW, demRes.lonE, Math.min(14, patch.innerTileZ), curLayIdx);
    };

    try {
      if (isColdOrSwitch) {
        // Cold entry or layer switch: wait for real DEM + crisp foreground ring BEFORE starting outer ring!
        const [demRes, innerRes] = await Promise.all([demPromise, innerPromise]);
        if (!active || seq !== patch.buildSeq || !demRes || !innerRes) return;

        commitPatchState(demRes, innerRes, null);
        reveal3dViewport();
        renderNow();

        // Now quietly build the crisp wide horizon ring with frame-paced yielding (zero stutter!)
        const outerRes = await renderRingTiles(
          seq, jobLat, jobLon, halfSpanM, lod.outerTileZ,
          lod.outerTexSize, lod.outerDpr, curLayIdx, layerStyle, outerScaleM,
          true
        );
        if (!active || seq !== patch.buildSeq || !outerRes) return;
        if (outerCanvas && outerCtx) {
          if (outerCanvas.width !== lod.outerTexSize) {
            outerCanvas.width = lod.outerTexSize;
            outerCanvas.height = lod.outerTexSize;
          }
          outerCtx.drawImage(outerRes.canvas, 0, 0);
          uploadRingTexture(outerTex, outerCanvas);
        }
        patch.outerTileZ = outerRes.tileZ;
        patch.outerTilesDrawn = outerRes.tilesDrawn;
        patch.contoursDrawn = patch.contoursDrawn + outerRes.contoursCount;
        patch.texTilesDrawn = patch.innerTilesDrawn + outerRes.tilesDrawn;
        collectPatch3dLabels(demRes.latN, demRes.latS, demRes.lonW, demRes.lonE, Math.min(14, patch.innerTileZ), curLayIdx);
        requestRender();
      } else {
        // Live pan/zoom rebuild: keep old patch 100% stable until ALL THREE buffers are ready,
        // then atomically swap mesh + innerTex + outerTex + labels in ONE synchronous frame!
        const outerPromise = renderRingTiles(
          seq, jobLat, jobLon, halfSpanM, lod.outerTileZ,
          lod.outerTexSize, lod.outerDpr, curLayIdx, layerStyle, outerScaleM,
          true
        );
        const [demRes, innerRes, outerRes] = await Promise.all([demPromise, innerPromise, outerPromise]);
        if (!active || seq !== patch.buildSeq || !demRes || !innerRes || !outerRes) return;

        commitPatchState(demRes, innerRes, outerRes);
        requestRender();
      }
    } finally {
      if (inFlightJob && inFlightJob.seq === seq) inFlightJob = null;
    }
  }

  /* ---------- Harvest 3D Mountain Peaks, Cities, Villages, Lakes & Alpska Topo POIs ---------- */
  function collectPatch3dLabels(latN, latS, lonW, lonE, vecTileZ, layIdx) {
    const out = [];
    const rawPeaks = [];
    const rawPois = [];
    const lakeSamples = new Map();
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

    const addPeak = (name, lat, lon, eleM, rank) => {
      if (!name || lat < latS || lat > latN || lon < lonW || lon > lonE) return;
      const key = 'peak:' + name.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      const loc = geoToLocal(lat, lon);
      const terrainElev = samplePatchElevM(loc.wx, loc.wz);
      const useElev = (eleM != null && Number.isFinite(eleM) && eleM > 0) ? Math.max(eleM, terrainElev) : terrainElev;
      rawPeaks.push({
        nm: name,
        eleNum: (eleM != null && Number.isFinite(eleM) && eleM > 0) ? eleM : Math.round(terrainElev),
        rank: Number.isFinite(rank) ? rank : 3,
        x: loc.wx / 25,
        y: loc.wz / 25,
        lat,
        lon,
        wx: loc.wx,
        wz: loc.wz,
        elevM: useElev,
        eleDisp: (eleM != null && Number.isFinite(eleM) && eleM > 0) ? Math.round(eleM) : null
      });
    };

    const curLay = Number.isFinite(layIdx) ? layIdx : patch.layerIdx;
    const wantPois = (curLay === 4 && cam.zoom >= 13.0 && typeof HikeMath !== 'undefined' && typeof HikeMath.classifyAlpTopoPoi === 'function');
    const seenPois = new Set();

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
              const rank = Number(f.props && f.props.rank);
              const g = toGeo(lx, ly, lz, ext, f.rings[0][0], f.rings[0][1]);
              addPeak(nm, g.lat, g.lon, Number.isFinite(ele) ? ele : null, Number.isFinite(rank) ? rank : 3);
            }
          }

          // Cities, towns, villages (strictly tiered by scale matching 2D Alpska Topo)
          if (layers.place && layers.place.features) {
            const ext = layers.place.extent || 4096;
            const curScaleM = (typeof HikeMath !== 'undefined' && HikeMath.calcScaleBar)
              ? HikeMath.calcScaleBar(patch.lat, cam.zoom, 90).meters
              : 1000;
            for (const f of layers.place.features) {
              if (!f.rings || !f.rings[0] || f.rings[0].length < 2) continue;
              const cls = f.props && f.props.class;
              if (cls !== 'city' && cls !== 'town' && cls !== 'village' && cls !== 'hamlet') continue;
              if (cls === 'town' && curScaleM > 10000) continue;
              if (cls === 'village' && curScaleM > 5000) continue;
              if (cls === 'hamlet' && curScaleM > 1000) continue;
              const nm = pickName(f.props);
              if (!nm) continue;
              const g = toGeo(lx, ly, lz, ext, f.rings[0][0], f.rings[0][1]);
              const prio = cls === 'city' ? 5000 : cls === 'town' ? 4200 : cls === 'village' ? 3200 : 1400;
              addItem('place', nm, g.lat, g.lon, null, prio, cls);
            }
          }

          // Lakes (aggregate samples by name -> single fixed geographic center!)
          if (layers.water_name && layers.water_name.features) {
            const ext = layers.water_name.extent || 4096;
            for (const f of layers.water_name.features) {
              if (!f.rings || !f.rings[0] || f.rings[0].length < 2) continue;
              const nm = pickName(f.props);
              if (!nm) continue;
              const g = toGeo(lx, ly, lz, ext, f.rings[0][0], f.rings[0][1]);
              if (g.lat < latS || g.lat > latN || g.lon < lonW || g.lon > lonE) continue;
              const lKey = nm.toLowerCase();
              let entry = lakeSamples.get(lKey);
              if (!entry) { entry = { name: nm, pts: [] }; lakeSamples.set(lKey, entry); }
              entry.pts.push({ lat: g.lat, lon: g.lon, isPoint: f.type === 1 });
            }
          }

          // Alpska Topo POIs (prioritize mountain/hiking POIs in 3D so urban clutter never crowds peaks)
          if (wantPois && layers.poi && layers.poi.features) {
            const ext = layers.poi.extent || 4096;
            const hikePoiSet = new Set([
              'planinarski_dom', 'planinarska_koliba', 'izvor', 'vidikovac',
              'putokaz', 'vodopad', 'kamp', 'zicara', 'pecina', 'parking'
            ]);
            for (const f of layers.poi.features) {
              if (!f.rings || !f.rings[0] || f.rings[0].length < 2) continue;
              const cat = HikeMath.classifyAlpTopoPoi(f.props);
              if (!cat) continue;
              if (!hikePoiSet.has(cat.key) && cam.zoom < 15.2) continue;
              const nm = pickName(f.props);
              if (!nm && !cat.showWhenUnnamed) continue;
              const g = toGeo(lx, ly, lz, ext, f.rings[0][0], f.rings[0][1]);
              if (g.lat < latS || g.lat > latN || g.lon < lonW || g.lon > lonE) continue;
              const loc = geoToLocal(g.lat, g.lon);
              if (Math.abs(loc.wx) > patch.innerHalfM * 0.95 || Math.abs(loc.wz) > patch.innerHalfM * 0.95) continue;
              const pKey = cat.key + ':' + Math.round(loc.wx / 60) + ':' + Math.round(loc.wz / 60);
              if (seenPois.has(pKey)) continue;
              seenPois.add(pKey);
              const boost = (cat.key === 'planinarski_dom' || cat.key === 'izvor' || cat.key === 'vidikovac' || cat.key === 'vodopad') ? 0 : 2;
              rawPois.push({
                poiKind: cat.key,
                name: nm || cat.fallbackLabel || '',
                color: cat.color || '#1f2933',
                prio: (Number.isFinite(cat.prio) ? cat.prio : 5) + boost,
                wx: loc.wx,
                wz: loc.wz,
                elevM: samplePatchElevM(loc.wx, loc.wz)
              });
            }
          }
        }
      }
    }

    // Add single centered label per lake
    for (const entry of lakeSamples.values()) {
      const anchor = (typeof HikeMath !== 'undefined' && HikeMath.computeFixedLakeAnchor)
        ? HikeMath.computeFixedLakeAnchor(entry.pts, null)
        : entry.pts[0];
      if (anchor) addItem('water', entry.name, anchor.lat, anchor.lon, null, 2900, 'water');
    }

    // 2) Curated regional peaks fallback (works 100% offline even before vector tiles load!)
    if (typeof HikeMath !== 'undefined' && Array.isArray(HikeMath.BALKAN_PEAKS)) {
      for (const p of HikeMath.BALKAN_PEAKS) {
        if (p.lat >= latS && p.lat <= latN && p.lng >= lonW && p.lng <= lonE) {
          addPeak(p.name, p.lat, p.lng, p.ele, 1);
        }
      }
    }

    // Apply exact scale-based highest-peak prominence filter matching 2D Alpska Topo
    const camScaleM = (typeof HikeMath !== 'undefined' && HikeMath.calcScaleBar)
      ? HikeMath.calcScaleBar(patch.lat, cam.zoom, 90).meters
      : 1000;
    const keptPeaks = (typeof HikeMath !== 'undefined' && HikeMath.filterAlpTopoPeaksByScale)
      ? HikeMath.filterAlpTopoPeaksByScale(rawPeaks, camScaleM)
      : rawPeaks;
    for (const pk of keptPeaks) {
      out.push({
        kind: 'peak',
        name: pk.nm,
        lat: pk.lat,
        lon: pk.lon,
        wx: pk.wx,
        wz: pk.wz,
        elevM: pk.elevM,
        eleDisp: pk.eleDisp,
        priority: 2000 + (pk.eleNum || 600),
        fontTier: 'peak'
      });
    }

    out.sort((a, b) => (b.priority - a.priority) || a.name.localeCompare(b.name));
    rawPois.sort((a, b) => (a.prio - b.prio) || a.name.localeCompare(b.name));
    patch.labels = out;
    patch.pois = rawPois;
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
      gl.uniform1f(tu.uInnerScale, patch.innerScale || 2.5);
      gl.uniform1f(tu.uInnerReady, patch.innerReady ? 1.0 : 0.0);
      gl.uniform1f(tu.uReliefStrength, patch.layerStyle ? patch.layerStyle.reliefStrength : 0.32);
      gl.uniform3fv(tu.uSunDir, sunDir);
      gl.uniform3fv(tu.uFogColor, fogColor);
      gl.uniform1f(tu.uFogStart, mats.camDist * 1.25);
      gl.uniform1f(tu.uFogEnd, Math.max(patch.halfSpanM * 1.48, mats.camDist * 3.15));
      gl.uniform1f(tu.uNight, isNight ? 1.0 : 0.0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, outerTex);
      gl.uniform1i(tu.uOuterTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, innerTex);
      gl.uniform1i(tu.uInnerTex, 1);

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

    // 3) Crisp native-DPR 3D overlay (routes, tracks, GPS beacon, 3D summit/place labels & Alpska Topo POIs)
    const hudStats = renderHudOverlay(mats, w, h, hudDpr, isNight);

    // Update top HUD heading & altitude readout cleanly
    const hdgEl = document.getElementById('gHdgTop');
    if (hdgEl) hdgEl.textContent = Math.round(cam.bearingDeg) + '°';
    const altEl = document.getElementById('gAlt');
    if (altEl && patch.demReady) altEl.textContent = '▲ ' + Math.round(samplePatchElevM(loc.wx, loc.wz)) + ' m';

    // Expose inspection state for automated tests (never visible in UI)
    window.__terrain3dState = {
      active: true,
      readyVisible: !!(wrapEl && wrapEl.classList.contains('t3d-ready')),
      pitchDeg: +cam.pitchDeg.toFixed(1),
      bearingDeg: +cam.bearingDeg.toFixed(1),
      lat: +cam.lat.toFixed(5),
      lon: +cam.lon.toFixed(5),
      zoom: +cam.zoom.toFixed(2),
      patchLat: +patch.lat.toFixed(5),
      patchLon: +patch.lon.toFixed(5),
      swapCount,
      baseTileCacheHits,
      layerIdx: patch.layerIdx,
      layerId: patch.layerStyle ? patch.layerStyle.id : 'alptopo',
      demReady: patch.demReady,
      innerReady: patch.innerReady,
      innerTileZ: patch.innerTileZ,
      outerTileZ: patch.outerTileZ,
      innerTilesDrawn: patch.innerTilesDrawn,
      outerTilesDrawn: patch.outerTilesDrawn,
      outerTexSize: outerCanvas ? outerCanvas.width : 0,
      innerTexSize: innerCanvas ? innerCanvas.width : 0,
      contoursDrawn: patch.contoursDrawn,
      texTilesDrawn: patch.texTilesDrawn,
      labelCount: hudStats.labels,
      poiCount: hudStats.pois,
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

    // 3D Projected Labels (Cities, Villages, Peaks, Lakes) with calm light typography & collision avoidance
    const fontFamily = typeof G_AT_FONT !== 'undefined'
      ? G_AT_FONT
      : '"Inter", "Segoe UI", "Roboto", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
    const boxes = [];
    const collides = (x0, y0, x1, y1) => {
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return true;
      }
      return false;
    };

    let drawn = 0;
    let poisDrawn = 0;
    const maxLabels = w < 520 ? 14 : 20;
    const maxDepth = Math.max(patch.halfSpanM * 1.4, mats.camDist * 2.8);
    const camScaleM = (typeof HikeMath !== 'undefined' && HikeMath.calcScaleBar)
      ? HikeMath.calcScaleBar(cam.lat, cam.zoom, 90).meters
      : 500;
    const zStyle = (typeof HikeMath !== 'undefined' && HikeMath.getAlpTopoZoomStyle)
      ? HikeMath.getAlpTopoZoomStyle(cam.zoom, camScaleM)
      : null;
    const darkBg = isNight || patch.layerIdx === 3;

    const snapHud = (v) => Math.round(v * dpr) / dpr;

    for (let i = 0; i < patch.labels.length && drawn < maxLabels; i++) {
      const it = patch.labels[i];
      const isPeak = it.kind === 'peak';
      const isWater = it.kind === 'water';
      // Live scale gating while zooming in 3D so peaks (>2km) and villages (>5km) vanish smoothly
      if (isPeak && camScaleM > 2000) continue;
      if (it.fontTier === 'village' && camScaleM > 5000) continue;
      if (it.fontTier === 'hamlet' && camScaleM > 1000) continue;
      if (it.fontTier === 'town' && camScaleM > 10000) continue;

      const wy = it.elevM * exag;
      const sp = HikeMath.projectWorldTo3dScreen(it.wx, wy, it.wz, vp, w, h);
      if (!sp.visible || sp.depth > maxDepth) continue;
      if (sp.x < 34 || sp.x > w - 34 || sp.y < 48 || sp.y > h - 68) continue;

      const depthT = Math.max(0, Math.min(1, (sp.depth - mats.camDist * 0.55) / (maxDepth * 0.72)));
      const alpha = Math.max(0.58, 1 - depthT * 0.38);

      let rawSize = 12.0;
      if (it.fontTier === 'city') rawSize = (zStyle && zStyle.cityPx) ? Math.min(20, zStyle.cityPx * 0.94) : 17.5;
      else if (it.fontTier === 'town') rawSize = (zStyle && zStyle.townPx) ? Math.min(17.5, zStyle.townPx * 0.94) : 15;
      else if (it.fontTier === 'village') rawSize = (zStyle && zStyle.villagePx) ? Math.min(14.8, zStyle.villagePx * 0.94) : 13;
      else if (it.fontTier === 'hamlet') rawSize = (zStyle && zStyle.hamletPx) ? Math.min(12.8, zStyle.hamletPx * 0.94) : 11.5;
      else if (isWater) rawSize = (zStyle && zStyle.lakePx) ? Math.min(14, zStyle.lakePx * 0.95) : 12.5;
      else if (isPeak) rawSize = (zStyle && zStyle.peakTier1Px) ? Math.min(13, zStyle.peakTier1Px * 0.96) : 11.5;
      const fSize = Number.isFinite(rawSize) ? Math.max(10.0, Math.min(20, rawSize)) : 12.0;

      const weight = it.fontTier === 'city' ? '400' : '300';
      const italic = isWater ? 'italic ' : '';
      let text = it.name;
      if (isPeak && it.eleDisp) {
        const eleStr = String(it.eleDisp);
        text = it.name.endsWith(eleStr) ? (it.name + ' m') : (it.name + ' ' + eleStr + ' m');
      }

      const fontStr = italic + weight + ' ' + fSize.toFixed(1) + 'px ' + fontFamily;
      const tw = measureHudText(fontStr, text);
      const pinH = isPeak ? 18 : (isWater ? 4 : 9);
      const sx = snapHud(sp.x);
      const sy = snapHud(sp.y);
      const lx = sx;
      const ly = snapHud(sy - pinH);

      const bx0 = lx - tw * 0.5 - 12;
      const bx1 = lx + tw * 0.5 + 12;
      const by0 = ly - fSize - 8;
      const by1 = sy + 6;
      if (!Number.isFinite(bx0) || !Number.isFinite(by0)) continue;
      if (bx0 < 8 || bx1 > w - 8 || by0 < 38 || by1 > h - 66) continue;
      if (collides(bx0, by0, bx1, by1)) continue;
      boxes.push([bx0, by0, bx1, by1]);

      hudCtx.save();
      hudCtx.globalAlpha = alpha;
      hudCtx.font = fontStr;
      hudCtx.textAlign = 'center';
      hudCtx.textBaseline = 'bottom';

      if (isPeak) {
        hudCtx.beginPath();
        hudCtx.moveTo(sx, sy - 2);
        hudCtx.lineTo(sx, ly + 3);
        hudCtx.strokeStyle = darkBg ? 'rgba(241, 245, 249, 0.72)' : 'rgba(30, 41, 59, 0.45)';
        hudCtx.lineWidth = 1.1;
        hudCtx.stroke();

        hudCtx.beginPath();
        hudCtx.moveTo(sx, sy - 6.0);
        hudCtx.lineTo(sx - 3.8, sy + 0.8);
        hudCtx.lineTo(sx + 3.8, sy + 0.8);
        hudCtx.closePath();
        hudCtx.fillStyle = darkBg ? '#ffffff' : '#263829';
        hudCtx.fill();
      } else if (!isWater) {
        const dotR = it.fontTier === 'city' ? 3.8 : (it.fontTier === 'town' ? 3.2 : 2.6);
        hudCtx.beginPath();
        hudCtx.arc(sx, sy, dotR, 0, Math.PI * 2);
        hudCtx.fillStyle = darkBg ? '#ffffff' : '#272e34';
        hudCtx.fill();
        hudCtx.strokeStyle = darkBg ? '#0f172a' : 'rgba(255,255,255,0.92)';
        hudCtx.lineWidth = 1.2;
        hudCtx.stroke();
      }

      hudCtx.lineJoin = 'round';
      hudCtx.strokeStyle = darkBg ? 'rgba(10, 14, 22, 0.85)' : 'rgba(248, 245, 236, 0.90)';
      hudCtx.lineWidth = 2.6;
      hudCtx.strokeText(text, lx, ly);
      hudCtx.fillStyle = isWater
        ? (darkBg ? '#93c5fd' : '#11487a')
        : isPeak
          ? (darkBg ? '#f8fafc' : '#17401d')
          : (darkBg ? '#ffffff' : '#1b2026');
      hudCtx.fillText(text, lx, ly);
      hudCtx.restore();
      drawn++;
    }

    // Alpska Topo 3D POI symbols + light labels in foreground (strictly <= 1 km scale)
    if (patch.layerIdx === 4 && camScaleM <= 1000 && patch.pois && patch.pois.length > 0 && typeof gAtDrawPoiIcon === 'function') {
      const baseIcon = (zStyle && Number.isFinite(zStyle.poiMedIcon)) ? zStyle.poiMedIcon * 0.82 : (camScaleM <= 500 ? 18 : 15);
      const poiFontPx = (zStyle && Number.isFinite(zStyle.poiMajorPx)) ? Math.min(11.4, zStyle.poiMajorPx) : 10.4;
      const poiFontStr = '300 ' + poiFontPx.toFixed(1) + 'px ' + fontFamily;
      const maxPois = w < 520 ? 8 : 12;
      const maxPoiDepth = Math.min(maxDepth, mats.camDist * 1.55);

      for (let i = 0; i < patch.pois.length && poisDrawn < maxPois; i++) {
        const p = patch.pois[i];
        const wy = (p.elevM + 4) * exag;
        const sp = HikeMath.projectWorldTo3dScreen(p.wx, wy, p.wz, vp, w, h);
        if (!sp.visible || sp.depth > maxPoiDepth) continue;
        if (sp.x < 28 || sp.x > w - 28 || sp.y < 52 || sp.y > h - 74) continue;

        const dRatio = Math.max(0, Math.min(1, sp.depth / maxPoiDepth));
        const iconSz = Math.round(Math.max(13, Math.min(22, baseIcon * (1.04 - dRatio * 0.28))));
        if (!Number.isFinite(iconSz) || iconSz < 10) continue;

        const sx = snapHud(sp.x), sy = snapHud(sp.y);
        const halfI = iconSz * 0.55 + 5;
        let bx0 = sx - halfI, bx1 = sx + halfI, by0 = sy - halfI, by1 = sy + halfI;
        const hasTxt = !!(p.name && p.name.length > 0);
        if (hasTxt) {
          const tw = measureHudText(poiFontStr, p.name);
          bx0 = Math.min(bx0, sx - tw * 0.5 - 5);
          bx1 = Math.max(bx1, sx + tw * 0.5 + 5);
          by1 = Math.max(by1, sy + halfI + poiFontPx + 4);
        }
        if (bx0 < 8 || bx1 > w - 8 || by0 < 40 || by1 > h - 66) continue;
        if (collides(bx0, by0, bx1, by1)) continue;
        boxes.push([bx0, by0, bx1, by1]);

        hudCtx.save();
        gAtDrawPoiIcon(hudCtx, p.poiKind, sx, sy, iconSz);
        if (hasTxt) {
          hudCtx.font = poiFontStr;
          hudCtx.textAlign = 'center';
          hudCtx.textBaseline = 'top';
          hudCtx.shadowColor = darkBg ? 'rgba(0, 0, 0, 0.9)' : 'rgba(255, 255, 255, 0.94)';
          hudCtx.shadowBlur = 3.5;
          hudCtx.fillStyle = darkBg ? '#f8fafc' : '#1f2933';
          hudCtx.fillText(p.name, sx, snapHud(sy + iconSz * 0.54 + 1));
        }
        hudCtx.restore();
        poisDrawn++;
      }
    }

    return { labels: drawn, pois: poisDrawn };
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

  function schedulePatchCheck(immediate = false) {
    clearTimeout(rebuildTimer);
    const dragging = !!(t3dMouseDrag || t3dTouchDrag);
    if (dragging && !immediate) {
      // Calm mid-drag throttle: only trigger off-screen rebuild if drifted far past center
      rebuildTimer = setTimeout(() => {
        if (!active || !patch.hasTexture) return;
        const loc = geoToLocal(cam.lat, cam.lon);
        const drift = Math.hypot(loc.wx, loc.wz);
        const zoomDiff = Math.abs(cam.zoom - patch.zoom);
        if (drift > Math.min(patch.innerHalfM * 0.48, patch.halfSpanM * 0.34) || zoomDiff > 0.95) {
          buildPatch(false);
        }
      }, 480);
      return;
    }
    rebuildTimer = setTimeout(() => {
      if (active) buildPatch(false);
    }, immediate ? 110 : 180);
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

    // Suspend Leaflet pan/pinch handlers while 3D is active so 2D map never fights underneath
    if (typeof map !== 'undefined' && map) {
      if (typeof map._stop === 'function') map._stop();
      savedLeafletDrag = !!(map.dragging && typeof map.dragging.enabled === 'function' && map.dragging.enabled());
      savedLeafletTouchZoom = !!(map.touchZoom && typeof map.touchZoom.enabled === 'function' && map.touchZoom.enabled());
      if (savedLeafletDrag && typeof map.dragging.disable === 'function') map.dragging.disable();
      if (savedLeafletTouchZoom && typeof map.touchZoom.disable === 'function') map.touchZoom.disable();
    }

    // Disable GPS follow lock so free 3D exploration doesn't fight GPS recenter
    if (typeof locLock !== 'undefined') locLock = false;

    const curLayIdx = typeof gLayIdx !== 'undefined' ? gLayIdx : 4;
    let warmHit = false;
    if (patch.hasTexture && patch.elevGrid && patch.layerIdx === curLayIdx) {
      const loc = geoToLocal(cam.lat, cam.lon);
      const drift = Math.hypot(loc.wx, loc.wz);
      const zoomDiff = Math.abs(cam.zoom - patch.zoom);
      if (drift < Math.min(patch.innerHalfM * 0.28, patch.halfSpanM * 0.18) && zoomDiff < 0.45) {
        warmHit = true;
      }
    }

    active = true;
    wrapEl.classList.remove('t3d-ready');
    wrapEl.style.display = 'block';
    document.body.dataset.terrain3d = 'on';
    document.body.classList.add('terrain3d-on');

    // Sync Back button so mobile/desktop users can also exit cleanly with Back/Esc
    if (typeof gUpdateCross === 'function') gUpdateCross();

    clearInterval(guardTimer);
    guardTimer = setInterval(() => {
      if (active && !isFreeMode()) exit3d(true);
    }, 300);

    clearTimeout(revealTimer);
    if (warmHit) {
      // Instant zero-flash re-entry using warm GPU mesh & textures (non-blocking coalesced rAF)
      requestRender();
      requestAnimationFrame(() => reveal3dViewport());
    } else {
      // Offline/slow-network safety reveal after 900ms if tiles aren't cached yet
      revealTimer = setTimeout(() => {
        if (!active) return;
        if (!patch.elevGrid) {
          const N = isSoftwareGl ? 97 : 129;
          patch.lat = cam.lat;
          patch.lon = cam.lon;
          patch.zoom = cam.zoom;
          patch.layerIdx = curLayIdx;
          patch.gridN = N;
          patch.elevGrid = new Float32Array(N * N);
          patch.elevGrid.fill(patch.centerElevM || 500);
          patch.minElevM = 400;
          patch.maxElevM = 600;
          uploadTerrainMesh();
        }
        reveal3dViewport();
        renderNow();
      }, 900);
      buildPatch(true);
    }
    return true;
  }

  function exit3d(syncToMap = true) {
    if (!active) return;
    active = false;
    clearInterval(guardTimer);
    clearTimeout(rebuildTimer);
    clearTimeout(revealTimer);
    revealTimer = 0;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    pendingRender = false;
    dirtyRender = false;
    afterDrawLock = false;
    inFlightJob = null;
    t3dMouseDrag = null;
    t3dTouchDrag = null;
    mapMouseTilt = null;
    mapTouchTrack = null;

    if (wrapEl) {
      wrapEl.classList.remove('t3d-ready');
      wrapEl.style.display = 'none';
    }
    document.body.dataset.terrain3d = 'off';
    document.body.classList.remove('terrain3d-on');

    if (typeof map !== 'undefined' && map) {
      if (savedLeafletDrag && map.dragging && typeof map.dragging.enable === 'function') map.dragging.enable();
      if (savedLeafletTouchZoom && map.touchZoom && typeof map.touchZoom.enable === 'function') map.touchZoom.enable();
      if (syncToMap) {
        map.setView([cam.lat, cam.lon], cam.zoom, { animate: false });
        if (typeof updScale === 'function') updScale();
      }
    }
    if (typeof gUpdateCross === 'function') gUpdateCross();
    if (typeof gTickHud === 'function') gTickHud();

    window.__terrain3dState = {
      active: false,
      readyVisible: false,
      pitchDeg: 0,
      bearingDeg: 0,
      lat: +cam.lat.toFixed(5),
      lon: +cam.lon.toFixed(5),
      zoom: +cam.zoom.toFixed(2),
      patchLat: +patch.lat.toFixed(5),
      patchLon: +patch.lon.toFixed(5),
      swapCount,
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
    schedulePatchCheck(false);
  }

  /* ---------- Interactive Controls Inside 3D Viewport ---------- */
  function bind3dInteractions(el) {
    el.addEventListener('contextmenu', (e) => { if (active) e.preventDefault(); });
    el.addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });

    // Mouse controls inside 3D: Left = Pan, Right / Middle / Ctrl+Left = Pitch Tilt + Bearing Orbit
    el.addEventListener('mousedown', (e) => {
      if (!active) return;
      if (e.button === 1 || e.button === 2 || (e.button === 0 && e.ctrlKey)) {
        e.preventDefault();
        t3dMouseDrag = { kind: 'orbit', x: e.clientX, y: e.clientY, button: e.button };
      } else if (e.button === 0) {
        t3dMouseDrag = { kind: 'pan', x: e.clientX, y: e.clientY, button: 0 };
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
        const wasRight = t3dMouseDrag.button === 2;
        t3dMouseDrag = null;
        if (wasRight) suppressCtxUntil = performance.now() + 350;
        if (wasOrbit) applyCameraStep({ released: true });
        if (active) schedulePatchCheck(true);
      }
    });

    el.addEventListener('wheel', (e) => {
      if (!active) return;
      e.preventDefault();
      const dz = e.deltaY < 0 ? 0.38 : -0.38;
      applyCameraStep({ dZoom: dz });
    }, { passive: false });

    // Touch controls inside 3D:
    // touchstart on #t3dWrap, while touchmove/touchend/touchcancel live on window (capture)
    // so a 2-finger drag that began on #map continues tilting seamlessly without lifting fingers!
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

    window.addEventListener('touchmove', (e) => {
      if (!active || !t3dTouchDrag) return;
      e.preventDefault();
      e.stopPropagation();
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
        const parallelVert = (dyA * dyB) > 0 && Math.abs(dZoom) < 0.14;
        const dPitch = parallelVert ? (-dMidY * 0.36) : 0;

        t3dTouchDrag.ax = a.clientX; t3dTouchDrag.ay = a.clientY;
        t3dTouchDrag.bx = b.clientX; t3dTouchDrag.by = b.clientY;
        t3dTouchDrag.dist = dist;
        t3dTouchDrag.ang = ang;
        t3dTouchDrag.midY = midY;

        applyCameraStep({ dZoom, dBearingDeg: -dAng * 0.85, dPitchDeg: dPitch });
      }
    }, { capture: true, passive: false });

    const finish3dTouch = (e) => {
      if (!active || !t3dTouchDrag) return;
      if (e.touches.length === 0) {
        const wasTwo = t3dTouchDrag.mode === 'two';
        t3dTouchDrag = null;
        if (wasTwo) applyCameraStep({ released: true });
        if (active) schedulePatchCheck(true);
      } else if (e.touches.length === 1) {
        t3dTouchDrag = { mode: 'pan', x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
    };
    window.addEventListener('touchend', finish3dTouch, { capture: true, passive: true });
    window.addEventListener('touchcancel', finish3dTouch, { capture: true, passive: true });
  }

  /* ---------- Free-Mode Entry Gestures on 2D Leaflet #map ---------- */
  function bindMapEntryGestures() {
    const mapEl = document.getElementById('map');
    if (!mapEl) return;

    // 1) PC: Right-click drag, Middle-mouse drag, or Ctrl+Left drag enters real 3D terrain (free mode only)
    mapEl.addEventListener('auxclick', (e) => {
      if (e.button === 1 && isFreeMode()) e.preventDefault();
    }, true);

    mapEl.addEventListener('contextmenu', (e) => {
      if (active || isFreeMode() || performance.now() < suppressCtxUntil) {
        e.preventDefault();
      }
    }, true);

    window.addEventListener('contextmenu', (e) => {
      if (active || performance.now() < suppressCtxUntil) {
        e.preventDefault();
      }
    }, true);

    mapEl.addEventListener('mousedown', (e) => {
      if (active) return;
      const isTiltBtn = (e.button === 1) || (e.button === 2) || (e.button === 0 && e.ctrlKey);
      if (!isTiltBtn || !isFreeMode()) return;
      e.preventDefault();
      e.stopPropagation();
      mapMouseTilt = {
        button: e.button,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        accPitch: 0,
        accBearing: 0,
        moved: false
      };
    }, true);

    window.addEventListener('mousemove', (e) => {
      if (!mapMouseTilt) return;
      const dx = e.clientX - mapMouseTilt.lastX;
      const dy = e.clientY - mapMouseTilt.lastY;
      mapMouseTilt.lastX = e.clientX;
      mapMouseTilt.lastY = e.clientY;

      if (!active) {
        const distFromStart = Math.hypot(e.clientX - mapMouseTilt.startX, e.clientY - mapMouseTilt.startY);
        if (distFromStart >= 6) mapMouseTilt.moved = true;
        mapMouseTilt.accPitch = Math.max(0, Math.min(68, mapMouseTilt.accPitch - dy * 0.42));
        mapMouseTilt.accBearing += dx * 0.34;
        if (mapMouseTilt.accPitch >= 5 || distFromStart >= 11) {
          if (mapMouseTilt.button === 2) suppressCtxUntil = performance.now() + 500;
          const p0 = Math.max(14, mapMouseTilt.accPitch);
          const btn = mapMouseTilt.button;
          if (enter3d(p0)) {
            cam.bearingDeg = HikeMath.normAngle360(cam.bearingDeg + mapMouseTilt.accBearing);
            t3dMouseDrag = { kind: 'orbit', x: e.clientX, y: e.clientY, button: btn };
            mapMouseTilt = null;
            requestRender();
          } else {
            mapMouseTilt = null;
          }
        }
      }
    }, true);

    window.addEventListener('mouseup', (e) => {
      if (mapMouseTilt && e.button === mapMouseTilt.button) {
        if (mapMouseTilt.button === 2 && mapMouseTilt.moved) {
          suppressCtxUntil = performance.now() + 350;
        }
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
      if (res.kind === 'tilt' && res.avgDy <= -10) {
        // Two fingers dragged upward in parallel -> enter real 3D terrain and hand off seamlessly!
        e.preventDefault();
        e.stopPropagation();
        const initPitch = Math.max(12, Math.min(62, -res.avgDy * 0.45));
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
