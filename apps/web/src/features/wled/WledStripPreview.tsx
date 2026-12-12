import { useEffect, useRef } from 'react';
import { hexToRgb } from '@repo/contracts';
import type { WledEffect } from '@repo/contracts';

interface WledStripPreviewProps {
  isOn: boolean;
  colorHex: string;
  brightness: number;
  effect: WledEffect;
  speed: number;
  smoothness: number;
}

const PREVIEW_LEDS = 20;

function wheelColorSmooth(pos: number, smNorm: number): [number, number, number] {
  const wrapPos = ((pos % 256) + 256) % 256;
  const p = 255 - wrapPos;
  let lr = 0;
  let lg = 0;
  let lb = 0;
  if (p < 85) {
    lr = 255 - p * 3;
    lb = p * 3;
  } else if (p < 170) {
    const q = p - 85;
    lg = q * 3;
    lb = 255 - q * 3;
  } else {
    const q = p - 170;
    lr = q * 3;
    lg = 255 - q * 3;
  }

  // Kurva kosinus fase kontinyu untuk gradien pelangi ultra-mulus tanpa patah di R/G/B
  const rad = (wrapPos / 256) * Math.PI * 2;
  const cr = 127.5 + 127.5 * Math.cos(rad);
  const cg = 127.5 + 127.5 * Math.cos(rad - (Math.PI * 2) / 3);
  const cb = 127.5 + 127.5 * Math.cos(rad - (Math.PI * 4) / 3);

  return [
    lr * (1 - smNorm) + cr * smNorm,
    lg * (1 - smNorm) + cg * smNorm,
    lb * (1 - smNorm) + cb * smNorm,
  ];
}

export default function WledStripPreview({
  isOn,
  colorHex,
  brightness,
  effect,
  speed,
  smoothness,
}: WledStripPreviewProps) {
  const dotRefs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const dots = dotRefs.current;
    const { r: baseR, g: baseG, b: baseB } = hexToRgb(colorHex);
    const briScale = isOn ? Math.max(0.22, brightness / 255) : 0;
    const smNorm = Math.min(1, Math.max(0, smoothness / 255));

    const paintDot = (idx: number, r: number, g: number, b: number, intensity = 1) => {
      const el = dots[idx];
      if (!el) return;
      if (!isOn || intensity <= 0.01) {
        el.style.backgroundColor = 'rgba(30, 41, 59, 0.7)';
        el.style.boxShadow = 'none';
        return;
      }
      const alpha = Math.min(1, Math.max(0.08, intensity * briScale));
      const rr = Math.min(255, Math.round(r));
      const gg = Math.min(255, Math.round(g));
      const bb = Math.min(255, Math.round(b));
      el.style.backgroundColor = `rgba(${rr}, ${gg}, ${bb}, ${alpha.toFixed(2)})`;
      el.style.boxShadow =
        alpha > 0.35 ? `0 0 8px rgba(${rr}, ${gg}, ${bb}, ${(alpha * 0.75).toFixed(2)})` : 'none';
    };

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!isOn || effect === 'solid' || reducedMotion) {
      const cycles = 1.5 - smNorm * 1.05;
      for (let i = 0; i < PREVIEW_LEDS; i++) {
        if (effect === 'rainbow' && isOn) {
          const [wr, wg, wb] = wheelColorSmooth((i / PREVIEW_LEDS) * 256 * cycles, smNorm);
          paintDot(i, wr, wg, wb, 1);
        } else if (effect === 'gradient' && isOn) {
          const t = 0.5 + 0.5 * Math.sin((i / PREVIEW_LEDS) * Math.PI * 2 * cycles);
          paintDot(
            i,
            baseR * (1 - t) + baseB * t,
            baseG * (1 - t) + baseR * t,
            baseB * (1 - t) + baseG * t,
            1,
          );
        } else if (effect === 'fire' && isOn) {
          paintDot(i, 255, 95 + (i % 4) * 30, i % 3 === 0 ? 35 : 0, 0.9);
        } else {
          paintDot(i, baseR, baseG, baseB, isOn ? 1 : 0);
        }
      }
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const spdNorm = Math.min(1, Math.max(0, speed / 255));
    const meteorTail = new Float32Array(PREVIEW_LEDS);
    const sparkleLvl = new Float32Array(PREVIEW_LEDS);
    let lastTime = start;

    const tick = (now: number) => {
      const dt = Math.min(0.08, Math.max(0.001, (now - lastTime) / 1000));
      const elapsed = (now - start) / 1000;
      lastTime = now;

      if (effect === 'breathe') {
        const minFloor = 0.08 + (1 - smNorm) * 0.16;
        const rawWave = 0.5 - 0.5 * Math.cos(elapsed * (1.2 + spdNorm * 4.2));
        const pulse = minFloor + (1 - minFloor) * Math.pow(rawWave, 1 + smNorm * 0.65);
        for (let i = 0; i < PREVIEW_LEDS; i++) {
          paintDot(i, baseR, baseG, baseB, pulse);
        }
      } else if (effect === 'rainbow') {
        const offset = elapsed * (20 + spdNorm * 135);
        const cycles = 1.5 - smNorm * 1.05;
        for (let i = 0; i < PREVIEW_LEDS; i++) {
          const [wr, wg, wb] = wheelColorSmooth((i / PREVIEW_LEDS) * 256 * cycles + offset, smNorm);
          paintDot(i, wr, wg, wb, 1);
        }
      } else if (effect === 'gradient') {
        const shift = elapsed * (0.7 + spdNorm * 3.8);
        const cycles = 1.5 - smNorm * 1.05;
        for (let i = 0; i < PREVIEW_LEDS; i++) {
          const t = 0.5 + 0.5 * Math.sin(shift + (i / PREVIEW_LEDS) * Math.PI * 2 * cycles);
          paintDot(
            i,
            baseR * (1 - t) + baseB * t,
            baseG * (1 - t) + baseR * t,
            baseB * (1 - t) + baseG * t,
            1,
          );
        }
      } else if (effect === 'chase') {
        const period = 4.5 + smNorm * 2.5;
        const width = 1.4 + smNorm * 2.2;
        const pos = (elapsed * (1.4 + spdNorm * 9)) % period;
        for (let i = 0; i < PREVIEW_LEDS; i++) {
          const d = (((i - pos) % period) + period) % period;
          const v = d < width ? 0.14 + 0.86 * (0.5 + 0.5 * Math.cos((d / width) * Math.PI)) : 0.14;
          paintDot(i, baseR, baseG, baseB, v);
        }
      } else if (effect === 'meteor') {
        const decay = Math.exp(-dt * (4.8 - smNorm * 3.1 + spdNorm * 3.2));
        for (let i = 0; i < PREVIEW_LEDS; i++) meteorTail[i] = (meteorTail[i] ?? 0) * decay;
        const head = (elapsed * (3 + spdNorm * 16)) % PREVIEW_LEDS;
        const i0 = Math.floor(head) % PREVIEW_LEDS;
        const i1 = (i0 + 1) % PREVIEW_LEDS;
        const frac = head - Math.floor(head);
        meteorTail[i0] = Math.max(meteorTail[i0] ?? 0, 1 - frac * 0.4);
        meteorTail[i1] = Math.max(meteorTail[i1] ?? 0, 0.3 + frac * 0.7);
        for (let i = 0; i < PREVIEW_LEDS; i++) {
          paintDot(i, baseR, baseG, baseB, Math.max(0.06, meteorTail[i] ?? 0));
        }
      } else if (effect === 'sparkle') {
        const decay = dt * (1.8 - smNorm * 0.95 + spdNorm * 2.8);
        for (let i = 0; i < PREVIEW_LEDS; i++) {
          sparkleLvl[i] = Math.max(0, (sparkleLvl[i] ?? 0) - decay);
          if (Math.random() < dt * (2.5 + spdNorm * 8)) {
            sparkleLvl[i] = 1;
          }
          const t = sparkleLvl[i] ?? 0;
          paintDot(
            i,
            baseR + (255 - baseR) * t * 0.55,
            baseG + (255 - baseG) * t * 0.55,
            baseB + (255 - baseB) * t * 0.55,
            0.22 + 0.78 * t,
          );
        }
      } else if (effect === 'fire') {
        for (let i = 0; i < PREVIEW_LEDS; i++) {
          const flicker =
            0.55 +
            0.45 *
              Math.sin(elapsed * (6 + spdNorm * 12) + i * (1.37 - smNorm * 0.6)) *
              Math.cos(elapsed * 4.3 - i * (0.8 - smNorm * 0.35));
          const heat = Math.min(1, Math.max(0.15, flicker));
          paintDot(i, 255, 65 + heat * 145, heat > 0.8 ? 60 : 0, heat);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isOn, colorHex, brightness, effect, speed, smoothness]);

  return (
    <div
      aria-hidden="true"
      className="flex items-center justify-between gap-1 rounded-full border border-white/10 bg-slate-950/90 px-2.5 py-1.5"
    >
      {Array.from({ length: PREVIEW_LEDS }).map((_, idx) => (
        <span
          key={idx}
          ref={(el) => {
            dotRefs.current[idx] = el;
          }}
          className="h-2 flex-1 rounded-full transition-colors duration-75"
        />
      ))}
    </div>
  );
}
