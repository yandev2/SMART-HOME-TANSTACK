import { resolveApiUrl } from './api-client';
import { concatUint8Chunks, consumePcm16Chunks, decodeBase64ToBytes } from './voice-pcm';

export interface VoicePlaybackCallbacks {
  readonly onAnalyser?: (analyser: AnalyserNode | null) => void;
  readonly onPreparingChange?: (preparing: boolean) => void;
  readonly onStart?: () => void;
  readonly onEnd?: () => void;
  readonly onError?: (message: string) => void;
}

export interface GeminiTtsPlaybackParams {
  text: string;
  gender: 'laki-laki' | 'perempuan';
  geminiVoice?: string | undefined;
  pitch?: number | undefined;
  rate?: number | undefined;
  warmEq?: boolean;
}

class GeminiVoicePlayer {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private chainCtx: AudioContext | null = null;
  private chainInput: GainNode | null = null;
  private chainNodes: AudioNode[] = [];
  private chainConfigKey = '';
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private abortController: AbortController | null = null;
  private activeRunId = 0;
  private streamOpenRunId: number | null = null;
  private startedRunId: number | null = null;
  private preparing = false;
  private runFinishResolvers = new Map<number, () => void>();
  private callbacks: VoicePlaybackCallbacks = {};

  private clearAudioChain() {
    for (const node of this.chainNodes) {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    if (this.chainInput) {
      try {
        this.chainInput.disconnect();
      } catch {
        // ignore
      }
    }
    this.chainCtx = null;
    this.chainInput = null;
    this.chainNodes = [];
    this.chainConfigKey = '';
  }

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.clearAudioChain();
      this.ctx = new AudioContext();
      this.analyser = null;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    if (!this.analyser) {
      this.clearAudioChain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.68;
      this.analyser.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  private getOrCreateAudioChain(
    ctx: AudioContext,
    analyser: AnalyserNode,
    options: { warmEq: boolean; pitch: number },
  ): AudioNode {
    const configKey = `${options.warmEq ? '1' : '0'}:${Math.round(options.pitch * 100) / 100}`;
    if (this.chainInput && this.chainCtx === ctx && this.chainConfigKey === configKey) {
      return this.chainInput;
    }

    this.clearAudioChain();

    const inputGain = ctx.createGain();
    inputGain.gain.value = 1;
    const nodes: AudioNode[] = [inputGain];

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

    for (let i = 0; i < nodes.length - 1; i++) {
      const curr = nodes[i];
      const next = nodes[i + 1];
      if (curr && next) {
        curr.connect(next);
      }
    }
    const lastNode = nodes[nodes.length - 1];
    if (lastNode) {
      lastNode.connect(analyser);
    }

    this.chainCtx = ctx;
    this.chainInput = inputGain;
    this.chainNodes = nodes.slice(1);
    this.chainConfigKey = configKey;
    return inputGain;
  }

  private setPreparing(next: boolean) {
    if (this.preparing === next) return;
    this.preparing = next;
    this.callbacks.onPreparingChange?.(next);
  }

  private resolveAllPendingRuns() {
    for (const resolve of this.runFinishResolvers.values()) {
      resolve();
    }
    this.runFinishResolvers.clear();
  }

  private resolveRun(runId: number) {
    const resolve = this.runFinishResolvers.get(runId);
    if (resolve) {
      this.runFinishResolvers.delete(runId);
      resolve();
    }
  }

  private waitForRunCompletion(runId: number): Promise<void> {
    if (
      runId !== this.activeRunId ||
      (this.activeSources.size === 0 && this.streamOpenRunId !== runId)
    ) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const prev = this.runFinishResolvers.get(runId);
      this.runFinishResolvers.set(runId, () => {
        prev?.();
        resolve();
      });
    });
  }

  private notifyPlaybackStarted(runId: number) {
    if (runId !== this.activeRunId) return;
    this.setPreparing(false);
    if (this.startedRunId !== runId) {
      this.startedRunId = runId;
      this.callbacks.onStart?.();
    }
  }

  private handleQueueDrained(runId: number) {
    if (runId !== this.activeRunId) return;
    if (this.activeSources.size > 0) return;

    this.nextStartTime = 0;
    if (this.streamOpenRunId === runId) {
      // Stream HTTP masih terbuka di sela chunk -> tetap tampilkan status mempersiapkan agar tidak turun ke idle
      this.setPreparing(true);
      return;
    }

    this.startedRunId = null;
    this.setPreparing(false);
    this.callbacks.onAnalyser?.(null);
    this.callbacks.onEnd?.();
    this.resolveRun(runId);
  }

  private stopInternal(options: { resetPreparing: boolean; emitEnd: boolean }) {
    this.activeRunId += 1;
    this.streamOpenRunId = null;
    this.startedRunId = null;
    this.resolveAllPendingRuns();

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

    if (options.resetPreparing) {
      this.setPreparing(false);
    }
    this.callbacks.onAnalyser?.(null);
    if (options.emitEnd) {
      this.callbacks.onEnd?.();
    }
  }

  private scheduleAudioBuffer(
    ctx: AudioContext,
    buffer: AudioBuffer,
    options: { warmEq: boolean; pitch: number; runId: number; startImmediate?: boolean },
  ) {
    if (options.runId !== this.activeRunId) return;

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    if (this.analyser) {
      const inputNode = this.getOrCreateAudioChain(ctx, this.analyser, {
        warmEq: options.warmEq,
        pitch: options.pitch,
      });
      source.connect(inputNode);
      this.callbacks.onAnalyser?.(this.analyser);
    } else {
      source.connect(ctx.destination);
    }

    const leadTime = ctx.state === 'running' ? 0.008 : 0.025;
    const startAt = options.startImmediate
      ? 0
      : Math.max(ctx.currentTime + leadTime, this.nextStartTime);

    this.activeSources.add(source);
    this.notifyPlaybackStarted(options.runId);

    source.onended = () => {
      source.disconnect();
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.handleQueueDrained(options.runId);
      }
    };

    source.start(startAt);
    if (!options.startImmediate) {
      this.nextStartTime = startAt + buffer.duration;
    }
  }

  private schedulePcmFloat32(
    float32: Float32Array<ArrayBuffer>,
    sampleRate: number,
    warmEq: boolean,
    pitch: number,
    runId: number,
  ) {
    if (float32.length === 0 || runId !== this.activeRunId) return;
    const ctx = this.ensureContext();
    const buffer = ctx.createBuffer(1, float32.length, sampleRate);
    buffer.copyToChannel(float32, 0);
    this.scheduleAudioBuffer(ctx, buffer, { warmEq, pitch, runId });
  }

  setCallbacks(callbacks: VoicePlaybackCallbacks) {
    this.callbacks = callbacks;
  }

  async unlock(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      const ctx = this.ensureContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
    } catch {
      // Ignore if AudioContext is not yet permitted
    }
  }

  stop() {
    this.stopInternal({ resetPreparing: true, emitEnd: true });
  }

  enqueuePcmChunk(base64Pcm: string, sampleRate = 24000, warmEq = true, pitch = 0) {
    const bytes = decodeBase64ToBytes(base64Pcm);
    const { float32 } = consumePcm16Chunks(bytes, null);
    if (!float32 || float32.length === 0) return;
    this.schedulePcmFloat32(float32, sampleRate, warmEq, pitch, this.activeRunId);
  }

  private async playEncodedAudioResponse(
    res: Response,
    runId: number,
    warmEq: boolean,
    pitch: number,
    precollectedChunks?: readonly Uint8Array[],
  ): Promise<void> {
    const arrayBuffer = precollectedChunks
      ? concatUint8Chunks(precollectedChunks)
      : await res.arrayBuffer();
    if (runId !== this.activeRunId) return;

    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => undefined);
    }
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    if (runId !== this.activeRunId) return;

    this.scheduleAudioBuffer(ctx, decoded, {
      warmEq,
      pitch,
      runId,
      startImmediate: true,
    });
    await this.waitForRunCompletion(runId);
  }

  async speakViaGeminiTts(params: GeminiTtsPlaybackParams): Promise<void> {
    // Hentikan audio sebelumnya tanpa memicu flash idle sebelum fase preparing aktif
    this.stopInternal({ resetPreparing: false, emitEnd: false });
    const runId = this.activeRunId;
    const controller = new AbortController();
    this.abortController = controller;
    this.setPreparing(true);

    const warmEq = params.warmEq ?? true;
    const pitch = params.pitch ?? 0;
    const payloadJson = JSON.stringify({
      text: params.text,
      gender: params.gender,
      ...(params.geminiVoice ? { geminiVoice: params.geminiVoice } : {}),
      ...(typeof params.pitch === 'number' ? { pitch: params.pitch } : {}),
      ...(typeof params.rate === 'number' ? { rate: params.rate } : {}),
    });

    const unlockPromise = this.unlock();

    try {
      let res = await fetch(resolveApiUrl('/api/tts/stream'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: payloadJson,
      });

      if (runId !== this.activeRunId) return;

      // Cadangan otomatis ke endpoint unary WAV jika route stream belum tersedia (misal server versi lama)
      if (res.status === 404 || res.status === 405) {
        res = await fetch(resolveApiUrl('/api/tts'), {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: payloadJson,
        });
        if (runId !== this.activeRunId) return;
      }

      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        const msg = body?.error || `Gemini TTS gagal (${String(res.status)})`;
        this.setPreparing(false);
        this.callbacks.onError?.(msg);
        throw new Error(msg);
      }

      const engineHeader = res.headers.get('X-TTS-Engine');
      const mimeTypeHeader = res.headers.get('X-TTS-Mime-Type');
      const rawMime = mimeTypeHeader
        ? decodeURIComponent(mimeTypeHeader).toLowerCase()
        : (res.headers.get('Content-Type') ?? '').toLowerCase();
      const sampleRateHeader = Number(res.headers.get('X-TTS-Sample-Rate') || '24000');
      const sampleRate =
        Number.isFinite(sampleRateHeader) && sampleRateHeader > 0 ? sampleRateHeader : 24000;

      const isStreamingPcm =
        Boolean(res.body) &&
        (rawMime.includes('audio/l16') ||
          rawMime.includes('pcm') ||
          (engineHeader === 'gemini-tts-stream' &&
            !rawMime.includes('wav') &&
            !rawMime.includes('mpeg') &&
            !rawMime.includes('mp3') &&
            !rawMime.includes('ogg')));

      await unlockPromise;
      if (runId !== this.activeRunId) return;

      if (!isStreamingPcm || !res.body) {
        await this.playEncodedAudioResponse(res, runId, warmEq, pitch);
        return;
      }

      this.streamOpenRunId = runId;
      const reader = res.body.getReader();
      let carryoverByte: number | null = null;
      let scheduledAny = false;

      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (runId !== this.activeRunId) {
            await reader.cancel().catch(() => undefined);
            return;
          }
          if (!value || value.byteLength === 0) continue;

          const { float32, nextCarryover } = consumePcm16Chunks(value, carryoverByte);
          carryoverByte = nextCarryover;
          if (float32 && float32.length > 0) {
            scheduledAny = true;
            this.schedulePcmFloat32(float32, sampleRate, warmEq, pitch, runId);
          }
        }
      } finally {
        if (this.streamOpenRunId === runId) {
          this.streamOpenRunId = null;
        }
      }

      if (runId !== this.activeRunId) return;

      if (!scheduledAny) {
        const msg = 'Gemini TTS tidak mengembalikan data audio.';
        this.callbacks.onError?.(msg);
        throw new Error(msg);
      }

      if (this.activeSources.size === 0) {
        this.handleQueueDrained(runId);
      } else {
        await this.waitForRunCompletion(runId);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        this.setPreparing(false);
        return;
      }
      if (runId === this.activeRunId) {
        const msg = err instanceof Error ? err.message : 'Gemini TTS gagal.';
        this.callbacks.onError?.(msg);
        this.setPreparing(false);
        this.startedRunId = null;
        if (this.activeSources.size === 0) {
          this.callbacks.onAnalyser?.(null);
          this.callbacks.onEnd?.();
        }
        this.resolveRun(runId);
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
