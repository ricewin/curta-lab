import * as THREE from 'three';

export interface CurtaTexturePack {
  crinkleColor: THREE.CanvasTexture;
  crinkleBump: THREE.CanvasTexture;
  knurlBump: THREE.CanvasTexture;
  brushedMetal: THREE.CanvasTexture;
  brassMetal: THREE.CanvasTexture;
  resultWheelStrip: THREE.CanvasTexture;
  counterWheelStrip: THREE.CanvasTexture;
  sliderScale: THREE.CanvasTexture;
  carriageBand: THREE.CanvasTexture;
  topCapLabel: THREE.CanvasTexture;
  deskMat: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context');
  }
  return [c, ctx];
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createCurtaTextures(maxAnisotropy: number): CurtaTexturePack {
  const textures: THREE.CanvasTexture[] = [];

  const register = (
    canvas: HTMLCanvasElement,
    isColor: boolean,
    repeatX = 1,
    repeatY = 1,
  ): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  };

  // 1. Crinkled matte black enamel (Curta signature pebble finish)
  const [crkColCanvas, crkColCtx] = makeCanvas(512, 512);
  const [crkBmpCanvas, crkBmpCtx] = makeCanvas(512, 512);
  const crkColImg = crkColCtx.createImageData(512, 512);
  const crkBmpImg = crkBmpCtx.createImageData(512, 512);
  const rand1 = seededRandom(1948);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const idx = (y * 512 + x) * 4;
      const n1 = Math.sin(x * 0.27 + Math.cos(y * 0.23) * 1.9) * 0.5 + 0.5;
      const n2 = Math.cos(y * 0.31 - Math.sin(x * 0.19) * 2.1) * 0.5 + 0.5;
      const speck = rand1();
      const height = n1 * 0.35 + n2 * 0.35 + speck * 0.3;
      const cVal = Math.floor(22 + height * 20);
      crkColImg.data[idx] = cVal;
      crkColImg.data[idx + 1] = cVal + 1;
      crkColImg.data[idx + 2] = cVal + 3;
      crkColImg.data[idx + 3] = 255;

      const bVal = Math.floor(height * 255);
      crkBmpImg.data[idx] = bVal;
      crkBmpImg.data[idx + 1] = bVal;
      crkBmpImg.data[idx + 2] = bVal;
      crkBmpImg.data[idx + 3] = 255;
    }
  }
  crkColCtx.putImageData(crkColImg, 0, 0);
  crkBmpCtx.putImageData(crkBmpImg, 0, 0);
  const crinkleColor = register(crkColCanvas, true, 3, 2);
  const crinkleBump = register(crkBmpCanvas, false, 3, 2);

  // 2. Diamond knurling bump map (carriage collar, base grip, crank knob)
  const [knurlCanvas, knurlCtx] = makeCanvas(256, 256);
  knurlCtx.fillStyle = '#202020';
  knurlCtx.fillRect(0, 0, 256, 256);
  knurlCtx.strokeStyle = '#efefef';
  knurlCtx.lineWidth = 4;
  const step = 16;
  for (let i = -256; i < 512; i += step) {
    knurlCtx.beginPath();
    knurlCtx.moveTo(i, 0);
    knurlCtx.lineTo(i + 256, 256);
    knurlCtx.stroke();

    knurlCtx.beginPath();
    knurlCtx.moveTo(i, 256);
    knurlCtx.lineTo(i + 256, 0);
    knurlCtx.stroke();
  }
  const knurlBump = register(knurlCanvas, false, 4, 1);

  // 3. Brushed stainless steel texture
  const [brCanvas, brCtx] = makeCanvas(512, 256);
  brCtx.fillStyle = '#c8ccd2';
  brCtx.fillRect(0, 0, 512, 256);
  const rand2 = seededRandom(77);
  for (let y = 0; y < 256; y++) {
    const shade = Math.floor(182 + (rand2() - 0.5) * 44);
    brCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
    brCtx.fillRect(0, y, 512, 1);
  }
  const brushedMetal = register(brCanvas, true, 2, 1);

  // 4. Machined brass texture (stepped drum & internal gears)
  const [brsCanvas, brsCtx] = makeCanvas(512, 256);
  brsCtx.fillStyle = '#c59843';
  brsCtx.fillRect(0, 0, 512, 256);
  const rand3 = seededRandom(901);
  for (let y = 0; y < 256; y++) {
    const delta = (rand3() - 0.5) * 30;
    const r = Math.min(255, Math.max(0, Math.floor(198 + delta)));
    const g = Math.min(255, Math.max(0, Math.floor(154 + delta * 0.85)));
    const b = Math.min(255, Math.max(0, Math.floor(70 + delta * 0.5)));
    brsCtx.fillStyle = `rgb(${r},${g},${b})`;
    brsCtx.fillRect(0, y, 512, 1);
  }
  const brassMetal = register(brsCanvas, true, 2, 1);

  // 5. Result Register digit drum strip (10 digits around a wheel circumference, white on matte black)
  // Using horizontal strip mapped around cylinder side (0..9)
  const [resCanvas, resCtx] = makeCanvas(1024, 128);
  resCtx.fillStyle = '#121316';
  resCtx.fillRect(0, 0, 1024, 128);
  // subtle edge bevel lines
  resCtx.fillStyle = '#25272d';
  resCtx.fillRect(0, 0, 1024, 6);
  resCtx.fillRect(0, 122, 1024, 6);
  resCtx.textAlign = 'center';
  resCtx.textBaseline = 'middle';
  resCtx.font = '600 84px "IBM Plex Mono", monospace';
  resCtx.fillStyle = '#f2efe7';
  const cellW = 1024 / 10;
  for (let d = 0; d < 10; d++) {
    const cx = d * cellW + cellW / 2;
    resCtx.fillStyle = 'rgba(255,255,255,0.08)';
    resCtx.fillRect(d * cellW, 8, 2, 112);
    resCtx.save();
    resCtx.translate(cx, 64);
    resCtx.rotate(-Math.PI / 2);
    resCtx.fillStyle = '#f2efe7';
    resCtx.fillText(String(d), 0, 2);
    resCtx.restore();
  }
  const resultWheelStrip = register(resCanvas, true, 1, 1);
  resultWheelStrip.wrapS = THREE.RepeatWrapping;
  resultWheelStrip.wrapT = THREE.ClampToEdgeWrapping;

  // 6. Revolution Counter digit drum strip (black on warm ivory/silver)
  const [cntCanvas, cntCtx] = makeCanvas(1024, 128);
  cntCtx.fillStyle = '#e6e1d5';
  cntCtx.fillRect(0, 0, 1024, 128);
  cntCtx.fillStyle = '#c5bfb2';
  cntCtx.fillRect(0, 0, 1024, 6);
  cntCtx.fillRect(0, 122, 1024, 6);
  cntCtx.textAlign = 'center';
  cntCtx.textBaseline = 'middle';
  cntCtx.font = '600 76px "IBM Plex Mono", monospace';
  for (let d = 0; d < 10; d++) {
    const cx = d * cellW + cellW / 2;
    cntCtx.fillStyle = 'rgba(20,20,20,0.12)';
    cntCtx.fillRect(d * cellW, 8, 2, 112);
    cntCtx.save();
    cntCtx.translate(cx, 64);
    cntCtx.rotate(-Math.PI / 2);
    cntCtx.fillStyle = '#18191c';
    cntCtx.fillText(String(d), 0, 2);
    cntCtx.restore();
  }
  const counterWheelStrip = register(cntCanvas, true, 1, 1);
  counterWheelStrip.wrapS = THREE.RepeatWrapping;
  counterWheelStrip.wrapT = THREE.ClampToEdgeWrapping;

  // 7. Slider vertical engraved scale strip (0 at top -> 9 at bottom, just like real Curta)
  const [sclCanvas, sclCtx] = makeCanvas(96, 512);
  sclCtx.fillStyle = '#1a1b1f';
  sclCtx.fillRect(0, 0, 96, 512);
  sclCtx.strokeStyle = 'rgba(235,230,218,0.22)';
  sclCtx.lineWidth = 2;
  sclCtx.strokeRect(2, 2, 92, 508);
  sclCtx.fillStyle = '#eae5d9';
  sclCtx.textAlign = 'center';
  sclCtx.textBaseline = 'middle';
  sclCtx.font = '600 32px "IBM Plex Mono", monospace';
  for (let d = 0; d <= 9; d++) {
    const y = 38 + (d / 9) * (512 - 76);
    sclCtx.fillText(String(d), 56, y);
    sclCtx.fillStyle = 'rgba(234,229,217,0.75)';
    sclCtx.fillRect(10, y - 1.5, 18, 3);
    sclCtx.fillStyle = '#eae5d9';
  }
  const sliderScale = register(sclCanvas, true, 1, 1);
  sliderScale.wrapS = THREE.ClampToEdgeWrapping;
  sliderScale.wrapT = THREE.ClampToEdgeWrapping;

  // 8. Upper carriage band engraved register divider labels
  const [carCanvas, carCtx] = makeCanvas(1024, 128);
  carCtx.fillStyle = '#18191d';
  carCtx.fillRect(0, 0, 1024, 128);
  // Subtle top silver rim
  carCtx.fillStyle = '#9aa0a8';
  carCtx.fillRect(0, 0, 1024, 10);
  carCtx.fillRect(0, 118, 1024, 10);
  // Subtle engraved label blocks
  carCtx.fillStyle = '#d4a24c';
  carCtx.font = '600 22px "IBM Plex Mono", monospace';
  carCtx.textAlign = 'center';
  carCtx.textBaseline = 'middle';
  carCtx.fillText('CURTA  TYPE I  ·  CONTINA AG MAUREN', 512, 28);
  carCtx.fillStyle = '#e6e1d5';
  carCtx.font = '500 18px "IBM Plex Mono", monospace';
  for (let p = 1; p <= 6; p++) {
    const px = 88 + (p - 1) * 58;
    carCtx.fillText(String(p), px, 96);
  }
  const carriageBand = register(carCanvas, true, 1, 1);
  carriageBand.wrapS = THREE.RepeatWrapping;
  carriageBand.wrapT = THREE.ClampToEdgeWrapping;

  // 9. Top circular cap label texture
  const [topCanvas, topCtx] = makeCanvas(512, 512);
  topCtx.fillStyle = '#1e2024';
  topCtx.fillRect(0, 0, 512, 512);
  // Radial machined rings
  for (let r = 240; r > 30; r -= 8) {
    topCtx.beginPath();
    topCtx.arc(256, 256, r, 0, Math.PI * 2);
    topCtx.strokeStyle = r % 24 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.22)';
    topCtx.lineWidth = 2;
    topCtx.stroke();
  }
  // Outer carriage position ticks
  for (let i = 0; i < 6; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 14;
    topCtx.save();
    topCtx.translate(256, 256);
    topCtx.rotate(ang);
    topCtx.fillStyle = i === 0 ? '#d4a24c' : '#e0dbd0';
    topCtx.fillRect(-3, -236, 6, 18);
    topCtx.font = '600 22px "IBM Plex Mono", monospace';
    topCtx.textAlign = 'center';
    topCtx.textBaseline = 'middle';
    topCtx.fillText(String(i + 1), 0, -200);
    topCtx.restore();
  }
  // Engraved Curta branding
  topCtx.fillStyle = '#d4a24c';
  topCtx.font = '600 28px "IBM Plex Mono", monospace';
  topCtx.textAlign = 'center';
  topCtx.fillText('CURTA', 256, 378);
  topCtx.fillStyle = 'rgba(232,227,216,0.62)';
  topCtx.font = '500 14px "IBM Plex Mono", monospace';
  topCtx.fillText('TYPE I · 1948', 256, 404);
  const topCapLabel = register(topCanvas, true, 1, 1);
  topCapLabel.wrapS = THREE.ClampToEdgeWrapping;
  topCapLabel.wrapT = THREE.ClampToEdgeWrapping;

  // 10. Subtle engineer's desk mat texture (dark slate drafting pad)
  const [matCanvas, matCtx] = makeCanvas(1024, 1024);
  matCtx.fillStyle = '#1b1d21';
  matCtx.fillRect(0, 0, 1024, 1024);
  // Subtle concentric horology rings
  matCtx.strokeStyle = 'rgba(212, 162, 76, 0.11)';
  matCtx.lineWidth = 2;
  [180, 260, 340, 420].forEach((r) => {
    matCtx.beginPath();
    matCtx.arc(512, 512, r, 0, Math.PI * 2);
    matCtx.stroke();
  });
  // Fine degree ticks on outer ring
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const major = i % 6 === 0;
    const r0 = major ? 396 : 408;
    const r1 = 420;
    matCtx.beginPath();
    matCtx.moveTo(512 + Math.cos(a) * r0, 512 + Math.sin(a) * r0);
    matCtx.lineTo(512 + Math.cos(a) * r1, 512 + Math.sin(a) * r1);
    matCtx.strokeStyle = major ? 'rgba(212, 162, 76, 0.24)' : 'rgba(232, 227, 216, 0.08)';
    matCtx.lineWidth = major ? 2 : 1;
    matCtx.stroke();
  }
  // Crosshair hairlines
  matCtx.strokeStyle = 'rgba(232, 227, 216, 0.06)';
  matCtx.lineWidth = 1;
  matCtx.beginPath();
  matCtx.moveTo(512, 60);
  matCtx.lineTo(512, 964);
  matCtx.moveTo(60, 512);
  matCtx.lineTo(964, 512);
  matCtx.stroke();

  const deskMat = register(matCanvas, true, 1, 1);
  deskMat.wrapS = THREE.ClampToEdgeWrapping;
  deskMat.wrapT = THREE.ClampToEdgeWrapping;

  // 11. Soft radial contact shadow
  const [shCanvas, shCtx] = makeCanvas(256, 256);
  const grad = shCtx.createRadialGradient(128, 128, 28, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 256, 256);
  const contactShadow = register(shCanvas, true, 1, 1);
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  return {
    crinkleColor,
    crinkleBump,
    knurlBump,
    brushedMetal,
    brassMetal,
    resultWheelStrip,
    counterWheelStrip,
    sliderScale,
    carriageBand,
    topCapLabel,
    deskMat,
    contactShadow,
    dispose: () => {
      textures.forEach((t) => t.dispose());
    },
  };
}
