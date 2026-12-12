// ViaPeak — 3D terrain WebGL camera matrices, ENU world-to-screen projection & camera stepping

import { normAngle360, t3dClamp } from './geo.js';

/**
 * Builds gimbal-free column-major WebGL view, projection, and viewProj 4x4 matrices
 * in local ENU meters (+X East, +Y Up, +Z South) with exact 2D Leaflet ground scale
 * continuity at pitch = 0 deg.
 */
export function calcTerrain3dCameraMatrices(cam, viewport) {
  const lat = Number.isFinite(cam && cam.lat) ? cam.lat : 43.85;
  const zoom = t3dClamp(Number.isFinite(cam && cam.zoom) ? cam.zoom : 13, 8.5, 18);
  const pitchDeg = t3dClamp(Number.isFinite(cam && cam.pitchDeg) ? cam.pitchDeg : 45, 0, 72);
  const bearingDeg = normAngle360(Number.isFinite(cam && cam.bearingDeg) ? cam.bearingDeg : 0);
  const tx = Number.isFinite(cam && cam.targetX) ? cam.targetX : 0;
  const ty = Number.isFinite(cam && cam.targetY) ? cam.targetY : 0;
  const tz = Number.isFinite(cam && cam.targetZ) ? cam.targetZ : 0;

  const width = Math.max(1, Number(viewport && viewport.width) || 390);
  const height = Math.max(1, Number(viewport && viewport.height) || 844);
  const fovDeg = t3dClamp(Number(viewport && viewport.fovDeg) || 46, 28, 70);
  const fovRad = (fovDeg * Math.PI) / 180;
  const aspect = width / height;

  const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));
  const mpp = (156543.03392 * cosLat) / Math.pow(2, zoom);
  const camDist = (height * 0.5 * mpp) / Math.tan(fovRad * 0.5);

  const pRad = (pitchDeg * Math.PI) / 180;
  const bRad = (bearingDeg * Math.PI) / 180;
  const sinP = Math.sin(pRad), cosP = Math.cos(pRad);
  const sinB = Math.sin(bRad), cosB = Math.cos(bRad);

  // Camera eye sits behind target along -bearing and elevated by cos(pitch)
  const eyeX = tx - sinB * camDist * sinP;
  const eyeY = ty + camDist * cosP;
  const eyeZ = tz + cosB * camDist * sinP;

  // Analytical orthonormal camera basis (zero gimbal lock even at pitch = 0)
  // Camera looks along forward = (sinB*sinP, -cosP, -cosB*sinP)
  // zAxis points from target -> eye = -forward
  const zx = -sinB * sinP, zy = cosP, zz = cosB * sinP;
  // Screen-up in world space = (sinB*cosP, sinP, -cosB*cosP)
  const ux = sinB * cosP, uy = sinP, uz = -cosB * cosP;
  // Screen-right = cross(up, zAxis) = (cosB, 0, sinB)
  const rx = cosB, ry = 0, rz = sinB;

  // Column-major view matrix
  const view = new Float32Array([
    rx, ux, zx, 0,
    ry, uy, zy, 0,
    rz, uz, zz, 0,
    -(rx * eyeX + ry * eyeY + rz * eyeZ),
    -(ux * eyeX + uy * eyeY + uz * eyeZ),
    -(zx * eyeX + zy * eyeY + zz * eyeZ),
    1
  ]);

  const near = Math.max(12, camDist * 0.015);
  const far = Math.max(32000, camDist * 30);
  const f = 1 / Math.tan(fovRad * 0.5);
  const nf = 1 / (near - far);

  const proj = new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0
  ]);

  // Column-major matrix multiply: viewProj = proj * view
  const viewProj = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const c = col * 4;
    const v0 = view[c], v1 = view[c + 1], v2 = view[c + 2], v3 = view[c + 3];
    viewProj[c]     = proj[0] * v0 + proj[4] * v1 + proj[8]  * v2 + proj[12] * v3;
    viewProj[c + 1] = proj[1] * v0 + proj[5] * v1 + proj[9]  * v2 + proj[13] * v3;
    viewProj[c + 2] = proj[2] * v0 + proj[6] * v1 + proj[10] * v2 + proj[14] * v3;
    viewProj[c + 3] = proj[3] * v0 + proj[7] * v1 + proj[11] * v2 + proj[15] * v3;
  }

  return {
    view, proj, viewProj,
    eye: { x: eyeX, y: eyeY, z: eyeZ },
    target: { x: tx, y: ty, z: tz },
    right: { x: rx, y: ry, z: rz },
    up: { x: ux, y: uy, z: uz },
    forward: { x: -zx, y: -zy, z: -zz },
    camDist, mpp, near, far, pitchDeg, bearingDeg, zoom
  };
}

/**
 * Projects a local ENU 3D world point (wx East, wy Up, wz South) through viewProj
 * into CSS screen coordinates.
 */
export function projectWorldTo3dScreen(wx, wy, wz, viewProj, width, height) {
  if (!viewProj || viewProj.length < 16) return { x: 0, y: 0, ndcZ: 2, depth: -1, visible: false };
  const cx = viewProj[0] * wx + viewProj[4] * wy + viewProj[8]  * wz + viewProj[12];
  const cy = viewProj[1] * wx + viewProj[5] * wy + viewProj[9]  * wz + viewProj[13];
  const cz = viewProj[2] * wx + viewProj[6] * wy + viewProj[10] * wz + viewProj[14];
  const cw = viewProj[3] * wx + viewProj[7] * wy + viewProj[11] * wz + viewProj[15];
  if (cw <= 1e-4) return { x: 0, y: 0, ndcZ: 2, depth: cw, visible: false };
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  const ndcZ = cz / cw;
  const x = (ndcX * 0.5 + 0.5) * width;
  const y = (0.5 - ndcY * 0.5) * height;
  const visible = ndcZ >= -1 && ndcZ <= 1 && ndcX >= -1.15 && ndcX <= 1.15 && ndcY >= -1.15 && ndcY <= 1.15;
  return { x, y, ndcZ, depth: cw, visible };
}

/**
 * Applies pitch, bearing, zoom, and bearing-aware ground pan deltas to a 3D camera
 * state and signals clean exit back to 2D Leaflet when tilted flat (< 4.5 deg) on release.
 */
export function stepTerrain3dCamera(cam, delta) {
  const lat0 = t3dClamp(Number.isFinite(cam && cam.lat) ? cam.lat : 43.85, -82, 82);
  const lon0 = Number.isFinite(cam && cam.lon) ? cam.lon : 18.41;
  const zoom0 = t3dClamp(Number.isFinite(cam && cam.zoom) ? cam.zoom : 13, 9.2, 17.2);
  const pitch0 = t3dClamp(Number.isFinite(cam && cam.pitchDeg) ? cam.pitchDeg : 0, 0, 68);
  const bearing0 = normAngle360(Number.isFinite(cam && cam.bearingDeg) ? cam.bearingDeg : 0);

  const dPitch = Number(delta && delta.dPitchDeg) || 0;
  const dBearing = Number(delta && delta.dBearingDeg) || 0;
  const dZoom = Number(delta && delta.dZoom) || 0;
  const panPxX = Number(delta && delta.panPxX) || 0;
  const panPxY = Number(delta && delta.panPxY) || 0;
  const released = !!(delta && delta.released);

  let pitchDeg = t3dClamp(pitch0 + dPitch, 0, 68);
  const bearingDeg = normAngle360(bearing0 + dBearing);
  const zoom = t3dClamp(zoom0 + dZoom, 9.2, 17.2);

  let lat = lat0;
  let lon = lon0;
  if (panPxX !== 0 || panPxY !== 0) {
    const cosLat = Math.max(0.15, Math.cos((lat0 * Math.PI) / 180));
    const mpp = (156543.03392 * cosLat) / Math.pow(2, zoom);
    // Scale vertical drag gently with pitch foreshortening so terrain feels glued to finger/mouse
    const pitchScale = 1 / Math.max(0.38, Math.cos((pitchDeg * Math.PI) / 180));
    const dRightM = -panPxX * mpp * 1.08;
    const dFwdM = panPxY * mpp * Math.min(2.2, pitchScale * 0.92);
    const bRad = (bearingDeg * Math.PI) / 180;
    const dEastM = dRightM * Math.cos(bRad) + dFwdM * Math.sin(bRad);
    const dNorthM = -dRightM * Math.sin(bRad) + dFwdM * Math.cos(bRad);
    lat = t3dClamp(lat0 + dNorthM / 111320, -82, 82);
    lon = lon0 + dEastM / (111320 * cosLat);
    if (lon > 180) lon -= 360;
    if (lon < -180) lon += 360;
  }

  const shouldExitTo2d = released && pitchDeg < 4.5;
  if (shouldExitTo2d) pitchDeg = 0;

  return { lat, lon, zoom, pitchDeg, bearingDeg, shouldExitTo2d };
}
