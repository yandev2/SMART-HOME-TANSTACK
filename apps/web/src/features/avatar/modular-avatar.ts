import { applyElasticNeckWarp, getSharedFaceBuffer, loadHtmlImage } from './face-mesh-2d';
import type { AvatarEmotion, ModularAvatarRig } from '@repo/contracts';

export type EyeSpriteId =
  'eyes_normal' | 'eyes_closed' | 'eyes_half_tease' | 'eyes_angry' | 'eyes_sad';

export type MouthSpriteId =
  | 'mouth_closed'
  | 'mouth_smile_open'
  | 'mouth_frown'
  | 'mouth_wide_a'
  | 'mouth_small_o'
  | 'mouth_talk_mid'
  | 'mouth_tongue_tease';

export interface SpriteBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ModularSpriteKit {
  baseCanvas: HTMLCanvasElement;
  eyesCanvas: HTMLCanvasElement;
  mouthsCanvas: HTMLCanvasElement;
  eyes: Record<EyeSpriteId, SpriteBox>;
  mouths: Record<MouthSpriteId, SpriteBox>;
}

export interface ModularAnimState {
  timeSec: number;
  mouthOpen: number; // 0..1
  blink: number; // 0..1
  emotion: AvatarEmotion;
  prevEmotion: AvatarEmotion;
  emotionBlend: number; // 0..1 (progress transisi halus antar mimik)
  blushLevel: number; // 0..1.5 (rona pipi diperhalus)
  isSpeaking: boolean;
  isListening: boolean;
  isThinking: boolean;
  waveBins?: number[] | undefined;
  speakingMouth?: MouthSpriteId | undefined;
  prevSpeakingMouth?: MouthSpriteId | undefined;
  mouthBlend?: number | undefined;
  smoothRollRad: number;
  smoothShiftXNorm: number;
  smoothShiftYNorm: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Mengonversi gambar upload (Base Wajah, Sprite Mata, atau Sprite Mulut) menjadi Data URL WebP/PNG
 * transparan dengan resolusi ideal (maks 680px), dan otomatis membersihkan background solid
 * putih/hitam di luar tepi objek jika gambar aslinya masih memiliki latar belakang opaque.
 */
export async function compressModularLayerToDataUrl(
  src: string,
  layerType: 'base' | 'eyes' | 'mouths',
): Promise<string> {
  const img = await loadHtmlImage(src);
  const maxDim = 680;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(64, Math.round(img.width * scale));
  const h = Math.max(64, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Canvas 2D tidak tersedia.');
  }

  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  // Periksa sudut gambar apakah sudah transparan; jika masih solid (putih pada sprite atau hitam pada base),
  // jalankan Border Flood-Fill agar hanya latar luar yang hilang (bola mata & gigi tetap utuh).
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const tlIdx = 0;
  const tlAlpha = d[tlIdx + 3] ?? 0;
  const tlLum = ((d[tlIdx] ?? 0) + (d[tlIdx + 1] ?? 0) + (d[tlIdx + 2] ?? 0)) / 3;

  const needWhiteRemoval =
    (layerType === 'eyes' || layerType === 'mouths') && tlAlpha > 220 && tlLum > 225;
  const needBlackRemoval = layerType === 'base' && tlAlpha > 220 && tlLum < 16;

  if (needWhiteRemoval || needBlackRemoval) {
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const isBgPixel = (o: number) => {
      const r = d[o] ?? 0;
      const g = d[o + 1] ?? 0;
      const b = d[o + 2] ?? 0;
      const a = d[o + 3] ?? 0;
      if (a < 30) return true;
      if (needWhiteRemoval) {
        const minC = Math.min(r, g, b);
        const maxC = Math.max(r, g, b);
        return minC > 228 && maxC - minC < 26;
      }
      return Math.max(r, g, b) <= 14;
    };

    const seed = (px: number, py: number) => {
      const idx = py * w + px;
      if (!visited[idx] && isBgPixel(idx * 4)) {
        visited[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      seed(x, 0);
      seed(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      seed(0, y);
      seed(w - 1, y);
    }

    while (head < tail) {
      const idx = queue[head++] ?? 0;
      d[idx * 4 + 3] = 0;
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0) seed(x - 1, y);
      if (x < w - 1) seed(x + 1, y);
      if (y > 0) seed(x, y - 1);
      if (y < h - 1) seed(x, y + 1);
    }

    ctx.putImageData(imgData, 0, 0);
  }

  const webp = canvas.toDataURL('image/webp', 0.88);
  if (webp.startsWith('data:image/webp')) {
    return webp;
  }
  return canvas.toDataURL('image/png');
}

function imageToCleanCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const w = img.naturalWidth || img.width || 512;
  const h = img.naturalHeight || img.height || 512;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;
  ctx.drawImage(img, 0, 0, w, h);

  // Jika gambar belum transparan di sudutnya dan berlatar putih, bersihkan tepi putih otomatis
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const tlAlpha = d[3] ?? 0;
  const tlMin = Math.min(d[0] ?? 255, d[1] ?? 255, d[2] ?? 255);

  if (tlAlpha > 220 && tlMin > 230) {
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const isWhiteBg = (o: number) => {
      if ((d[o + 3] ?? 0) < 25) return true;
      const minC = Math.min(d[o] ?? 255, d[o + 1] ?? 255, d[o + 2] ?? 255);
      const maxC = Math.max(d[o] ?? 0, d[o + 1] ?? 0, d[o + 2] ?? 0);
      return minC > 228 && maxC - minC < 25;
    };

    const seed = (x: number, y: number) => {
      const idx = y * w + x;
      if (!visited[idx] && isWhiteBg(idx * 4)) {
        visited[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      seed(x, 0);
      seed(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      seed(0, y);
      seed(w - 1, y);
    }

    while (head < tail) {
      const idx = queue[head++] ?? 0;
      d[idx * 4 + 3] = 0;
      const x = idx % w;
      const y = (idx - x) / w;
      if (x > 0) seed(x - 1, y);
      if (x < w - 1) seed(x + 1, y);
      if (y > 0) seed(x, y - 1);
      if (y < h - 1) seed(x, y + 1);
    }

    ctx.putImageData(imgData, 0, 0);
  }

  return canvas;
}

function scanTightAlphaBox(
  data: Uint8ClampedArray,
  imgW: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  alphaThreshold = 24,
): SpriteBox | null {
  let minX = x1;
  let minY = y1;
  let maxX = x0;
  let maxY = y0;
  let found = false;

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const a = data[(y * imgW + x) * 4 + 3] ?? 0;
      if (a > alphaThreshold) {
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!found || maxX <= minX || maxY <= minY) return null;
  const pad = 4;
  const rx0 = Math.max(x0, minX - pad);
  const ry0 = Math.max(y0, minY - pad);
  const rx1 = Math.min(x1, maxX + pad + 1);
  const ry1 = Math.min(y1, maxY + pad + 1);
  return { x: rx0, y: ry0, w: rx1 - rx0, h: ry1 - ry0 };
}

const MODULAR_KIT_CACHE = new Map<string, ModularSpriteKit>();
const MODULAR_KIT_INFLIGHT = new Map<string, Promise<ModularSpriteKit>>();
const MAX_MODULAR_KIT_CACHE = 8;

/**
 * Mengindeks ke-5 baris ekspresi mata dan ke-7 sel bentuk mulut secara presisi otomatis
 * dari lembar sprite yang dimuat (baik preset HD bawaan maupun gambar upload custom user).
 * Hasilnya di-cache di memori agar perpindahan halaman/tab berlangsung instan tanpa re-decode.
 */
export async function loadModularSpriteKit(
  baseImageUrl: string,
  eyesSheetUrl: string,
  mouthsSheetUrl: string,
): Promise<ModularSpriteKit> {
  const cacheKey = `${baseImageUrl}::${eyesSheetUrl}::${mouthsSheetUrl}`;
  const cached = MODULAR_KIT_CACHE.get(cacheKey);
  if (cached) {
    return cached;
  }

  const inflight = MODULAR_KIT_INFLIGHT.get(cacheKey);
  if (inflight) {
    return inflight;
  }

  const promise = (async (): Promise<ModularSpriteKit> => {
    const [baseImg, eyesImg, mouthsImg] = await Promise.all([
      loadHtmlImage(baseImageUrl),
      loadHtmlImage(eyesSheetUrl),
      loadHtmlImage(mouthsSheetUrl),
    ]);

    const baseCanvas = document.createElement('canvas');
    baseCanvas.width = baseImg.naturalWidth || baseImg.width || 512;
    baseCanvas.height = baseImg.naturalHeight || baseImg.height || 512;
    const bCtx = baseCanvas.getContext('2d');
    if (bCtx) {
      bCtx.drawImage(baseImg, 0, 0, baseCanvas.width, baseCanvas.height);
    }

    const eyesCanvas = imageToCleanCanvas(eyesImg);
    const mouthsCanvas = imageToCleanCanvas(mouthsImg);

    // Slicing 5 baris mata (atas ke bawah)
    const ew = eyesCanvas.width;
    const eh = eyesCanvas.height;
    const eCtx = eyesCanvas.getContext('2d', { willReadFrequently: true });
    const eData = eCtx?.getImageData(0, 0, ew, eh).data;
    const eyeIds: EyeSpriteId[] = [
      'eyes_normal',
      'eyes_closed',
      'eyes_half_tease',
      'eyes_angry',
      'eyes_sad',
    ];

    const eyes = {} as Record<EyeSpriteId, SpriteBox>;
    const rowStep = eh / 5;
    for (let i = 0; i < 5; i++) {
      const ry0 = Math.floor(i * rowStep);
      const ry1 = Math.floor((i + 1) * rowStep);
      const detected = eData ? scanTightAlphaBox(eData, ew, 0, ry0, ew, ry1) : null;
      const eyeId = eyeIds[i];
      if (eyeId) {
        eyes[eyeId] = detected ?? { x: 0, y: ry0, w: ew, h: ry1 - ry0 };
      }
    }

    // Slicing 7 sel mulut:
    // Baris 1 (0..34%): [closed, smile_open]
    // Baris 2 (34..66%): [frown, wide_a]
    // Baris 3 (66..100%): [small_o, talk_mid, tongue_tease]
    const mw = mouthsCanvas.width;
    const mh = mouthsCanvas.height;
    const mCtx = mouthsCanvas.getContext('2d', { willReadFrequently: true });
    const mData = mCtx?.getImageData(0, 0, mw, mh).data;

    const mouthCells: Array<{
      id: MouthSpriteId;
      fx0: number;
      fy0: number;
      fx1: number;
      fy1: number;
    }> = [
      { id: 'mouth_closed', fx0: 0, fy0: 0, fx1: 0.5, fy1: 0.34 },
      { id: 'mouth_smile_open', fx0: 0.5, fy0: 0, fx1: 1, fy1: 0.34 },
      { id: 'mouth_frown', fx0: 0, fy0: 0.34, fx1: 0.5, fy1: 0.66 },
      { id: 'mouth_wide_a', fx0: 0.5, fy0: 0.34, fx1: 1, fy1: 0.66 },
      { id: 'mouth_small_o', fx0: 0, fy0: 0.66, fx1: 0.31, fy1: 1 },
      { id: 'mouth_talk_mid', fx0: 0.31, fy0: 0.66, fx1: 0.68, fy1: 1 },
      { id: 'mouth_tongue_tease', fx0: 0.68, fy0: 0.66, fx1: 1, fy1: 1 },
    ];

    const mouths = {} as Record<MouthSpriteId, SpriteBox>;
    for (const cell of mouthCells) {
      const x0 = Math.floor(cell.fx0 * mw);
      const y0 = Math.floor(cell.fy0 * mh);
      const x1 = Math.floor(cell.fx1 * mw);
      const y1 = Math.floor(cell.fy1 * mh);
      const detected = mData ? scanTightAlphaBox(mData, mw, x0, y0, x1, y1) : null;
      mouths[cell.id] = detected ?? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }

    const kit: ModularSpriteKit = {
      baseCanvas,
      eyesCanvas,
      mouthsCanvas,
      eyes,
      mouths,
    };

    if (MODULAR_KIT_CACHE.size >= MAX_MODULAR_KIT_CACHE) {
      const oldestKey = MODULAR_KIT_CACHE.keys().next().value;
      if (oldestKey) {
        MODULAR_KIT_CACHE.delete(oldestKey);
      }
    }
    MODULAR_KIT_CACHE.set(cacheKey, kit);
    return kit;
  })();

  MODULAR_KIT_INFLIGHT.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    MODULAR_KIT_INFLIGHT.delete(cacheKey);
  }
}

function getEyeSpriteForEmotion(emotion: AvatarEmotion): EyeSpriteId {
  switch (emotion) {
    case 'tease':
      return 'eyes_half_tease';
    case 'angry':
      return 'eyes_angry';
    case 'sad':
    case 'shy':
      return 'eyes_sad';
    default:
      return 'eyes_normal';
  }
}

function getRestingMouthForEmotion(emotion: AvatarEmotion): MouthSpriteId {
  switch (emotion) {
    case 'happy':
      return 'mouth_smile_open';
    case 'tease':
      return 'mouth_tongue_tease';
    case 'angry':
    case 'sad':
      return 'mouth_frown';
    case 'shy':
      return 'mouth_small_o';
    case 'shock':
      return 'mouth_wide_a';
    default:
      return 'mouth_closed';
  }
}

/**
 * Memilih sprite viseme mulut secara dinamis saat asisten berbicara
 * berdasarkan level bukaan suara (`mouthOpen`) + spektrum vokal (`waveBins`) + emosi aktif.
 */
export function getSpeakingMouthSprite(
  mouthOpen: number,
  emotion: AvatarEmotion,
  waveBins?: number[],
): MouthSpriteId {
  // Saat jeda antar suku kata atau konsonan bibir tertutup, tutup mulut secara alami
  // termasuk pada ekspresi senang/goda agar gerakan bicara terlihat hidup.
  if (mouthOpen < 0.14) {
    return emotion === 'angry' || emotion === 'sad' ? 'mouth_frown' : 'mouth_closed';
  }

  const lowBand =
    waveBins && waveBins.length >= 3
      ? ((waveBins[0] ?? 0) + (waveBins[1] ?? 0) + (waveBins[2] ?? 0)) / 3
      : 0.4;
  const highBand =
    waveBins && waveBins.length >= 10
      ? ((waveBins[6] ?? 0) + (waveBins[7] ?? 0) + (waveBins[8] ?? 0)) / 3
      : 0.35;

  if (mouthOpen >= 0.8) {
    return emotion === 'happy' && highBand > lowBand * 1.05 ? 'mouth_smile_open' : 'mouth_wide_a';
  }
  if (mouthOpen >= 0.44) {
    if (lowBand > highBand * 1.15 && emotion !== 'happy') {
      return 'mouth_small_o';
    }
    return emotion === 'happy' || emotion === 'tease' || highBand > lowBand * 1.18
      ? 'mouth_smile_open'
      : 'mouth_talk_mid';
  }
  if ((emotion === 'angry' || emotion === 'sad') && mouthOpen < 0.2) {
    return 'mouth_frown';
  }
  return 'mouth_talk_mid';
}

function computeBasePlacement(baseW: number, baseH: number, canvasW: number, canvasH: number) {
  const scale = Math.min(canvasW / baseW, canvasH / baseH);
  const dw = baseW * scale;
  const dh = baseH * scale;
  const dx = (canvasW - dw) * 0.5;
  const dy = (canvasH - dh) * 0.5;
  return { dx, dy, dw, dh };
}

/**
 * Menggambar wajah polos dengan Coupled Elastic Jaw Warping (rahang bawah & dagu ikut
 * turun lembut mengikuti bukaan mulut sprite sehingga terasa menyatu 100% bukan stiker tempelan).
 */
function drawBaseWithElasticChin(
  ctx: CanvasRenderingContext2D,
  baseCanvas: HTMLCanvasElement,
  rig: ModularAvatarRig,
  mouthOpen: number,
  emotion: AvatarEmotion,
  isSpeaking: boolean,
  canvasW: number,
  canvasH: number,
) {
  const placement = computeBasePlacement(baseCanvas.width, baseCanvas.height, canvasW, canvasH);

  // Hitung intensitas bukaan rahang agar dagu bawah ikut bergerak halus
  const restingOpen = isSpeaking ? 0 : emotion === 'shock' ? 0.45 : emotion === 'happy' ? 0.16 : 0;
  const effectiveOpen = Math.max(mouthOpen, restingOpen);

  if (effectiveOpen < 0.04) {
    ctx.drawImage(
      baseCanvas,
      0,
      0,
      baseCanvas.width,
      baseCanvas.height,
      placement.dx,
      placement.dy,
      placement.dw,
      placement.dh,
    );
    return;
  }

  // Gambar keseluruhan base dulu
  ctx.drawImage(
    baseCanvas,
    0,
    0,
    baseCanvas.width,
    baseCanvas.height,
    placement.dx,
    placement.dy,
    placement.dw,
    placement.dh,
  );

  // Deformasi pita kosinus halus pada dagu tepat di bawah area mulut
  const mx = rig.mouthX * canvasW;
  const my = rig.mouthY * canvasH;
  const halfW = rig.mouthScale * canvasW * 1.15;
  const chinSpan = canvasH * 0.095;
  const maxChinDrop = effectiveOpen * canvasH * 0.011;
  const colStep = Math.max(1.5, canvasW / 160);
  const numBands = 6;
  const bandDrops = [0.0, 0.55, 0.95, 1.0, 0.55, 0.15, 0.0];

  const srcScaleX = baseCanvas.width / placement.dw;
  const srcScaleY = baseCanvas.height / placement.dh;

  for (let dx = mx - halfW; dx < mx + halfW; dx += colStep) {
    const normX = (dx + colStep * 0.5 - mx) / halfW;
    const wx = 0.5 * (1 + Math.cos(clamp(normX, -1, 1) * Math.PI));
    if (wx <= 0.02) continue;

    const srcX = clamp((dx - placement.dx) * srcScaleX, 0, baseCanvas.width - 1);
    const srcW = Math.max(1, colStep * srcScaleX);

    for (let b = 0; b < numBands; b++) {
      const f0 = b / numBands;
      const f1 = (b + 1) / numBands;
      const dstY0Base = my + canvasH * 0.015 + chinSpan * f0;
      const dstY1Base = my + canvasH * 0.015 + chinSpan * f1;

      const srcY0 = clamp((dstY0Base - placement.dy) * srcScaleY, 0, baseCanvas.height - 1);
      const srcY1 = clamp((dstY1Base - placement.dy) * srcScaleY, srcY0 + 0.5, baseCanvas.height);

      const d0 = maxChinDrop * wx * (bandDrops[b] ?? 0);
      const d1 = maxChinDrop * wx * (bandDrops[b + 1] ?? 0);

      const outY0 = dstY0Base + d0;
      const outY1 = dstY1Base + d1;

      ctx.drawImage(
        baseCanvas,
        srcX,
        srcY0,
        srcW,
        srcY1 - srcY0,
        dx,
        outY0,
        colStep + 0.5,
        Math.max(0.5, outY1 - outY0 + 0.5),
      );
    }
  }
}

function drawDynamicBlush(
  ctx: CanvasRenderingContext2D,
  rig: ModularAvatarRig,
  blushLevel: number,
  width: number,
  height: number,
) {
  const intensity = clamp(blushLevel * rig.blushIntensity, 0, 1.4);
  if (intensity <= 0.05) return;

  const cheekY = (rig.eyeY + (rig.mouthY - rig.eyeY) * 0.56) * height;
  const cheekOffsetX = rig.eyeScale * width * 0.36;
  const cheekRx = rig.eyeScale * width * 0.24;
  const cheekRy = cheekRx * 0.62;
  const centerX = rig.eyeX * width;

  for (const dir of [-1, 1]) {
    const cx = centerX + dir * cheekOffsetX;
    const grad = ctx.createRadialGradient(cx, cheekY, cheekRx * 0.1, cx, cheekY, cheekRx);
    grad.addColorStop(0, `rgba(255, 105, 130, ${Math.min(0.42, intensity * 0.28)})`);
    grad.addColorStop(0.55, `rgba(255, 120, 145, ${Math.min(0.24, intensity * 0.16)})`);
    grad.addColorStop(1, 'rgba(255, 120, 145, 0)');

    ctx.save();
    ctx.translate(cx, cheekY);
    ctx.scale(1, cheekRy / cheekRx);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, cheekRx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawEyeSprite(
  ctx: CanvasRenderingContext2D,
  kit: ModularSpriteKit,
  eyeId: EyeSpriteId,
  rig: ModularAvatarRig,
  alpha: number,
  scaleMult: number,
  liftPx: number,
  width: number,
  height: number,
) {
  if (alpha <= 0.01) return;
  const box = kit.eyes[eyeId];
  const refBox = kit.eyes.eyes_normal;
  const pairTargetW = rig.eyeScale * width * scaleMult;
  const targetW = pairTargetW * (box.w / Math.max(1, refBox.w));
  const targetH = targetW * (box.h / Math.max(1, box.w));

  const cx = rig.eyeX * width;
  const cy = rig.eyeY * height + liftPx;

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    kit.eyesCanvas,
    box.x,
    box.y,
    box.w,
    box.h,
    cx - targetW * 0.5,
    cy - targetH * 0.5,
    targetW,
    targetH,
  );
  ctx.restore();
}

function getSmileCurveForEmotion(emotion: AvatarEmotion): number {
  switch (emotion) {
    case 'happy':
      return 1;
    case 'tease':
      return 0.45;
    case 'shy':
      return 0.3;
    default:
      return 0;
  }
}

function drawMouthSprite(
  ctx: CanvasRenderingContext2D,
  kit: ModularSpriteKit,
  mouthId: MouthSpriteId,
  rig: ModularAvatarRig,
  alpha: number,
  bounceScaleX: number,
  bounceScaleY: number,
  smileCurve: number,
  width: number,
  height: number,
) {
  if (alpha <= 0.01) return;
  const box = kit.mouths[mouthId];
  const refClosed = kit.mouths.mouth_closed;

  // Pertahankan rasio skala alami relatif terhadap mulut tertutup agar ukuran tidak melompat aneh
  const baseClosedW = rig.mouthScale * width;
  const baseClosedH = baseClosedW * (refClosed.h / Math.max(1, refClosed.w));
  const scaleFromRef = baseClosedW / Math.max(1, refClosed.w);

  const isCurvedSmileTarget =
    smileCurve > 0.05 && (mouthId === 'mouth_closed' || mouthId === 'mouth_talk_mid');
  const curveStrength = !isCurvedSmileTarget
    ? 0
    : mouthId === 'mouth_closed'
      ? smileCurve
      : smileCurve * 0.45;

  const targetW =
    box.w *
    scaleFromRef *
    bounceScaleX *
    (1 + (mouthId === 'mouth_closed' ? 0.12 * curveStrength : 0.05 * curveStrength));
  const rawTargetH = box.h * scaleFromRef * bounceScaleY;
  // Jaga proporsi bukaan vertikal agar sprite terbuka lebar tidak membesar berlebihan saat bicara
  const maxNaturalH =
    mouthId === 'mouth_wide_a'
      ? baseClosedW * 0.56
      : mouthId === 'mouth_smile_open' ||
          mouthId === 'mouth_small_o' ||
          mouthId === 'mouth_talk_mid'
        ? baseClosedW * 0.48
        : rawTargetH;
  const targetH = Math.min(rawTargetH, maxNaturalH);

  const cx = rig.mouthX * width;
  // Jangkar anatomi bibir atas: saat mulut terbuka lebar/bicara, bibir atas tetap sejajar di garis bibir,
  // sementara rahang bawah turun ke bawah secara alami!
  const upperLipAnchorY = rig.mouthY * height - baseClosedH * 0.45;
  const topY =
    mouthId === 'mouth_smile_open'
      ? upperLipAnchorY - targetH * 0.08
      : mouthId === 'mouth_frown'
        ? upperLipAnchorY + baseClosedH * 0.1
        : upperLipAnchorY;

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (curveStrength > 0.05) {
    // Lengkungan senyum manis: tengah bibir tetap lembut di posisi, ujung kiri-kanan terangkat ke atas
    const strips = Math.max(16, Math.round(targetW / 1.5));
    const srcStripW = box.w / strips;
    const dstStripW = targetW / strips;
    const dstLeft = cx - targetW * 0.5;
    const maxCornerLift = targetH * 0.34 * curveStrength;
    const centerDrop = targetH * 0.045 * curveStrength;

    for (let i = 0; i < strips; i++) {
      const u = ((i + 0.5) / strips) * 2 - 1; // -1..+1
      const yOffset = centerDrop - maxCornerLift * Math.pow(Math.abs(u), 1.85);
      const sx = box.x + i * srcStripW;
      const dx = dstLeft + i * dstStripW;
      ctx.drawImage(
        kit.mouthsCanvas,
        sx,
        box.y,
        srcStripW + 0.25,
        box.h,
        dx,
        topY + yOffset,
        dstStripW + 0.6,
        targetH,
      );
    }
  } else {
    ctx.drawImage(
      kit.mouthsCanvas,
      box.x,
      box.y,
      box.w,
      box.h,
      cx - targetW * 0.5,
      topY,
      targetW,
      targetH,
    );
  }
  ctx.restore();
}

/**
 * Merender Avatar Modular Live2D-style pada 60 FPS:
 * 1. Base Wajah Polos dengan Coupled Elastic Chin Warping
 * 2. Dynamic Cheek Blush bereaksi terhadap emosi (mesum/malu/senang)
 * 3. Sprite Mata 5-Ekspresi dengan 3-Frame Anime Blink + Cross-Fade Morphing
 * 4. Sprite Mulut 7-Viseme dengan Lip-Sync & Anatomical Upper-Lip Anchor
 * 5. Digabungkan lewat Offscreen Buffer ke 28-Band Cosine Elastic Neck Warping
 */
export function renderModularAvatarCanvas(
  ctx: CanvasRenderingContext2D,
  kit: ModularSpriteKit,
  rig: ModularAvatarRig,
  anim: ModularAnimState,
  width: number,
  height: number,
) {
  const {
    timeSec,
    mouthOpen,
    blink,
    emotion,
    prevEmotion,
    emotionBlend,
    blushLevel,
    isSpeaking,
    waveBins,
    smoothRollRad,
    smoothShiftXNorm,
    smoothShiftYNorm,
  } = anim;

  const motion = rig.motionIntensity;
  const headRollRad = smoothRollRad * motion;
  const headShiftX = smoothShiftXNorm * motion * width;
  const headShiftY = smoothShiftYNorm * motion * height;
  const shoulderBreathY = Math.sin(timeSec * 1.6 - 0.5) * 0.0022 * motion * height;

  const faceBuffer = getSharedFaceBuffer(width, height);
  const drawCtx = faceBuffer ? faceBuffer.ctx : ctx;

  drawCtx.setTransform(1, 0, 0, 1, 0, 0);
  drawCtx.clearRect(0, 0, width, height);

  // 1. Gambar base karakter + deformasi dagu elastis
  drawBaseWithElasticChin(
    drawCtx,
    kit.baseCanvas,
    rig,
    mouthOpen,
    emotion,
    isSpeaking,
    width,
    height,
  );

  // 2. Rona pipi dinamis
  drawDynamicBlush(drawCtx, rig, blushLevel, width, height);

  // 3. Sprite Mata + 3-Frame Genuine Blink + Transisi Antar Emosi Halus
  const activeEyeId = getEyeSpriteForEmotion(emotion);
  const prevEyeId = getEyeSpriteForEmotion(prevEmotion);
  const emotionEyeScale = emotion === 'shock' ? 1.06 : 1.0;
  const browBounceY =
    (isSpeaking ? -mouthOpen * height * 0.003 : 0) +
    (emotion === 'shock' ? -height * 0.004 : emotion === 'sad' ? height * 0.003 : 0);

  if (blink >= 0.62) {
    // Frame 3: Mata terpejam rapat
    drawEyeSprite(drawCtx, kit, 'eyes_closed', rig, 1, 1, browBounceY, width, height);
  } else if (blink >= 0.22) {
    // Frame 2: Mata setengah terpejam (in-between alami)
    drawEyeSprite(drawCtx, kit, 'eyes_half_tease', rig, 1, 1, browBounceY, width, height);
  } else {
    if (emotionBlend < 0.99 && prevEyeId !== activeEyeId) {
      drawEyeSprite(
        drawCtx,
        kit,
        prevEyeId,
        rig,
        1 - emotionBlend,
        emotionEyeScale,
        browBounceY,
        width,
        height,
      );
      drawEyeSprite(
        drawCtx,
        kit,
        activeEyeId,
        rig,
        emotionBlend,
        emotionEyeScale,
        browBounceY,
        width,
        height,
      );
    } else {
      drawEyeSprite(drawCtx, kit, activeEyeId, rig, 1, emotionEyeScale, browBounceY, width, height);
    }
  }

  // 4. Sprite Mulut (7 Viseme saat bicara dengan cross-fade mulus atau ekspresi mimik saat diam)
  const targetMouthId = isSpeaking
    ? (anim.speakingMouth ?? getSpeakingMouthSprite(mouthOpen, emotion, waveBins))
    : getRestingMouthForEmotion(emotion);
  const prevMouthId = isSpeaking
    ? (anim.prevSpeakingMouth ?? targetMouthId)
    : getRestingMouthForEmotion(prevEmotion);

  const speakSquashX = isSpeaking ? 1 + (0.45 - mouthOpen) * 0.04 : 1;
  const speakStretchY = isSpeaking ? 0.84 + Math.min(0.88, mouthOpen) * 0.18 : 1;
  const activeSmileCurve = getSmileCurveForEmotion(emotion);
  const prevSmileCurve = getSmileCurveForEmotion(prevEmotion);
  const speakingBlend = clamp(anim.mouthBlend ?? 1, 0, 1);

  if (isSpeaking && speakingBlend < 0.99 && prevMouthId !== targetMouthId) {
    drawMouthSprite(
      drawCtx,
      kit,
      prevMouthId,
      rig,
      1 - speakingBlend,
      speakSquashX,
      speakStretchY,
      activeSmileCurve,
      width,
      height,
    );
    drawMouthSprite(
      drawCtx,
      kit,
      targetMouthId,
      rig,
      speakingBlend,
      speakSquashX,
      speakStretchY,
      activeSmileCurve,
      width,
      height,
    );
  } else if (!isSpeaking && emotionBlend < 0.99 && prevMouthId !== targetMouthId) {
    drawMouthSprite(
      drawCtx,
      kit,
      prevMouthId,
      rig,
      1 - emotionBlend,
      speakSquashX,
      speakStretchY,
      prevSmileCurve,
      width,
      height,
    );
    drawMouthSprite(
      drawCtx,
      kit,
      targetMouthId,
      rig,
      emotionBlend,
      speakSquashX,
      speakStretchY,
      activeSmileCurve,
      width,
      height,
    );
  } else {
    drawMouthSprite(
      drawCtx,
      kit,
      targetMouthId,
      rig,
      1,
      speakSquashX,
      speakStretchY,
      activeSmileCurve,
      width,
      height,
    );
  }

  // 5. Terapkan 28-Band Cosine Elastic Neck Warping ke kanvas tampilan utama
  if (faceBuffer) {
    applyElasticNeckWarp(ctx, faceBuffer.canvas, {
      neckY: rig.neckY,
      mouthFloorY: (rig.mouthY + rig.mouthScale * 0.55) * height,
      headRollRad,
      headShiftX,
      headShiftY,
      shoulderBreathY,
      width,
      height,
    });
  }
}
