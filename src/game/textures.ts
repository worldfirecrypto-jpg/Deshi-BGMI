import * as THREE from 'three';

export interface TextureBundle {
  grassMap: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  grassRough: THREE.CanvasTexture;
  dirtMap: THREE.CanvasTexture;
  dirtBump: THREE.CanvasTexture;
  brickMap: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  brickRough: THREE.CanvasTexture;
  plasterMap: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  tinRoofMap: THREE.CanvasTexture;
  tinRoofBump: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  charpaiMap: THREE.CanvasTexture;
  dhabaSignMap: THREE.CanvasTexture;
  petrolSignMap: THREE.CanvasTexture;
  khetMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  wrap: THREE.Wrapping = THREE.RepeatWrapping,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): TextureBundle {
  const all: THREE.Texture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    all.push(t);
    return t;
  };

  // 1. Deshi Grass & dry soil field
  const [gCol, gc] = makeCanvas(256, 256);
  const [gBmp, gb] = makeCanvas(256, 256);
  const [gRgh, gr] = makeCanvas(256, 256);
  const rngG = seededRand(101);
  gc.fillStyle = '#5e6b3d';
  gc.fillRect(0, 0, 256, 256);
  gb.fillStyle = '#808080';
  gb.fillRect(0, 0, 256, 256);
  gr.fillStyle = '#e0e0e0';
  gr.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 420; i++) {
    const x = rngG() * 256;
    const y = rngG() * 256;
    const r = 6 + rngG() * 24;
    const dry = rngG() > 0.58;
    gc.fillStyle = dry
      ? `rgba(${132 + Math.floor(rngG() * 28)}, ${116 + Math.floor(rngG() * 22)}, ${70 + Math.floor(rngG() * 18)}, 0.28)`
      : `rgba(${72 + Math.floor(rngG() * 26)}, ${98 + Math.floor(rngG() * 28)}, ${44 + Math.floor(rngG() * 16)}, 0.34)`;
    gc.beginPath();
    gc.arc(x, y, r, 0, Math.PI * 2);
    gc.fill();
    const v = 95 + Math.floor(rngG() * 65);
    gb.fillStyle = `rgba(${v},${v},${v},0.35)`;
    gb.beginPath();
    gb.arc(x, y, r * 0.7, 0, Math.PI * 2);
    gb.fill();
  }
  for (let i = 0; i < 2400; i++) {
    const x = rngG() * 256;
    const y = rngG() * 256;
    const len = 3 + rngG() * 6;
    gc.strokeStyle = rngG() > 0.45 ? 'rgba(92,118,48,0.55)' : 'rgba(155,134,82,0.45)';
    gc.lineWidth = 1;
    gc.beginPath();
    gc.moveTo(x, y);
    gc.lineTo(x + (rngG() - 0.5) * 4, y - len);
    gc.stroke();
    gb.fillStyle = rngG() > 0.5 ? 'rgba(220,220,220,0.45)' : 'rgba(50,50,50,0.45)';
    gb.fillRect(x, y, 2, 2);
    const rv = 185 + Math.floor(rngG() * 65);
    gr.fillStyle = `rgba(${rv},${rv},${rv},0.4)`;
    gr.fillRect(x, y, 4, 4);
  }

  // 2. Kacchi Mitti ki Sadak (dusty rural dirt road)
  const [dCol, dc] = makeCanvas(256, 256);
  const [dBmp, db] = makeCanvas(256, 256);
  const rngD = seededRand(202);
  dc.fillStyle = '#a88459';
  dc.fillRect(0, 0, 256, 256);
  db.fillStyle = '#808080';
  db.fillRect(0, 0, 256, 256);
  // Subtle wheel ruts
  dc.fillStyle = 'rgba(116, 86, 52, 0.35)';
  dc.fillRect(42, 0, 34, 256);
  dc.fillRect(180, 0, 34, 256);
  db.fillStyle = 'rgba(60,60,60,0.4)';
  db.fillRect(42, 0, 34, 256);
  db.fillRect(180, 0, 34, 256);
  for (let i = 0; i < 1800; i++) {
    const x = rngD() * 256;
    const y = rngD() * 256;
    const sz = 1 + rngD() * 3.5;
    dc.fillStyle = rngD() > 0.5
      ? `rgba(${188 + Math.floor(rngD() * 24)}, ${154 + Math.floor(rngD() * 22)}, ${108 + Math.floor(rngD() * 20)}, 0.45)`
      : `rgba(${110 + Math.floor(rngD() * 24)}, ${82 + Math.floor(rngD() * 20)}, ${52 + Math.floor(rngD() * 14)}, 0.42)`;
    dc.fillRect(x, y, sz, sz);
    const bv = rngD() > 0.5 ? 200 : 75;
    db.fillStyle = `rgba(${bv},${bv},${bv},0.45)`;
    db.fillRect(x, y, sz, sz);
  }

  // 3. Deshi Eent (Red Clay Brick Wall)
  const [bCol, bc] = makeCanvas(256, 256);
  const [bBmp, bb] = makeCanvas(256, 256);
  const [bRgh, br] = makeCanvas(256, 256);
  const rngB = seededRand(303);
  bc.fillStyle = '#9a8e7e'; // mortar
  bc.fillRect(0, 0, 256, 256);
  bb.fillStyle = '#383838'; // recessed mortar
  bb.fillRect(0, 0, 256, 256);
  br.fillStyle = '#f2f2f2'; // very rough mortar
  br.fillRect(0, 0, 256, 256);

  const rows = 8;
  const cols = 4;
  const bh = 256 / rows;
  const bw = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : bw / 2;
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + offset + 3;
      const y = r * bh + 3;
      const w = bw - 6;
      const h = bh - 6;
      const red = 152 + Math.floor(rngB() * 44);
      const grn = 66 + Math.floor(rngB() * 28);
      const blu = 44 + Math.floor(rngB() * 20);
      bc.fillStyle = `rgb(${red},${grn},${blu})`;
      bc.fillRect(x, y, w, h);

      // Subtle weathering speckles
      for (let k = 0; k < 24; k++) {
        const sx = x + rngB() * w;
        const sy = y + rngB() * h;
        bc.fillStyle = rngB() > 0.5 ? 'rgba(65,30,22,0.22)' : 'rgba(218,162,124,0.16)';
        bc.fillRect(sx, sy, 3 + rngB() * 5, 2 + rngB() * 3);
      }

      const bv = 165 + Math.floor(rngB() * 70);
      bb.fillStyle = `rgb(${bv},${bv},${bv})`;
      bb.fillRect(x, y, w, h);

      const rv = 175 + Math.floor(rngB() * 45);
      br.fillStyle = `rgb(${rv},${rv},${rv})`;
      br.fillRect(x, y, w, h);
    }
  }

  // 4. Weathered Deshi Lime Plaster
  const [pCol, pc] = makeCanvas(256, 256);
  const [pBmp, pb] = makeCanvas(256, 256);
  const rngP = seededRand(404);
  pc.fillStyle = '#c8b392';
  pc.fillRect(0, 0, 256, 256);
  pb.fillStyle = '#808080';
  pb.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const x = rngP() * 256;
    const y = rngP() * 256;
    const r = 6 + rngP() * 22;
    pc.fillStyle = rngP() > 0.5 ? 'rgba(166,142,110,0.16)' : 'rgba(222,205,176,0.18)';
    pc.beginPath();
    pc.arc(x, y, r, 0, Math.PI * 2);
    pc.fill();
    const bv = 100 + Math.floor(rngP() * 60);
    pb.fillStyle = `rgba(${bv},${bv},${bv},0.22)`;
    pb.beginPath();
    pb.arc(x, y, r * 0.6, 0, Math.PI * 2);
    pb.fill();
  }
  // Base dirt damp stain
  const damp = pc.createLinearGradient(0, 175, 0, 256);
  damp.addColorStop(0, 'rgba(92,70,48,0)');
  damp.addColorStop(1, 'rgba(92,70,48,0.42)');
  pc.fillStyle = damp;
  pc.fillRect(0, 175, 256, 81);

  // 5. Concrete Rooftop / Floor
  const [cCol, cc] = makeCanvas(256, 256);
  const [cBmp, cb] = makeCanvas(256, 256);
  const rngC = seededRand(505);
  cc.fillStyle = '#99968f';
  cc.fillRect(0, 0, 256, 256);
  cb.fillStyle = '#808080';
  cb.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    const x = rngC() * 256;
    const y = rngC() * 256;
    const g = 115 + Math.floor(rngC() * 65);
    cc.fillStyle = `rgba(${g},${g - 2},${g - 6},0.35)`;
    cc.fillRect(x, y, 2 + rngC() * 4, 2 + rngC() * 4);
    const bv = 90 + Math.floor(rngC() * 85);
    cb.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    cb.fillRect(x, y, 3, 3);
  }
  cc.strokeStyle = 'rgba(55,52,48,0.28)';
  cc.lineWidth = 2;
  cc.strokeRect(1, 1, 126, 126);
  cc.strokeRect(129, 129, 126, 126);

  // 6. Laminated Wood (AKM stock, crates, charpai frame)
  const [wCol, wc] = makeCanvas(256, 128);
  const [wBmp, wb] = makeCanvas(256, 128);
  const rngW = seededRand(606);
  wc.fillStyle = '#7c4521';
  wc.fillRect(0, 0, 256, 128);
  wb.fillStyle = '#808080';
  wb.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 2) {
    const wave = Math.sin(y * 0.25) * 18 + (rngW() - 0.5) * 14;
    const r = Math.max(70, Math.min(165, 126 + wave));
    const g = Math.max(35, Math.min(105, 68 + wave * 0.6));
    const b = Math.max(15, Math.min(60, 32 + wave * 0.35));
    wc.fillStyle = `rgb(${Math.floor(r)},${Math.floor(g)},${Math.floor(b)})`;
    wc.fillRect(0, y, 256, 2);
    const bv = 128 + Math.floor(wave * 2.2);
    wb.fillStyle = `rgb(${bv},${bv},${bv})`;
    wb.fillRect(0, y, 256, 2);
  }

  // 7. Corrugated Tin Roof (Deshi Dhaba)
  const [tCol, tc] = makeCanvas(256, 256);
  const [tBmp, tb] = makeCanvas(256, 256);
  const rngT = seededRand(707);
  for (let x = 0; x < 256; x++) {
    const rib = (Math.sin((x / 256) * Math.PI * 2 * 14) + 1) * 0.5;
    const base = 98 + rib * 54;
    tc.fillStyle = `rgb(${Math.floor(base - 4)},${Math.floor(base + 3)},${Math.floor(base + 8)})`;
    tc.fillRect(x, 0, 1, 256);
    const bv = Math.floor(55 + rib * 175);
    tb.fillStyle = `rgb(${bv},${bv},${bv})`;
    tb.fillRect(x, 0, 1, 256);
  }
  for (let i = 0; i < 120; i++) {
    const x = rngT() * 256;
    const y = rngT() * 256;
    tc.fillStyle = `rgba(132, 68, 34, ${0.15 + rngT() * 0.3})`;
    tc.fillRect(x, y, 6 + rngT() * 18, 8 + rngT() * 24);
  }

  // 8. Tree Bark
  const [bkCol, bkc] = makeCanvas(128, 256);
  const [bkBmp, bkb] = makeCanvas(128, 256);
  const rngBk = seededRand(808);
  bkc.fillStyle = '#4f3a28';
  bkc.fillRect(0, 0, 128, 256);
  bkb.fillStyle = '#707070';
  bkb.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 240; i++) {
    const x = rngBk() * 128;
    const y = rngBk() * 256;
    const w = 2 + rngBk() * 6;
    const h = 18 + rngBk() * 52;
    bkc.fillStyle = rngBk() > 0.5 ? 'rgba(42,29,18,0.65)' : 'rgba(104,80,56,0.45)';
    bkc.fillRect(x, y, w, h);
    const bv = rngBk() > 0.5 ? 210 : 45;
    bkb.fillStyle = `rgba(${bv},${bv},${bv},0.65)`;
    bkb.fillRect(x, y, w, h);
  }

  // 9. Charpai Woven Rope Pattern
  const [chCol, chc] = makeCanvas(128, 128);
  chc.fillStyle = '#382515';
  chc.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 16) {
    for (let x = 0; x < 128; x += 16) {
      const parity = ((x + y) / 16) % 2 === 0;
      chc.fillStyle = parity ? '#c8a56a' : '#8b3e26';
      chc.fillRect(x + 1, y + 1, 14, 14);
      chc.fillStyle = parity ? '#dfc38d' : '#b25634';
      chc.fillRect(x + 2, y + 2, 12, 4);
    }
  }

  // 10. DESHI DHABA Painted Truck-Art Signboard
  const [sCol, sc] = makeCanvas(512, 160);
  const sg = sc.createLinearGradient(0, 0, 0, 160);
  sg.addColorStop(0, '#a61c1c');
  sg.addColorStop(1, '#6f1111');
  sc.fillStyle = sg;
  sc.fillRect(0, 0, 512, 160);
  // Decorative border
  sc.strokeStyle = '#f5be41';
  sc.lineWidth = 8;
  sc.strokeRect(10, 10, 492, 140);
  sc.strokeStyle = '#22c55e';
  sc.lineWidth = 3;
  sc.strokeRect(20, 20, 472, 120);
  // Corner marigold motifs
  const corners = [
    [34, 34],
    [478, 34],
    [34, 126],
    [478, 126],
  ];
  for (const [cx, cy] of corners) {
    sc.fillStyle = '#f97316';
    sc.beginPath();
    sc.arc(cx, cy, 8, 0, Math.PI * 2);
    sc.fill();
    sc.fillStyle = '#fde047';
    sc.beginPath();
    sc.arc(cx, cy, 4, 0, Math.PI * 2);
    sc.fill();
  }
  sc.textAlign = 'center';
  sc.textBaseline = 'middle';
  sc.font = 'bold 68px "Barlow Condensed", Impact, sans-serif';
  sc.lineWidth = 7;
  sc.strokeStyle = '#240808';
  sc.strokeText('DESHI DHABA', 256, 72);
  sc.fillStyle = '#ffd54f';
  sc.fillText('DESHI DHABA', 256, 72);
  sc.font = 'bold 22px "Chakra Petch", sans-serif';
  sc.fillStyle = '#fff5db';
  sc.fillText('★ GARMA GARAM CHAI & TANDOORI ROTI ★', 256, 118);

  // 11. DESHI PETROL PUMP Signboard
  const [ppCol, ppc] = makeCanvas(512, 128);
  const ppg = ppc.createLinearGradient(0, 0, 0, 128);
  ppg.addColorStop(0, '#0f4c81');
  ppg.addColorStop(1, '#082f49');
  ppc.fillStyle = ppg;
  ppc.fillRect(0, 0, 512, 128);
  ppc.strokeStyle = '#f59e0b';
  ppc.lineWidth = 8;
  ppc.strokeRect(8, 8, 496, 112);
  ppc.textAlign = 'center';
  ppc.textBaseline = 'middle';
  ppc.font = 'bold 58px "Barlow Condensed", Impact, sans-serif';
  ppc.fillStyle = '#fde047';
  ppc.fillText('DESHI PETROL PUMP', 256, 56);
  ppc.font = 'bold 20px "Chakra Petch", sans-serif';
  ppc.fillStyle = '#e0f2fe';
  ppc.fillText('PETROL · DIESEL · HAWA', 256, 98);

  // 12. Golden Sarso / Wheat Khet (Farmland rows)
  const [khCol, khc] = makeCanvas(256, 256);
  const rngKh = seededRand(909);
  khc.fillStyle = '#6f5c2d';
  khc.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    khc.fillStyle = y % 32 === 0 ? '#a1862d' : '#857025';
    khc.fillRect(0, y, 256, 11);
    for (let x = 0; x < 256; x += 8) {
      khc.fillStyle = rngKh() > 0.35 ? '#d4b445' : '#586e2d';
      khc.fillRect(x, y + rngKh() * 6, 4, 8);
    }
  }

  // 13. Soft radial contact shadow texture
  const [csCol, csc] = makeCanvas(128, 128);
  const csg = csc.createRadialGradient(64, 64, 6, 64, 64, 60);
  csg.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  csg.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  csg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  csc.fillStyle = csg;
  csc.fillRect(0, 0, 128, 128);

  return {
    grassMap: track(configureTexture(gCol, true, 36, 36, maxAnisotropy)),
    grassBump: track(configureTexture(gBmp, false, 36, 36, maxAnisotropy)),
    grassRough: track(configureTexture(gRgh, false, 36, 36, maxAnisotropy)),
    dirtMap: track(configureTexture(dCol, true, 2, 20, maxAnisotropy)),
    dirtBump: track(configureTexture(dBmp, false, 2, 20, maxAnisotropy)),
    brickMap: track(configureTexture(bCol, true, 2, 1.5, maxAnisotropy)),
    brickBump: track(configureTexture(bBmp, false, 2, 1.5, maxAnisotropy)),
    brickRough: track(configureTexture(bRgh, false, 2, 1.5, maxAnisotropy)),
    plasterMap: track(configureTexture(pCol, true, 2, 1.5, maxAnisotropy)),
    plasterBump: track(configureTexture(pBmp, false, 2, 1.5, maxAnisotropy)),
    concreteMap: track(configureTexture(cCol, true, 2, 2, maxAnisotropy)),
    concreteBump: track(configureTexture(cBmp, false, 2, 2, maxAnisotropy)),
    woodMap: track(configureTexture(wCol, true, 1, 1, maxAnisotropy)),
    woodBump: track(configureTexture(wBmp, false, 1, 1, maxAnisotropy)),
    tinRoofMap: track(configureTexture(tCol, true, 3, 1, maxAnisotropy)),
    tinRoofBump: track(configureTexture(tBmp, false, 3, 1, maxAnisotropy)),
    barkMap: track(configureTexture(bkCol, true, 1, 2, maxAnisotropy)),
    barkBump: track(configureTexture(bkBmp, false, 1, 2, maxAnisotropy)),
    charpaiMap: track(configureTexture(chCol, true, 3, 2, maxAnisotropy)),
    dhabaSignMap: track(
      configureTexture(sCol, true, 1, 1, maxAnisotropy, THREE.ClampToEdgeWrapping),
    ),
    petrolSignMap: track(
      configureTexture(ppCol, true, 1, 1, maxAnisotropy, THREE.ClampToEdgeWrapping),
    ),
    khetMap: track(configureTexture(khCol, true, 4, 4, maxAnisotropy)),
    contactShadowMap: track(
      configureTexture(csCol, true, 1, 1, 1, THREE.ClampToEdgeWrapping),
    ),
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
