import { resolveApiUrl } from './api-client';

export interface VoicePlaybackCallbacks {
  readonly onAnalyser?: (analyser: AnalyserNode | null) => void;
  readonly onStart?: () => void;
  readonly onEnd?: () => void;
  readonly onError?: (message: string) => void;
}

class GeminiVoicePlayer {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private abortController: AbortController | null = null;
  private activeRunId = 0;
  private callbacks: VoicePlaybackCallbacks = {};

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioContext();
      this.analyser = null;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.analyser) {
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.68;
      this.analyser.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  private buildAudioChain(
    ctx: AudioContext,
    analyser: AnalyserNode,
    options: { warmEq: boolean; pitch: number },
  ): AudioNode {
    const nodes: AudioNode[] = [];

    // Bentuk warna nada vokal (timbre/formant) agar slider Arah Nada terdengar konsisten
    if (Math.abs(options.pitch) >= 1) {
      if (options.pitch > 0) {
        const brightFilter = ctx.createBiquadFilter();
        brightFilter.type = 'peaking';
        brightFilter.frequency.value = 2600;
        brightFilter.Q.value = 0.85;
        brightFilter.gain.value = Math.min(5.0, options.pitch * 0.22);
        nodes.push(brightFilter);

        const trimSub = ctx.createBiquadFilter();
        trimSub.type = 'lowshelf';
        trimSub.frequency.value = 175;
        trimSub.gain.value = -Math.min(4.0, options.pitch * 0.16);
        nodes.push(trimSub);
      } else {
        const warmBass = ctx.createBiquadFilter();
        warmBass.type = 'lowshelf';
        warmBass.frequency.value = 215;
        warmBass.gain.value = Math.min(5.5, Math.abs(options.pitch) * 0.36);
        nodes.push(warmBass);

        const softenTop = ctx.createBiquadFilter();
        softenTop.type = 'highshelf';
        softenTop.frequency.value = 3600;
        softenTop.gain.value = -Math.min(4.0, Math.abs(options.pitch) * 0.24);
        nodes.push(softenTop);
      }
    }

    if (options.warmEq) {
      const lowWarmth = ctx.createBiquadFilter();
      lowWarmth.type = 'lowshelf';
      lowWarmth.frequency.value = 180;
      lowWarmth.gain.value = 3.5;
      nodes.push(lowWarmth);

      const deHarsh = ctx.createBiquadFilter();
      deHarsh.type = 'peaking';
      deHarsh.frequency.value = 3200;
      deHarsh.Q.value = 1.2;
      deHarsh.gain.value = -2.5;
      nodes.push(deHarsh);

      const airSilk = ctx.createBiquadFilter();
      airSilk.type = 'highshelf';
      airSilk.frequency.value = 7500;
      airSilk.gain.value = 2.0;
      nodes.push(airSilk);

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 12;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.15;
      nodes.push(compressor);
    }

    nodes.push(analyser);
    for (let i = 0; i < nodes.length - 1; i++) {
      const curr = nodes[i];
      const next = nodes[i + 1];
      if (curr && next) {
        curr.connect(next);
      }
    }
    return nodes[0] ?? analyser;
  }

  setCallbacks(callbacks: VoicePlaybackCallbacks) {
    this.callbacks = callbacks;
  }

  unlock() {
    if (typeof window === 'undefined') return;
    try {
      this.ensureContext();
    } catch {
      // Ignore if AudioContext is not yet permitted
    }
  }

  stop() {
    this.activeRunId += 1;
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }

    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;

    this.callbacks.onAnalyser?.(null);
    this.callbacks.onEnd?.();
  }

  enqueuePcmChunk(base64Pcm: string, sampleRate = 24000, warmEq = true, pitch = 0) {
    const ctx = this.ensureContext();
    const binary = atob(base64Pcm);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = (int16[i] ?? 0) / 32768;
    }

    const buffer = ctx.createBuffer(1, float32.length, sampleRate);
    buffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    if (this.analyser) {
      const inputNode = this.buildAudioChain(ctx, this.analyser, { warmEq, pitch });
      source.connect(inputNode);
      this.callbacks.onAnalyser?.(this.analyser);
    } else {
      source.connect(ctx.destination);
    }

    const startAt = Math.max(ctx.currentTime + 0.02, this.nextStartTime);
    if (this.activeSources.size === 0) {
      this.callbacks.onStart?.();
    }

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.nextStartTime = 0;
        this.callbacks.onAnalyser?.(null);
        this.callbacks.onEnd?.();
      }
    };

    source.start(startAt);
    this.nextStartTime = startAt + buffer.duration;
  }

  async speakViaGeminiTts(params: {
    text: string;
    gender: 'laki-laki' | 'perempuan';
    geminiVoice?: string | undefined;
    pitch?: number | undefined;
    rate?: number | undefined;
    warmEq?: boolean;
  }): Promise<void> {
    this.stop();
    const runId = this.activeRunId;
    const controller = new AbortController();
    this.abortController = controller;

    try {
      const res = await fetch(resolveApiUrl('/api/tts'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text: params.text,
          gender: params.gender,
          ...(params.geminiVoice ? { geminiVoice: params.geminiVoice } : {}),
          ...(typeof params.pitch === 'number' ? { pitch: params.pitch } : {}),
          ...(typeof params.rate === 'number' ? { rate: params.rate } : {}),
        }),
      });

      if (runId !== this.activeRunId) return;

      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        const msg = body?.error || `Gemini TTS gagal (${String(res.status)})`;
        this.callbacks.onError?.(msg);
        throw new Error(msg);
      }

      const arrayBuffer = await res.arrayBuffer();
      if (runId !== this.activeRunId) return;

      const ctx = this.ensureContext();
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      if (runId !== this.activeRunId) return;

      const source = ctx.createBufferSource();
      source.buffer = decoded;

      if (this.analyser) {
        const inputNode = this.buildAudioChain(ctx, this.analyser, {
          warmEq: params.warmEq ?? true,
          pitch: params.pitch ?? 0,
        });
        source.connect(inputNode);
        this.callbacks.onAnalyser?.(this.analyser);
      } else {
        source.connect(ctx.destination);
      }

      this.activeSources.add(source);
      this.callbacks.onStart?.();

      await new Promise<void>((resolve) => {
        source.onended = () => {
          this.activeSources.delete(source);
          if (this.activeSources.size === 0) {
            this.callbacks.onAnalyser?.(null);
            this.callbacks.onEnd?.();
          }
          resolve();
        };
        source.start(0);
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      throw err;
    } finally {
      if (this.abortController === controller) {
        this.abortController = null;
      }
    }
  }
}

export interface SpeechMeterSample {
  readonly mouthLevel: number;
  readonly waveBins: number[];
}

export function sampleSpeechMeterFromAnalyser(
  analyser: AnalyserNode,
  bandCount = 16,
): SpeechMeterSample {
  const timeData = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(timeData);

  let sumSq = 0;
  for (let i = 0; i < timeData.length; i++) {
    const normalized = ((timeData[i] ?? 128) - 128) / 128;
    sumSq += normalized * normalized;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, timeData.length));
  // Noise gate + kurva kompresi lembut agar suku kata jelas naik-turun tanpa mentok terbuka lebar
  const gated = Math.max(0, rms - 0.014);
  const mouthLevel = Math.min(0.88, Math.pow(gated * 3.1, 0.85));

  const freqData = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(freqData);
  const waveBins: number[] = [];
  for (let b = 0; b < bandCount; b++) {
    const idx = Math.min(freqData.length - 1, 1 + b * 2);
    const val = (freqData[idx] ?? 0) / 255;
    waveBins.push(Math.min(1, Math.pow(val, 0.88) * 1.15));
  }

  return { mouthLevel, waveBins };
}

export const geminiVoicePlayer = new GeminiVoicePlayer();
