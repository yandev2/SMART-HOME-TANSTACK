import { useEffect, useRef, useState } from 'react';
import {
  type SampledFaceAppearance,
  analyzeFaceAppearance,
  renderAnimatedFaceCanvas,
} from './face-mesh-2d';
import {
  type ModularSpriteKit,
  type MouthSpriteId,
  getSpeakingMouthSprite,
  loadModularSpriteKit,
  renderModularAvatarCanvas,
} from './modular-avatar';
import type { AvatarEmotion, AvatarRig, ModularAvatarConfig } from '@repo/contracts';

interface MeshAvatarCanvasProps {
  imageDataUrl: string;
  rig: AvatarRig;
  modular?: ModularAvatarConfig | null | undefined;
  mouthLevel: number;
  isSpeaking: boolean;
  isListening?: boolean | undefined;
  isThinking?: boolean | undefined;
  emotion?: AvatarEmotion | undefined;
  waveBins?: number[] | undefined;
  className?: string | undefined;
}

function targetBlushForEmotion(emotion: AvatarEmotion): number {
  switch (emotion) {
    case 'shy':
      return 1.2;
    case 'tease':
      return 1.05;
    case 'happy':
      return 0.62;
    case 'sad':
      return 0.2;
    default:
      return 0.05;
  }
}

export default function MeshAvatarCanvas({
  imageDataUrl,
  rig,
  modular = null,
  mouthLevel,
  isSpeaking,
  isListening = false,
  isThinking = false,
  emotion = 'neutral',
  waveBins,
  className = '',
}: MeshAvatarCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const appearanceRef = useRef<SampledFaceAppearance | null>(null);
  const modularKitRef = useRef<ModularSpriteKit | null>(null);

  const [singleReady, setSingleReady] = useState(false);
  const [modularReady, setModularReady] = useState(false);

  const targetMouthRef = useRef(0);
  const smoothMouthRef = useRef(0);
  const smoothSpeakEnergyRef = useRef(0);
  const smoothRollRadRef = useRef(0);
  const smoothShiftXNormRef = useRef(0);
  const smoothShiftYNormRef = useRef(0);
  const smoothBlushRef = useRef(0.05);

  const emotionRef = useRef<AvatarEmotion>(emotion);
  const prevEmotionRef = useRef<AvatarEmotion>(emotion);
  const emotionBlendRef = useRef(1);
  const speakingMouthRef = useRef<MouthSpriteId>('mouth_closed');
  const prevSpeakingMouthRef = useRef<MouthSpriteId>('mouth_closed');
  const mouthBlendRef = useRef(1);
  const waveBinsRef = useRef<number[] | undefined>(waveBins);

  const isSpeakingRef = useRef(isSpeaking);
  const isListeningRef = useRef(isListening);
  const isThinkingRef = useRef(isThinking);
  const rigRef = useRef(rig);
  const modularRigRef = useRef(modular?.rig ?? null);

  useEffect(() => {
    targetMouthRef.current = Math.min(1, Math.max(0, mouthLevel));
  }, [mouthLevel]);

  useEffect(() => {
    waveBinsRef.current = waveBins;
  }, [waveBins]);

  useEffect(() => {
    if (emotion !== emotionRef.current) {
      prevEmotionRef.current = emotionRef.current;
      emotionRef.current = emotion;
      emotionBlendRef.current = 0;
    }
  }, [emotion]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    isListeningRef.current = isListening;
  }, [isListening]);

  useEffect(() => {
    isThinkingRef.current = isThinking;
  }, [isThinking]);

  useEffect(() => {
    rigRef.current = rig;
    if (imgRef.current && singleReady) {
      appearanceRef.current = analyzeFaceAppearance(imgRef.current, rig);
    }
  }, [rig, singleReady]);

  useEffect(() => {
    modularRigRef.current = modular?.rig ?? null;
  }, [modular]);

  const isModular = Boolean(
    modular?.baseImageUrl && modular?.eyesSheetUrl && modular?.mouthsSheetUrl,
  );
  const baseSrc = modular?.baseImageUrl ?? '';
  const eyesSrc = modular?.eyesSheetUrl ?? '';
  const mouthsSrc = modular?.mouthsSheetUrl ?? '';

  // Muat gambar tunggal bila mode single
  useEffect(() => {
    if (isModular) {
      setSingleReady(false);
      return;
    }
    let active = true;
    setSingleReady(false);
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      imgRef.current = img;
      appearanceRef.current = analyzeFaceAppearance(img, rigRef.current);
      setSingleReady(true);
    };
    img.onerror = () => {
      if (!active) return;
      imgRef.current = null;
      appearanceRef.current = null;
      setSingleReady(false);
    };
    img.src = imageDataUrl;
    return () => {
      active = false;
    };
  }, [imageDataUrl, isModular]);

  // Muat sprite kit 3-layer (Base + 5 Mata + 7 Mulut) bila mode modular
  useEffect(() => {
    if (!isModular) {
      modularKitRef.current = null;
      setModularReady(false);
      return;
    }
    let active = true;
    setModularReady(false);
    loadModularSpriteKit(baseSrc, eyesSrc, mouthsSrc)
      .then((kit) => {
        if (!active) return;
        modularKitRef.current = kit;
        setModularReady(true);
      })
      .catch(() => {
        if (!active) return;
        modularKitRef.current = null;
        setModularReady(false);
      });
    return () => {
      active = false;
    };
  }, [isModular, baseSrc, eyesSrc, mouthsSrc]);

  const activeReady = isModular ? modularReady : singleReady;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeReady) return;
    if (!isModular && (!imgRef.current || !appearanceRef.current)) return;
    if (isModular && (!modularKitRef.current || !modularRigRef.current)) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const syncCanvasResolution = () => {
      const rectSize = Math.max(40, Math.round(canvas.clientWidth || 240));
      const renderSize = Math.min(720, Math.round(rectSize * dpr));
      if (canvas.width !== renderSize || canvas.height !== renderSize) {
        canvas.width = renderSize;
        canvas.height = renderSize;
      }
    };
    syncCanvasResolution();

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => syncCanvasResolution())
        : null;
    resizeObserver?.observe(canvas);

    if (prefersReducedMotion) {
      if (isModular && modularKitRef.current && modularRigRef.current) {
        renderModularAvatarCanvas(
          ctx,
          modularKitRef.current,
          modularRigRef.current,
          {
            timeSec: 0,
            mouthOpen: 0,
            blink: 0,
            emotion: emotionRef.current,
            prevEmotion: emotionRef.current,
            emotionBlend: 1,
            blushLevel: targetBlushForEmotion(emotionRef.current),
            isSpeaking: false,
            isListening: false,
            isThinking: false,
            smoothRollRad: 0,
            smoothShiftXNorm: 0,
            smoothShiftYNorm: 0,
          },
          canvas.width,
          canvas.height,
        );
      } else if (imgRef.current && appearanceRef.current) {
        renderAnimatedFaceCanvas(
          ctx,
          imgRef.current,
          rigRef.current,
          appearanceRef.current,
          {
            timeSec: 0,
            mouthOpen: 0,
            blink: 0,
            isSpeaking: false,
            isListening: false,
            isThinking: false,
          },
          canvas.width,
          canvas.height,
        );
      }
      return () => {
        resizeObserver?.disconnect();
      };
    }

    let rafId = 0;
    const startMs = performance.now();
    let prevFrameMs = startMs;
    let nextBlinkMs = startMs + 1600 + Math.random() * 2400;
    let blinkStartMs = 0;

    const loop = (nowMs: number) => {
      if (canvas.clientWidth === 0 || canvas.clientHeight === 0 || document.hidden) {
        prevFrameMs = nowMs;
        rafId = requestAnimationFrame(loop);
        return;
      }

      const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - prevFrameMs) / 1000));
      prevFrameMs = nowMs;
      const timeSec = (nowMs - startMs) / 1000;

      const target = targetMouthRef.current;
      const mouthAlpha = target > smoothMouthRef.current ? 0.42 : 0.24;
      smoothMouthRef.current += (target - smoothMouthRef.current) * mouthAlpha;

      // Blend progresif transisi ekspresi (~140ms) agar pergantian mimik mata & bibir mulus
      if (emotionBlendRef.current < 1) {
        emotionBlendRef.current = Math.min(1, emotionBlendRef.current + dtSec * 7.2);
      }

      const activeEmotion = emotionRef.current;
      const modulatedMouth = isSpeakingRef.current
        ? Math.min(
            0.88,
            Math.max(
              0,
              smoothMouthRef.current +
                Math.sin(timeSec * 13.5) * 0.025 * Math.min(1, smoothMouthRef.current * 2),
            ),
          )
        : smoothMouthRef.current;

      if (isSpeakingRef.current) {
        const nextViseme = getSpeakingMouthSprite(
          modulatedMouth,
          activeEmotion,
          waveBinsRef.current,
        );
        if (nextViseme !== speakingMouthRef.current) {
          prevSpeakingMouthRef.current = speakingMouthRef.current;
          speakingMouthRef.current = nextViseme;
          mouthBlendRef.current = 0;
        } else if (mouthBlendRef.current < 1) {
          mouthBlendRef.current = Math.min(1, mouthBlendRef.current + dtSec * 14);
        }
      } else {
        speakingMouthRef.current = 'mouth_closed';
        prevSpeakingMouthRef.current = 'mouth_closed';
        mouthBlendRef.current = 1;
      }
      const blushTarget = targetBlushForEmotion(activeEmotion);
      smoothBlushRef.current += (blushTarget - smoothBlushRef.current) * 0.08;

      const speakTarget = isSpeakingRef.current
        ? Math.min(1, 0.25 + smoothMouthRef.current * 0.85)
        : 0;
      const energyAlpha = speakTarget > smoothSpeakEnergyRef.current ? 0.14 : 0.08;
      smoothSpeakEnergyRef.current += (speakTarget - smoothSpeakEnergyRef.current) * energyAlpha;

      const speakEnergy = smoothSpeakEnergyRef.current;
      const idleSway = Math.sin(timeSec * 1.1) * 0.0085;
      const speakTilt = Math.sin(timeSec * 2.4) * (0.011 + speakEnergy * 0.014) * speakEnergy;
      const poseTilt = isListeningRef.current
        ? 0.02
        : isThinkingRef.current
          ? -0.014
          : activeEmotion === 'tease' || activeEmotion === 'shy'
            ? 0.024
            : activeEmotion === 'happy'
              ? 0.014 + Math.sin(timeSec * 2.6) * 0.008
              : activeEmotion === 'angry'
                ? -0.016
                : 0;

      const emotionPitchOffset =
        activeEmotion === 'sad' || activeEmotion === 'shy'
          ? 0.007
          : activeEmotion === 'shock'
            ? -0.005
            : activeEmotion === 'happy'
              ? -0.0025
              : 0;

      const targetRollRad = idleSway + speakTilt + poseTilt;
      const targetShiftXNorm =
        Math.sin(timeSec * 0.72) * 0.0022 + Math.sin(timeSec * 2.7) * 0.0032 * speakEnergy;
      const targetShiftYNorm =
        emotionPitchOffset +
        Math.sin(timeSec * 1.55) * 0.0022 +
        Math.sin(timeSec * 5.2) * (0.004 + smoothMouthRef.current * 0.008) * speakEnergy;

      smoothRollRadRef.current += (targetRollRad - smoothRollRadRef.current) * 0.12;
      smoothShiftXNormRef.current += (targetShiftXNorm - smoothShiftXNormRef.current) * 0.12;
      smoothShiftYNormRef.current += (targetShiftYNorm - smoothShiftYNormRef.current) * 0.14;

      let blink = 0;
      if (blinkStartMs === 0 && nowMs >= nextBlinkMs) {
        blinkStartMs = nowMs;
      }
      if (blinkStartMs > 0) {
        const elapsed = nowMs - blinkStartMs;
        const duration = 180;
        if (elapsed >= duration) {
          blinkStartMs = 0;
          const isDouble = Math.random() < 0.18;
          nextBlinkMs = nowMs + (isDouble ? 240 : 2500 + Math.random() * 2800);
        } else {
          blink = Math.sin((elapsed / duration) * Math.PI);
        }
      }

      if (isModular && modularKitRef.current && modularRigRef.current) {
        renderModularAvatarCanvas(
          ctx,
          modularKitRef.current,
          modularRigRef.current,
          {
            timeSec,
            mouthOpen: modulatedMouth,
            blink,
            emotion: activeEmotion,
            prevEmotion: prevEmotionRef.current,
            emotionBlend: emotionBlendRef.current,
            blushLevel: smoothBlushRef.current,
            isSpeaking: isSpeakingRef.current,
            isListening: isListeningRef.current,
            isThinking: isThinkingRef.current,
            waveBins: waveBinsRef.current,
            speakingMouth: speakingMouthRef.current,
            prevSpeakingMouth: prevSpeakingMouthRef.current,
            mouthBlend: mouthBlendRef.current,
            smoothRollRad: smoothRollRadRef.current,
            smoothShiftXNorm: smoothShiftXNormRef.current,
            smoothShiftYNorm: smoothShiftYNormRef.current,
          },
          canvas.width,
          canvas.height,
        );
      } else if (imgRef.current && appearanceRef.current) {
        renderAnimatedFaceCanvas(
          ctx,
          imgRef.current,
          rigRef.current,
          appearanceRef.current,
          {
            timeSec,
            mouthOpen: modulatedMouth,
            blink,
            isSpeaking: isSpeakingRef.current,
            isListening: isListeningRef.current,
            isThinking: isThinkingRef.current,
            smoothRollRad: smoothRollRadRef.current,
            smoothShiftXNorm: smoothShiftXNormRef.current,
            smoothShiftYNorm: smoothShiftYNormRef.current,
          },
          canvas.width,
          canvas.height,
        );
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
    };
  }, [activeReady, isModular, rig, modular]);

  return (
    <canvas ref={canvasRef} aria-hidden="true" className={`block h-full w-full ${className}`} />
  );
}
