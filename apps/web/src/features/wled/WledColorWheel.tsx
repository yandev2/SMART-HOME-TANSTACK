import { useEffect, useRef, useState } from 'react';
import { hexToRgb } from '@repo/contracts';

interface WledColorWheelProps {
  colorHex: string;
  disabled?: boolean;
  onChange: (nextHex: string, commitImmediate: boolean) => void;
}

interface HsvColor {
  h: number; // 0..360
  s: number; // 0..1
  v: number; // 0..1
}

function rgbToHsv(r: number, g: number, b: number): HsvColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hh < 60) {
    rp = c;
    gp = x;
  } else if (hh < 120) {
    rp = x;
    gp = c;
  } else if (hh < 180) {
    gp = c;
    bp = x;
  } else if (hh < 240) {
    gp = x;
    bp = c;
  } else if (hh < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }

  return {
    r: Math.round((rp + m) * 255),
    g: Math.round((gp + m) * 255),
    b: Math.round((bp + m) * 255),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.min(255, Math.max(0, Math.round(n)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// Bijeksi lingkaran unit (nx, ny) -> (S, V) pada cakram tengah
function discToSv(nx: number, ny: number): { s: number; v: number } {
  const d = Math.hypot(nx, ny);
  if (d === 0) return { s: 0.5, v: 0.5 };
  const clampedD = Math.min(1, d);
  const cx = (nx / d) * clampedD;
  const cy = (ny / d) * clampedD;
  const maxAxis = Math.max(Math.abs(cx), Math.abs(cy));
  if (maxAxis === 0) return { s: 0.5, v: 0.5 };
  const u = cx * (clampedD / maxAxis); // -1 (putih) .. +1 (warna penuh)
  const w = cy * (clampedD / maxAxis); // -1 (terang) .. +1 (gelap)
  return {
    s: Math.min(1, Math.max(0, (u + 1) / 2)),
    v: Math.min(1, Math.max(0, (1 - w) / 2)),
  };
}

// Bijeksi balik (S, V) -> posisi (nx, ny) di cakram unit
function svToDisc(s: number, v: number): { nx: number; ny: number } {
  const u = Math.min(1, Math.max(0, s)) * 2 - 1;
  const w = 1 - Math.min(1, Math.max(0, v)) * 2;
  const m = Math.max(Math.abs(u), Math.abs(w));
  if (m === 0) return { nx: 0, ny: 0 };
  const len = Math.hypot(u, w);
  return {
    nx: u * (m / len),
    ny: w * (m / len),
  };
}

const DISC_RADIUS_RATIO = 0.67; // Cakram tengah 67% dari jari-jari total
const RING_CENTER_RATIO = 0.8925; // Cincin hue berada di 80%..98.5% (tengah 89.25%)

export default function WledColorWheel({
  colorHex,
  disabled = false,
  onChange,
}: WledColorWheelProps) {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragModeRef = useRef<'ring' | 'disc' | null>(null);

  const parsedRgb = hexToRgb(colorHex);
  const parsedHsv = rgbToHsv(parsedRgb.r, parsedRgb.g, parsedRgb.b);

  // Simpan Hue lokal agar menggeser cakram ke putih/hitam tidak mereset cincin Hue ke 0Â° (Merah)
  const [hsv, setHsv] = useState<HsvColor>(parsedHsv);
  const lastEmittedHexRef = useRef<string>(colorHex.toUpperCase());

  useEffect(() => {
    const upper = colorHex.toUpperCase();
    if (upper === lastEmittedHexRef.current) return;
    lastEmittedHexRef.current = upper;
    const rgb = hexToRgb(upper);
    const next = rgbToHsv(rgb.r, rgb.g, rgb.b);
    setHsv((prev) => ({
      h: next.s < 0.02 || next.v < 0.02 ? prev.h : next.h,
      s: next.s,
      v: next.v,
    }));
  }, [colorHex]);

  // Render gradien cakram SV yang presisi 1:1 dengan posisi thumb
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const half = size / 2;
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y++) {
      const ny = (y - half) / half;
      for (let x = 0; x < size; x++) {
        const nx = (x - half) / half;
        const idx = (y * size + x) * 4;
        if (nx * nx + ny * ny > 1.03) {
          data[idx + 3] = 0;
          continue;
        }
        const { s, v } = discToSv(nx, ny);
        const { r, g, b } = hsvToRgb(hsv.h, s, v);
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
  }, [hsv.h]);

  function commitHsv(next: HsvColor, commitImmediate: boolean) {
    setHsv(next);
    const { r, g, b } = hsvToRgb(next.h, next.s, next.v);
    const nextHex = rgbToHex(r, g, b);
    lastEmittedHexRef.current = nextHex;
    onChange(nextHex, commitImmediate);
  }

  function updateFromPointer(
    clientX: number,
    clientY: number,
    mode: 'ring' | 'disc',
    commitImmediate: boolean,
  ) {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2;
    if (radius <= 0) return;

    const dx = clientX - cx;
    const dy = clientY - cy;

    if (mode === 'ring') {
      let deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
      if (deg < 0) deg += 360;
      const next: HsvColor = {
        h: deg,
        // Jika sebelumnya putih/gelap total, bantu beri kejenuhan agar warna cincin langsung terasa
        s: hsv.s < 0.08 ? 0.85 : hsv.s,
        v: hsv.v < 0.12 ? 1 : hsv.v,
      };
      commitHsv(next, commitImmediate);
    } else {
      const discRadius = radius * DISC_RADIUS_RATIO;
      const nx = dx / discRadius;
      const ny = dy / discRadius;
      const { s, v } = discToSv(nx, ny);
      commitHsv({ h: hsv.h, s, v }, commitImmediate);
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const distRatio = Math.hypot(dx, dy) / (rect.width / 2);

    const mode: 'ring' | 'disc' = distRatio > 0.74 ? 'ring' : 'disc';
    dragModeRef.current = mode;
    el.setPointerCapture(e.pointerId);
    updateFromPointer(e.clientX, e.clientY, mode, false);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const mode = dragModeRef.current;
    if (!mode || disabled) return;
    updateFromPointer(e.clientX, e.clientY, mode, false);
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const mode = dragModeRef.current;
    if (!mode) return;
    dragModeRef.current = null;
    if (wheelRef.current?.hasPointerCapture(e.pointerId)) {
      wheelRef.current.releasePointerCapture(e.pointerId);
    }
    updateFromPointer(e.clientX, e.clientY, mode, true);
  }

  // Posisi thumb cincin hue (dalam % dari kotak wheelRef)
  const hueRad = (hsv.h * Math.PI) / 180;
  const ringThumbX = 50 + Math.sin(hueRad) * (RING_CENTER_RATIO * 50);
  const ringThumbY = 50 - Math.cos(hueRad) * (RING_CENTER_RATIO * 50);
  const pureHueRgb = hsvToRgb(hsv.h, 1, 1);
  const pureHueHex = rgbToHex(pureHueRgb.r, pureHueRgb.g, pureHueRgb.b);

  // Posisi thumb cakram SV (dalam % dari cakram tengah)
  const { nx, ny } = svToDisc(hsv.s, hsv.v);
  const discThumbX = 50 + nx * 50;
  const discThumbY = 50 + ny * 50;

  return (
    <div className="flex w-full flex-col items-center">
      <div
        ref={wheelRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative h-[228px] w-[228px] shrink-0 aspect-square select-none touch-none sm:h-[252px] sm:w-[252px] ${
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-crosshair'
        }`}
      >
        {/* Cincin Spektrum Hue Luar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            background:
              'conic-gradient(from 0deg, #ff0000 0deg, #ffff00 60deg, #00ff00 120deg, #00ffff 180deg, #0000ff 240deg, #ff00ff 300deg, #ff0000 360deg)',
            WebkitMaskImage:
              'radial-gradient(circle closest-side, transparent 79%, #000 80%, #000 98.5%, transparent 99.5%)',
            maskImage:
              'radial-gradient(circle closest-side, transparent 79%, #000 80%, #000 98.5%, transparent 99.5%)',
          }}
        />

        {/* Cakram Saturation / Tone di Tengah */}
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-white/15 shadow-[inset_0_0_24px_rgba(0,0,0,0.45)]"
          style={{
            width: `${DISC_RADIUS_RATIO * 100}%`,
            height: `${DISC_RADIUS_RATIO * 100}%`,
          }}
        >
          <canvas
            ref={canvasRef}
            width={180}
            height={180}
            aria-hidden="true"
            className="h-full w-full rounded-full"
          />

          {/* Handle / Thumb Cakram Tengah */}
          <button
            type="button"
            aria-label={`Atur kejenuhan ${Math.round(hsv.s * 100)}% dan kecerahan warna ${Math.round(hsv.v * 100)}%`}
            onKeyDown={(e) => {
              const step = 0.08;
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                commitHsv({ ...hsv, s: Math.min(1, hsv.s + step) }, true);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                commitHsv({ ...hsv, s: Math.max(0, hsv.s - step) }, true);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                commitHsv({ ...hsv, v: Math.min(1, hsv.v + step) }, true);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                commitHsv({ ...hsv, v: Math.max(0.05, hsv.v - step) }, true);
              }
            }}
            className="pointer-events-auto absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-white shadow-[0_2px_10px_rgba(0,0,0,0.65)] transition-[transform] duration-75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            style={{
              left: `${discThumbX}%`,
              top: `${discThumbY}%`,
              backgroundColor: colorHex,
            }}
          />
        </div>

        {/* Handle / Thumb Cincin Hue Luar */}
        <button
          type="button"
          aria-label={`Geser spektrum warna (${Math.round(hsv.h)} derajat)`}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
              e.preventDefault();
              commitHsv({ ...hsv, h: (hsv.h + 8) % 360 }, true);
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
              e.preventDefault();
              commitHsv({ ...hsv, h: (hsv.h + 352) % 360 }, true);
            }
          }}
          className="absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-white shadow-[0_2px_10px_rgba(0,0,0,0.7)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          style={{
            left: `${ringThumbX}%`,
            top: `${ringThumbY}%`,
            backgroundColor: pureHueHex,
          }}
        />
      </div>
    </div>
  );
}
