// ViaPeak — Procedural High-DPI Alpine Sprite Icons (skripta_v6.py, 100% offline)

export function makeCanvasIcon(w, h, drawFn, scale = 1) {
  const cvs = document.createElement('canvas');
  cvs.width = Math.round(w * scale);
  cvs.height = Math.round(h * scale);
  const ctx = cvs.getContext('2d');
  ctx.clearRect(0, 0, cvs.width, cvs.height);
  if (scale !== 1) ctx.scale(scale, scale);
  drawFn(ctx, w, h);
  return ctx.getImageData(0, 0, cvs.width, cvs.height);
}

export function registerAlpTopoSprites(mlMap) {
  const add = (id, w, h, fn) => {
    if (mlMap.hasImage(id)) return;
    try {
      mlMap.addImage(id, makeCanvasIcon(w, h, fn, 1), { pixelRatio: 2 });
    } catch (e) {}
  };
  // High-DPI 2x supersampled POI & peak sprites: crisp at ~1.8x-2.0x mobile display size with pixelRatio: 2
  const addHiRes = (id, w, h, fn) => {
    if (mlMap.hasImage(id)) return;
    try {
      mlMap.addImage(id, makeCanvasIcon(w, h, fn, 2), { pixelRatio: 2 });
    } catch (e) {}
  };

  // City dot (cream fill + dark outline + inner dot)
  add('at-city-dot', 24, 24, (c) => {
    c.beginPath(); c.arc(12, 12, 8.5, 0, Math.PI * 2);
    c.fillStyle = '#fffef0'; c.fill();
    c.lineWidth = 2.8; c.strokeStyle = '#1f262e'; c.stroke();
    c.beginPath(); c.arc(12, 12, 3.2, 0, Math.PI * 2);
    c.fillStyle = '#14181e'; c.fill();
  });

  // Town dot (cream fill + dark outline)
  add('at-town-dot', 20, 20, (c) => {
    c.beginPath(); c.arc(10, 10, 7.0, 0, Math.PI * 2);
    c.fillStyle = '#fffef0'; c.fill();
    c.lineWidth = 2.6; c.strokeStyle = '#1f262e'; c.stroke();
  });

  // Village dot (white fill + crisp outline)
  add('at-village-dot', 16, 16, (c) => {
    c.beginPath(); c.arc(8, 8, 5.4, 0, Math.PI * 2);
    c.fillStyle = '#ffffff'; c.fill();
    c.lineWidth = 2.2; c.strokeStyle = '#1f262e'; c.stroke();
  });

  // Hamlet dot
  add('at-hamlet-dot', 14, 14, (c) => {
    c.beginPath(); c.arc(7, 7, 4.2, 0, Math.PI * 2);
    c.fillStyle = '#ffffff'; c.fill();
    c.lineWidth = 2.0; c.strokeStyle = '#263038'; c.stroke();
  });

  // Peak Tier 1 cross (crisp bold alpine X, hi-res 2x backing)
  addHiRes('at-peak-1', 22, 22, (c) => {
    c.strokeStyle = 'rgba(255,255,255,0.72)'; c.lineWidth = 4.8; c.lineCap = 'round';
    c.beginPath(); c.moveTo(4.5, 4.5); c.lineTo(17.5, 17.5); c.moveTo(17.5, 4.5); c.lineTo(4.5, 17.5); c.stroke();
    c.strokeStyle = '#1c140e'; c.lineWidth = 3.0; c.lineCap = 'round';
    c.beginPath(); c.moveTo(4.5, 4.5); c.lineTo(17.5, 17.5); c.moveTo(17.5, 4.5); c.lineTo(4.5, 17.5); c.stroke();
  });

  // Peak Tier 2/3 cross (hi-res 2x backing)
  addHiRes('at-peak-2', 18, 18, (c) => {
    c.strokeStyle = 'rgba(255,255,255,0.72)'; c.lineWidth = 4.2; c.lineCap = 'round';
    c.beginPath(); c.moveTo(4, 4); c.lineTo(14, 14); c.moveTo(14, 4); c.lineTo(4, 14); c.stroke();
    c.strokeStyle = '#1c140e'; c.lineWidth = 2.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(4, 4); c.lineTo(14, 14); c.moveTo(14, 4); c.lineTo(4, 14); c.stroke();
  });

  // Helper: crisp concentric bullseye dot (Smještaj, Znamenitost, Restoran, Market)
  const bullseye = (c, color) => {
    c.beginPath(); c.arc(12, 12, 9.2, 0, Math.PI * 2);
    c.fillStyle = '#ffffff'; c.fill();
    c.beginPath(); c.arc(12, 12, 7.6, 0, Math.PI * 2);
    c.strokeStyle = color; c.lineWidth = 2.4; c.stroke();
    c.beginPath(); c.arc(12, 12, 3.0, 0, Math.PI * 2);
    c.fillStyle = color; c.fill();
  };

  // Planinarski dom (alpine_hut): white alpine house with pitched roof, thick black outline & black doorway
  addHiRes('at-poi-dom', 32, 32, (c) => {
    c.lineJoin = 'round'; c.lineCap = 'round';
    // Subtle outer white halo for terrain contrast
    c.beginPath();
    c.moveTo(16, 4.5); c.lineTo(28, 14.8); c.lineTo(25, 14.8); c.lineTo(25, 26.5);
    c.lineTo(7, 26.5); c.lineTo(7, 14.8); c.lineTo(4, 14.8); c.closePath();
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 4.8; c.stroke();
    c.fillStyle = '#ffffff'; c.fill();
    c.strokeStyle = '#111111'; c.lineWidth = 2.4; c.stroke();
    // Solid dark rectangular doorway
    c.fillStyle = '#111111';
    c.fillRect(13.2, 18.2, 5.6, 8.3);
  });

  // Planinarska koliba / sklonište (shelter / wilderness_hut): white A-frame triangle, bold black outline & triangular doorway
  addHiRes('at-poi-koliba', 32, 32, (c) => {
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(16, 5.0); c.lineTo(27.5, 26.0); c.lineTo(4.5, 26.0); c.closePath();
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 4.8; c.stroke();
    c.fillStyle = '#ffffff'; c.fill();
    c.strokeStyle = '#111111'; c.lineWidth = 2.5; c.stroke();
    // Solid dark triangular entrance
    c.fillStyle = '#111111';
    c.beginPath();
    c.moveTo(16, 15.8); c.lineTo(20.2, 25.5); c.lineTo(11.8, 25.5); c.closePath();
    c.fill();
  });

  // Putokaz (guidepost): dark brown wooden pole + two bright yellow directional arrow blades (right upper, left lower)
  addHiRes('at-poi-putokaz', 34, 34, (c) => {
    c.lineJoin = 'round'; c.lineCap = 'round';
    // Vertical wooden pole
    c.fillStyle = '#ffffff';
    c.fillRect(14.0, 4.0, 6.0, 26.0);
    c.fillStyle = '#5a3418';
    c.fillRect(15.2, 5.2, 3.6, 23.6);
    c.strokeStyle = '#2d180a'; c.lineWidth = 1.6;
    c.strokeRect(15.2, 5.2, 3.6, 23.6);

    // Upper arrow blade pointing RIGHT
    c.beginPath();
    c.moveTo(17.0, 7.2); c.lineTo(26.5, 7.2); c.lineTo(30.5, 10.6); c.lineTo(26.5, 14.0); c.lineTo(17.0, 14.0); c.closePath();
    c.fillStyle = '#ffd426'; c.fill();
    c.strokeStyle = '#331c0b'; c.lineWidth = 1.9; c.stroke();

    // Lower arrow blade pointing LEFT
    c.beginPath();
    c.moveTo(17.0, 14.8); c.lineTo(7.5, 14.8); c.lineTo(3.5, 18.2); c.lineTo(7.5, 21.6); c.lineTo(17.0, 21.6); c.closePath();
    c.fillStyle = '#ffd426'; c.fill();
    c.strokeStyle = '#331c0b'; c.lineWidth = 1.9; c.stroke();
  });

  // Vidikovac (viewpoint): crisp black-and-white stylized eye directly on map
  addHiRes('at-poi-vidikovac', 32, 24, (c) => {
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(3.2, 12);
    c.quadraticCurveTo(16, 2.2, 28.8, 12);
    c.quadraticCurveTo(16, 21.8, 3.2, 12);
    c.closePath();
    c.strokeStyle = 'rgba(255,255,255,0.88)'; c.lineWidth = 4.6; c.stroke();
    c.fillStyle = '#ffffff'; c.fill();
    c.strokeStyle = '#111111'; c.lineWidth = 2.4; c.stroke();
    // Pupil / iris
    c.beginPath(); c.arc(16, 12, 4.6, 0, Math.PI * 2);
    c.fillStyle = '#111111'; c.fill();
    // White glint dot
    c.beginPath(); c.arc(14.5, 10.4, 1.5, 0, Math.PI * 2);
    c.fillStyle = '#ffffff'; c.fill();
  });

  // Izvor / pitka voda (spring / drinking_water): sky-blue water droplet with deep navy outline & white specular highlight
  addHiRes('at-poi-izvor', 28, 32, (c) => {
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(14, 3.6);
    c.bezierCurveTo(21.2, 12.6, 23.6, 17.6, 23.6, 21.2);
    c.arc(14, 21.2, 9.6, 0, Math.PI, false);
    c.bezierCurveTo(4.4, 17.6, 6.8, 12.6, 14, 3.6);
    c.closePath();
    c.strokeStyle = 'rgba(255,255,255,0.82)'; c.lineWidth = 4.2; c.stroke();
    c.fillStyle = '#73ceff'; c.fill();
    c.strokeStyle = '#0b4f8c'; c.lineWidth = 2.2; c.stroke();
    // Crisp white specular highlight on left curve
    c.beginPath();
    c.moveTo(10.8, 15.2);
    c.quadraticCurveTo(8.5, 19.6, 10.4, 23.5);
    c.strokeStyle = 'rgba(255,255,255,0.88)'; c.lineWidth = 2.0; c.stroke();
  });

  // Kamp (camp_site / caravan_site): crisp green alpine tent directly on map
  addHiRes('at-poi-kamp', 32, 30, (c) => {
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath();
    c.moveTo(16, 5.2); c.lineTo(27.5, 25.0); c.lineTo(4.5, 25.0); c.closePath();
    c.strokeStyle = 'rgba(255,255,255,0.88)'; c.lineWidth = 4.4; c.stroke();
    c.fillStyle = '#2e7d32'; c.fill();
    c.strokeStyle = '#17471a'; c.lineWidth = 2.2; c.stroke();
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(16, 14.5); c.lineTo(20.6, 24.4); c.lineTo(11.4, 24.4); c.closePath();
    c.fill();
  });

  // Vodopad (waterfall): sky-blue cascading streams directly on map
  addHiRes('at-poi-vodopad', 30, 30, (c) => {
    c.lineCap = 'round';
    const drawStreams = (col, lw) => {
      c.strokeStyle = col; c.lineWidth = lw;
      c.beginPath();
      c.moveTo(8, 7); c.quadraticCurveTo(11, 13, 10, 22);
      c.moveTo(15, 6); c.quadraticCurveTo(17, 13, 16, 23);
      c.moveTo(22, 7); c.quadraticCurveTo(23, 13, 21.5, 21.5);
      c.stroke();
    };
    drawStreams('rgba(255,255,255,0.85)', 4.8);
    drawStreams('#0b5ea8', 2.6);
    c.fillStyle = '#73ceff';
    c.beginPath(); c.arc(10, 24.2, 2.2, 0, Math.PI * 2); c.arc(16, 25, 2.5, 0, Math.PI * 2); c.arc(21.5, 23.8, 2.1, 0, Math.PI * 2); c.fill();
  });

  // Parking: crisp royal-blue rounded square with white border and bold white P
  addHiRes('at-poi-parking', 26, 26, (c) => {
    c.fillStyle = '#1e64c8';
    c.beginPath(); c.roundRect(2.5, 2.5, 21, 21, 4.5); c.fill();
    c.strokeStyle = '#ffffff'; c.lineWidth = 2.0; c.stroke();
    c.fillStyle = '#ffffff';
    c.font = 'bold 15px sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('P', 13, 13.8);
  });

  // Fuel: compact slate rounded square with white pump
  addHiRes('at-poi-fuel', 26, 26, (c) => {
    c.fillStyle = '#2f3b47';
    c.beginPath(); c.roundRect(2.5, 2.5, 21, 21, 4.5); c.fill();
    c.strokeStyle = '#ffffff'; c.lineWidth = 1.8; c.stroke();
    c.fillStyle = '#ffffff';
    c.fillRect(7.2, 7.5, 7.6, 11.2);
    c.fillStyle = '#2f3b47';
    c.fillRect(8.6, 9.2, 4.8, 3.8);
    c.strokeStyle = '#ffffff'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(14.8, 10.5); c.lineTo(18.0, 10.5); c.lineTo(18.0, 17.2); c.stroke();
  });

  // Bolnica / apoteka (hospital / pharmacy): white square with red cross
  addHiRes('at-poi-bolnica', 26, 26, (c) => {
    c.fillStyle = '#ffffff';
    c.beginPath(); c.roundRect(2.5, 2.5, 21, 21, 4.5); c.fill();
    c.strokeStyle = '#c62828'; c.lineWidth = 2.0; c.stroke();
    c.fillStyle = '#c62828';
    c.fillRect(10.8, 6.2, 4.4, 13.6);
    c.fillRect(6.2, 10.8, 13.6, 4.4);
  });

  // Smještaj (hotel / guest_house / chalet): blue concentric bullseye dot
  addHiRes('at-poi-smjestaj', 24, 24, (c) => bullseye(c, '#2272c3'));

  // Znamenitost / atrakcija (castle / ruins / monument / attraction / cave): warm brown bullseye dot
  addHiRes('at-poi-znamenitost', 24, 24, (c) => bullseye(c, '#6e4728'));

  // Restoran / kafić (restaurant / cafe): warm orange bullseye dot
  addHiRes('at-poi-restoran', 24, 24, (c) => bullseye(c, '#d96b1f'));

  // Market / trgovina (supermarket / grocery): teal-green bullseye dot
  addHiRes('at-poi-market', 24, 24, (c) => bullseye(c, '#2a7d5c'));

  // Generic POI dot
  addHiRes('at-poi-generic', 18, 18, (c) => {
    c.beginPath(); c.arc(9, 9, 5.2, 0, Math.PI * 2);
    c.fillStyle = '#ffffff'; c.fill();
    c.lineWidth = 2.2; c.strokeStyle = '#475569'; c.stroke();
  });
}
