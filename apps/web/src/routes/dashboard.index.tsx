import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  getDefaultVoiceSettings,
  type ActionLogDto,
  type AssistantProfile,
  type AvatarEmotion,
  type ChatMessageDto,
  type DeviceDto,
  type PresetDto,
  type RoomDto,
  type VoiceSettings,
  type WledDeviceDto,
} from '@repo/contracts';
import {
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  MoreVertical,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import { AlertBanner, Badge, Button, Card, Input } from '@/components/ui';
import AssistantAvatar from '@/features/avatar/AssistantAvatar';
import VoiceWaveVisualizer from '@/features/avatar/VoiceWaveVisualizer';
import { apiFetch, resolveApiUrl } from '@/lib/api-client';
import {
  getSpeechRecognitionConstructor,
  pickBestSmartHomeTranscript,
  type BrowserSpeechRecognition,
} from '@/lib/speech';
import { geminiVoicePlayer, sampleSpeechMeterFromAnalyser } from '@/lib/voice-player';

export const Route = createFileRoute('/dashboard/')({
  component: AssistantDashboardPage,
});

function AssistantDashboardPage() {
  const queryClient = useQueryClient();
  const [inputText, setInputText] = useState('');
  const [voiceMode, setVoiceMode] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [streamingReply, setStreamingReply] = useState('');
  const [streamingActions, setStreamingActions] = useState<ActionLogDto[]>([]);
  const [emotion, setEmotion] = useState<AvatarEmotion>('neutral');
  const [isPreparingAudio, setIsPreparingAudio] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [mobileView, setMobileView] = useState<'voice' | 'chat'>('voice');
  const [sttSupported, setSttSupported] = useState(true);
  const [micPhase, setMicPhase] = useState<'idle' | 'starting' | 'ready' | 'listening'>('idle');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [mouthLevel, setMouthLevel] = useState(0);
  const [waveBins, setWaveBins] = useState<number[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [chatMenuModalOpen, setChatMenuModalOpen] = useState(false);

  const isListening = micPhase !== 'idle';
  const chatEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const isSendingRef = useRef(false);
  const submittedSpeechRef = useRef(false);
  const finalTranscriptRef = useRef('');
  const hadSpeechResultRef = useRef(false);
  const cancelledSpeechRef = useRef(false);
  const autoStopTimerRef = useRef<number | null>(null);
  const deviceHintsRef = useRef<string[]>([]);
  const lastVoiceSubmitRef = useRef<{ text: string; atMs: number }>({ text: '', atMs: 0 });
  const voiceSettingsLoadedRef = useRef<VoiceSettings | undefined>(undefined);

  const chatQuery = useQuery({
    queryKey: ['chat-history'],
    queryFn: () => apiFetch<{ messages: ChatMessageDto[] }>('/api/chat'),
  });

  const profileQuery = useQuery({
    queryKey: ['assistant-profile'],
    queryFn: () => apiFetch<{ profile: AssistantProfile }>('/api/settings/assistant'),
  });

  const voiceQuery = useQuery({
    queryKey: ['voice-settings'],
    queryFn: () => apiFetch<{ settings: VoiceSettings }>('/api/settings/voice'),
  });

  const devicesQuery = useQuery({
    queryKey: ['devices'],
    queryFn: () => apiFetch<{ items: DeviceDto[] }>('/api/devices'),
  });

  const roomsQuery = useQuery({
    queryKey: ['rooms'],
    queryFn: () => apiFetch<{ items: RoomDto[] }>('/api/rooms'),
  });

  const presetsQuery = useQuery({
    queryKey: ['presets'],
    queryFn: () => apiFetch<{ items: PresetDto[] }>('/api/presets'),
  });

  const wledQuery = useQuery({
    queryKey: ['wled-devices'],
    queryFn: () => apiFetch<{ items: WledDeviceDto[] }>('/api/wled/devices'),
  });

  const apiKeyQuery = useQuery({
    queryKey: ['api-keys'],
    queryFn: () => apiFetch<{ hasKey: boolean }>('/api/settings/api-key'),
  });

  const profile = profileQuery.data?.profile;
  const loadedVoiceSettings = voiceQuery.data?.settings;
  const voiceSettings =
    loadedVoiceSettings ?? getDefaultVoiceSettings(profile?.gender ?? 'laki-laki');
  const devices = devicesQuery.data?.items ?? [];
  const rooms = roomsQuery.data?.items ?? [];
  const presets = presetsQuery.data?.items ?? [];
  const wleds = wledQuery.data?.items ?? [];
  const messages = chatQuery.data?.messages ?? [];

  useEffect(() => {
    voiceSettingsLoadedRef.current = loadedVoiceSettings;
  }, [loadedVoiceSettings]);

  const deviceHints = useMemo(() => {
    const hints: string[] = [];
    for (const d of devices) {
      hints.push(d.name);
      if (d.aliases) hints.push(...d.aliases.split(','));
    }
    for (const r of rooms) hints.push(r.name);
    for (const p of presets) {
      hints.push(p.name);
      if (p.keywords) hints.push(...p.keywords.split(','));
    }
    for (const w of wleds) {
      hints.push(w.name);
      if (w.aliases) hints.push(...w.aliases.split(','));
    }
    return hints;
  }, [devices, rooms, presets, wleds]);

  useEffect(() => {
    deviceHintsRef.current = deviceHints;
  }, [deviceHints]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingReply]);

  useEffect(() => {
    setSttSupported(Boolean(getSpeechRecognitionConstructor()));
    let rafId = 0;
    let analyserRef: AnalyserNode | null = null;

    const tick = () => {
      if (analyserRef) {
        const sample = sampleSpeechMeterFromAnalyser(analyserRef, 16);
        setMouthLevel(sample.mouthLevel);
        setWaveBins(sample.waveBins);
        rafId = requestAnimationFrame(tick);
      }
    };

    geminiVoicePlayer.setCallbacks({
      onPreparingChange: (preparing) => setIsPreparingAudio(preparing),
      onStart: () => {
        setIsPreparingAudio(false);
        setIsSpeaking(true);
      },
      onEnd: () => {
        setIsPreparingAudio(false);
        setIsSpeaking(false);
        setMouthLevel(0);
        setWaveBins([]);
        cancelAnimationFrame(rafId);
      },
      onError: (msg) => {
        setIsPreparingAudio(false);
        setIsSpeaking(false);
        setErrorMsg(msg);
      },
      onAnalyser: (analyser) => {
        analyserRef = analyser;
        cancelAnimationFrame(rafId);
        if (analyser) {
          rafId = requestAnimationFrame(tick);
        }
      },
    });

    return () => {
      cancelAnimationFrame(rafId);
      if (autoStopTimerRef.current !== null) {
        window.clearTimeout(autoStopTimerRef.current);
      }
      cancelledSpeechRef.current = true;
      geminiVoicePlayer.stop();
      geminiVoicePlayer.setCallbacks({});
      if (recognitionRef.current) {
        recognitionRef.current.onend = null;
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  const clearAutoStopTimer = () => {
    if (autoStopTimerRef.current !== null) {
      window.clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
  };

  const clearChatMutation = useMutation({
    mutationFn: () => apiFetch('/api/chat', { method: 'DELETE' }),
    onSuccess: async () => {
      setConfirmClearOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['chat-history'] });
      await queryClient.invalidateQueries({ queryKey: ['quota-report'] });
    },
  });

  const sendMessage = async (textToSend: string, forceVoiceReply = false) => {
    const text = textToSend.trim();
    if (!text || isSendingRef.current) return;
    isSendingRef.current = true;

    const useVoiceReply = forceVoiceReply || voiceMode;
    if (useVoiceReply) {
      geminiVoicePlayer.stop();
      void geminiVoicePlayer.unlock();
    }

    if (!forceVoiceReply) {
      setInputText('');
    }
    setErrorMsg(null);
    setIsStreaming(true);
    setStreamingReply('');
    setStreamingActions([]);
    setStatusText('Menghubungi Gemini...');

    let receivedAudio = false;
    let handledDone = false;
    let finalReplyText = '';
    const activeVoice = voiceSettingsLoadedRef.current ?? loadedVoiceSettings;

    try {
      const res = await fetch(resolveApiUrl('/api/chat'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          voiceMode: useVoiceReply,
          ...(activeVoice
            ? {
                geminiVoice: activeVoice.geminiVoice,
                voicePitch: activeVoice.pitch,
                voiceRate: activeVoice.rate,
              }
            : {}),
        }),
      });

      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || 'Gagal mengirim pesan ke asisten.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          const line = evt.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6)) as {
            type: string;
            text?: string;
            reply?: string;
            emotion?: AvatarEmotion;
            actions?: ActionLogDto[];
            data?: string;
            sampleRate?: number;
            error?: string;
          };

          if (payload.type === 'status' && payload.text) {
            setStatusText(payload.text);
          } else if (payload.type === 'emotion' && payload.emotion) {
            setEmotion(payload.emotion);
          } else if (payload.type === 'reset_stream') {
            setStreamingReply('');
            finalReplyText = '';
            receivedAudio = false;
            geminiVoicePlayer.stop();
          } else if (payload.type === 'delta' && payload.text) {
            setStatusText(null);
            finalReplyText += payload.text;
            setStreamingReply((prev) => prev + payload.text);
          } else if (payload.type === 'actions' && payload.actions) {
            const incoming = payload.actions;
            setStreamingActions((prev) => [...prev, ...incoming]);
            void queryClient.invalidateQueries({ queryKey: ['devices'] });
            void queryClient.invalidateQueries({ queryKey: ['wled-devices'] });
            if (incoming.some((a) => a.kind === 'schedule')) {
              void queryClient.invalidateQueries({ queryKey: ['schedules'] });
            }
          } else if (payload.type === 'audio' && payload.data) {
            receivedAudio = true;
            geminiVoicePlayer.enqueuePcmChunk(
              payload.data,
              payload.sampleRate ?? 24000,
              activeVoice?.warmEq ?? voiceSettings.warmEq,
              activeVoice?.pitch ?? voiceSettings.pitch,
            );
          } else if (payload.type === 'error' && payload.error) {
            setErrorMsg(payload.error);
          } else if (payload.type === 'done') {
            if (handledDone) continue;
            handledDone = true;
            setStatusText(null);
            setStreamingReply('');
            setStreamingActions([]);
            const replyText = (payload.reply ?? finalReplyText).trim();
            if (useVoiceReply && !receivedAudio && replyText) {
              void geminiVoicePlayer
                .speakViaGeminiTts({
                  text: replyText,
                  gender: profile?.gender ?? 'laki-laki',
                  geminiVoice: activeVoice?.geminiVoice,
                  pitch: activeVoice?.pitch,
                  rate: activeVoice?.rate,
                  warmEq: activeVoice?.warmEq ?? voiceSettings.warmEq,
                })
                .catch((err) => {
                  setErrorMsg(err instanceof Error ? err.message : 'Gemini TTS gagal.');
                });
            }
            await queryClient.invalidateQueries({ queryKey: ['chat-history'] });
            await queryClient.invalidateQueries({ queryKey: ['quota-report'] });
          }
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghubungi asisten AI.');
    } finally {
      isSendingRef.current = false;
      setIsStreaming(false);
      setStatusText(null);
    }
  };

  const handleSend = (e?: FormEvent) => {
    e?.preventDefault();
    void sendMessage(inputText, false);
  };

  const toggleListening = () => {
    if (isListening) {
      clearAutoStopTimer();
      recognitionRef.current?.stop();
      return;
    }

    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      setErrorMsg('Browser ini belum mendukung input suara (coba Chrome atau Edge).');
      return;
    }

    geminiVoicePlayer.stop();
    void geminiVoicePlayer.unlock();
    clearAutoStopTimer();
    setErrorMsg(null);
    cancelledSpeechRef.current = false;
    submittedSpeechRef.current = false;
    finalTranscriptRef.current = '';
    hadSpeechResultRef.current = false;
    setLiveTranscript('');
    setMicPhase('starting');

    const recognition = new RecognitionCtor();
    recognition.lang = 'id-ID';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.maxAlternatives = 5;

    recognition.onstart = () => {
      setMicPhase((prev) => (prev === 'starting' ? 'ready' : prev));
    };

    recognition.onaudiostart = () => {
      setMicPhase((prev) => (prev === 'starting' || prev === 'ready' ? 'ready' : prev));
    };

    recognition.onspeechstart = () => {
      clearAutoStopTimer();
      setMicPhase('listening');
    };

    recognition.onresult = (event) => {
      clearAutoStopTimer();
      setMicPhase('listening');

      const parts: string[] = [];
      let allFinal = event.results.length > 0;

      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        if (!res) continue;
        if (!res.isFinal) {
          allFinal = false;
        }
        const segment = (
          res.isFinal
            ? pickBestSmartHomeTranscript(res, deviceHintsRef.current)
            : (res[0]?.transcript ?? '')
        ).trim();
        if (segment) {
          parts.push(segment);
        }
      }

      const combined = parts.join(' ').trim();
      if (combined) {
        hadSpeechResultRef.current = true;
        finalTranscriptRef.current = combined;
        setLiveTranscript(combined);
      }

      if (allFinal && combined) {
        // Beri jeda 1.8 detik agar user tetap leluasa mengambil napas atau menyambung kalimat
        autoStopTimerRef.current = window.setTimeout(() => {
          autoStopTimerRef.current = null;
          try {
            recognition.stop();
          } catch {
            // ignore
          }
        }, 1800);
      }
    };

    recognition.onerror = (event) => {
      clearAutoStopTimer();
      setMicPhase('idle');
      if (cancelledSpeechRef.current) return;

      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setErrorMsg(
          'Izin mikrofon ditolak browser. Aktifkan izin mikrofon untuk memakai perintah suara.',
        );
      } else if (event.error === 'audio-capture') {
        setErrorMsg('Mikrofon tidak terdeteksi atau sedang dipakai aplikasi lain.');
      } else if (event.error === 'network') {
        setErrorMsg('Layanan pengenal suara browser gagal terhubung ke internet.');
      } else if (event.error === 'no-speech' && !hadSpeechResultRef.current) {
        setErrorMsg(
          'Suara belum tertangkap mic. Tunggu status "Silakan bicara" lalu ucapkan perintah lebih jelas.',
        );
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setErrorMsg(`Gagal menangkap suara (${event.error}).`);
      }
    };

    recognition.onend = () => {
      clearAutoStopTimer();
      setMicPhase('idle');
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }

      if (cancelledSpeechRef.current || submittedSpeechRef.current) {
        cancelledSpeechRef.current = false;
        finalTranscriptRef.current = '';
        return;
      }

      const spoken = finalTranscriptRef.current.trim();
      finalTranscriptRef.current = '';
      setLiveTranscript('');
      if (spoken) {
        submittedSpeechRef.current = true;
        const nowMs = Date.now();
        const isDuplicateBurst =
          lastVoiceSubmitRef.current.text.toLowerCase() === spoken.toLowerCase() &&
          nowMs - lastVoiceSubmitRef.current.atMs < 4000;
        if (!isDuplicateBurst) {
          lastVoiceSubmitRef.current = { text: spoken, atMs: nowMs };
          void sendMessage(spoken, true);
        }
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setMicPhase('idle');
      recognitionRef.current = null;
      setErrorMsg('Gagal menyalakan mikrofon. Coba tekan tombol mic sekali lagi.');
    }
  };

  const isBusyThinking = isStreaming && !isSpeaking && !isPreparingAudio;
  const isVoiceInterruptible = isPreparingAudio || isSpeaking;

  const handleVoiceStageMicClick = () => {
    if (isListening) {
      toggleListening();
      return;
    }
    if (isVoiceInterruptible) {
      geminiVoicePlayer.stop();
      return;
    }
    if (isSendingRef.current || isStreaming) return;
    toggleListening();
  };

  const stageStatusLabel =
    micPhase === 'starting'
      ? 'Menghubungkan mic...'
      : micPhase === 'ready'
        ? 'Mic siap — Silakan bicara'
        : micPhase === 'listening'
          ? 'Mendengarkan... Ketuk untuk selesai'
          : isStreaming && !isSpeaking
            ? (statusText ?? 'Sedang berpikir...')
            : isPreparingAudio && !isSpeaking
              ? 'Menyiapkan suara asisten...'
              : isSpeaking
                ? 'Sedang berbicara...'
                : 'Siap mendengarkan — Ketuk mic';

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {apiKeyQuery.data && !apiKeyQuery.data.hasKey ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-xs text-warning-fg">
          <span>
            API Key Gemini belum diatur. Tambahkan minimal 1 token Gemini agar asisten AI &amp; TTS
            aktif.
          </span>
          <Link
            to="/dashboard/settings/tokens"
            className="rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-fg"
          >
            Atur Token Gemini
          </Link>
        </div>
      ) : null}

      {errorMsg ? (
        <AlertBanner tone="danger" message={errorMsg} onClose={() => setErrorMsg(null)} />
      ) : null}

      {/* Mobile Switcher: Voice | Chat */}
      <div className="flex shrink-0 justify-center lg:hidden">
        <SegmentedTabs
          value={mobileView}
          onChange={setMobileView}
          items={[
            { id: 'voice', label: 'Voice', icon: Mic },
            { id: 'chat', label: 'Chat', icon: MessageSquare },
          ]}
        />
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Avatar Voice Stage + Mic */}
        <Card
          className={`${mobileView === 'voice' ? 'flex' : 'hidden lg:flex'} h-full min-h-0 min-w-0 flex-col items-center justify-between gap-2 overflow-hidden p-4 text-center lg:col-span-4`}
        >
          <div className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-muted/60 px-3 py-1 text-[11px] font-medium text-foreground">
            {stageStatusLabel}
          </div>

          <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-2">
            <div>
              <AssistantAvatar
                gender={profile?.gender ?? 'laki-laki'}
                mouthLevel={mouthLevel}
                isSpeaking={isSpeaking}
                isListening={isListening}
                isThinking={(isStreaming || isPreparingAudio) && !isSpeaking}
                emotion={emotion}
                waveBins={waveBins}
                size="lg"
                avatarMode={profile?.avatarMode ?? 'default'}
                customAvatar={profile?.customAvatar ?? null}
              />
            </div>

            <div className="mt-2 w-full shrink-0">
              <VoiceWaveVisualizer
                state={
                  isListening
                    ? 'listening'
                    : isSpeaking
                      ? 'speaking'
                      : isStreaming || isPreparingAudio
                        ? 'thinking'
                        : 'idle'
                }
                mouthLevel={mouthLevel}
                waveBins={waveBins}
              />
            </div>

            {liveTranscript ? (
              <p className="mt-1.5 max-w-full rounded-lg border border-border bg-muted/50 px-2.5 py-1 text-[11px] italic text-foreground">
                &ldquo;{liveTranscript}&rdquo;
              </p>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-col items-center gap-1.5 pt-1">
            {!sttSupported ? (
              <p className="rounded-lg border border-border bg-muted/60 px-3 py-1.5 text-[11px] text-muted-foreground">
                Browser ini belum mendukung SpeechRecognition (gunakan Chrome/Edge di localhost atau
                HTTPS).
              </p>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleVoiceStageMicClick}
                  disabled={isBusyThinking}
                  aria-pressed={isListening}
                  aria-label={
                    isListening
                      ? 'Selesai berbicara dan kirim perintah'
                      : isVoiceInterruptible
                        ? 'Hentikan suara asisten'
                        : 'Mulai berbicara ke asisten'
                  }
                  className={`flex h-12 w-12 items-center justify-center rounded-full shadow-lg transition-all disabled:opacity-50 ${
                    isListening
                      ? 'animate-pulse bg-rose-500 text-white shadow-rose-500/35 hover:bg-rose-600'
                      : isVoiceInterruptible
                        ? 'bg-rose-500 text-white shadow-rose-500/30 hover:bg-rose-600'
                        : isBusyThinking
                          ? 'bg-muted text-muted-foreground'
                          : 'bg-emerald-500 text-slate-950 shadow-emerald-500/30 hover:bg-emerald-400'
                  }`}
                >
                  {isBusyThinking ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : isListening ? (
                    <MicOff className="h-5 w-5" />
                  ) : isVoiceInterruptible ? (
                    <Square className="h-5 w-5 fill-current" />
                  ) : (
                    <Mic className="h-5 w-5" />
                  )}
                </button>
                <span className="text-[11px] text-muted-foreground">
                  {isListening
                    ? 'Ketuk untuk berhenti mendengarkan'
                    : isVoiceInterruptible
                      ? 'Ketuk untuk menghentikan suara'
                      : isBusyThinking
                        ? 'Sedang memproses...'
                        : 'Ketuk mic untuk berbicara'}
                </span>
              </>
            )}
            {errorMsg ? (
              <p
                role="status"
                aria-live="polite"
                className="mt-1 rounded-lg border border-destructive-border bg-destructive-bg px-2.5 py-1 text-[11px] text-destructive-fg"
              >
                {errorMsg}
              </p>
            ) : null}
          </div>
        </Card>

        {/* Right: Chat Stream */}
        <Card
          className={`${mobileView === 'chat' ? 'flex' : 'hidden lg:flex'} h-full min-h-0 min-w-0 flex-col overflow-hidden lg:col-span-8`}
        >
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-surface/60 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-3.5 w-3.5 text-primary" />
              <span className="text-xs font-semibold text-foreground">
                Obrolan dengan {profile?.name ?? 'Surya'}
              </span>
            </div>
            <div className="hidden items-center gap-2 sm:flex">
              <Button
                variant={voiceMode ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setVoiceMode((v) => !v)}
              >
                {voiceMode ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
                {voiceMode ? 'Gemini Voice: ON' : 'Mode Teks'}
              </Button>
              {isVoiceInterruptible ? (
                <Button variant="danger" size="sm" onClick={() => geminiVoicePlayer.stop()}>
                  <Square className="h-3 w-3" />
                  Stop Suara
                </Button>
              ) : null}
              <Button
                variant="outline"
                size="sm"
                disabled={messages.length === 0}
                onClick={() => setConfirmClearOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Chat
              </Button>
            </div>

            <div className="flex items-center gap-1.5 sm:hidden">
              {isVoiceInterruptible ? (
                <Button variant="danger" size="sm" onClick={() => geminiVoicePlayer.stop()}>
                  <Square className="h-3 w-3" />
                  Stop
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Opsi obrolan"
                onClick={() => setChatMenuModalOpen(true)}
              >
                <MoreVertical className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
            {messages.length === 0 && !streamingReply ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <Sparkles className="h-7 w-7 text-primary" />
                <p className="mt-2 text-xs font-semibold text-foreground">
                  Mulai ngobrol dengan {profile?.name ?? 'Surya'}
                </p>
                <p className="mt-1 max-w-sm text-[11px] text-muted-foreground">
                  Ketuk tombol mic di samping atau ketik pesan. Contoh: &ldquo;Nyalakan lampu ruang
                  tamu&rdquo;, &ldquo;Aktifkan mode tidur&rdquo;, atau &ldquo;Ubah LED TV jadi
                  biru&rdquo;.
                </p>
              </div>
            ) : (
              <>
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-primary text-primary-fg'
                          : 'border border-border bg-muted/50 text-foreground'
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{m.content}</p>
                      {m.actions.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {m.actions.map((a, idx) => (
                            <Badge key={idx} tone={a.is_on ? 'success' : 'neutral'}>
                              {a.kind === 'schedule'
                                ? `${a.device_name}: ${a.schedule_summary ?? (a.is_on ? 'Aktif' : 'Nonaktif')}`
                                : `${a.device_name}: ${a.is_on ? 'ON' : 'OFF'}`}
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    {m.role === 'assistant' ? (
                      <button
                        type="button"
                        onClick={() => {
                          void geminiVoicePlayer.unlock();
                          void geminiVoicePlayer
                            .speakViaGeminiTts({
                              text: m.content,
                              gender: profile?.gender ?? 'laki-laki',
                              geminiVoice: loadedVoiceSettings?.geminiVoice,
                              pitch: loadedVoiceSettings?.pitch,
                              rate: loadedVoiceSettings?.rate,
                              warmEq: voiceSettings.warmEq,
                            })
                            .catch((err) => {
                              setErrorMsg(err instanceof Error ? err.message : 'Gemini TTS gagal.');
                            });
                        }}
                        className="mt-1 inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-primary"
                      >
                        <Volume2 className="h-3 w-3" />
                        Bacakan (Gemini TTS)
                      </button>
                    ) : null}
                  </div>
                ))}

                {streamingReply || statusText ? (
                  <div className="flex flex-col items-start">
                    <div className="max-w-[85%] rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 text-xs text-foreground">
                      {statusText ? (
                        <p className="text-[11px] italic text-muted-foreground">{statusText}</p>
                      ) : null}
                      {streamingReply ? (
                        <p className="whitespace-pre-wrap">{streamingReply}</p>
                      ) : null}
                      {streamingActions.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {streamingActions.map((a, idx) => (
                            <Badge key={idx} tone={a.is_on ? 'success' : 'neutral'}>
                              {a.kind === 'schedule'
                                ? `${a.device_name}: ${a.schedule_summary ?? (a.is_on ? 'Aktif' : 'Nonaktif')}`
                                : `${a.device_name}: ${a.is_on ? 'ON' : 'OFF'}`}
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </>
            )}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={handleSend}
            className="flex items-center gap-2 border-t border-border bg-surface p-3"
          >
            <Button
              type="button"
              variant={isListening || isVoiceInterruptible ? 'danger' : 'outline'}
              size="sm"
              onClick={handleVoiceStageMicClick}
              disabled={isBusyThinking}
              title={
                isVoiceInterruptible
                  ? 'Hentikan suara asisten'
                  : isListening
                    ? 'Selesai berbicara'
                    : 'Bicara lewat Mikrofon'
              }
            >
              {isListening ? (
                <MicOff className="h-3.5 w-3.5" />
              ) : isVoiceInterruptible ? (
                <Square className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Mic className="h-3.5 w-3.5" />
              )}
            </Button>
            <Input
              placeholder={`Kirim perintah ke ${profile?.name ?? 'Surya'}...`}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={isStreaming}
            />
            <Button type="submit" size="sm" disabled={isStreaming || !inputText.trim()}>
              <Send className="h-3.5 w-3.5" />
              Kirim
            </Button>
          </form>
        </Card>
      </div>

      <FormDialog
        open={chatMenuModalOpen}
        onOpenChange={setChatMenuModalOpen}
        title="Opsi Obrolan"
        description="Atur mode suara asisten atau hapus riwayat percakapan."
        widthClassName="max-w-xs"
      >
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant={voiceMode ? 'primary' : 'outline'}
            className="w-full justify-start"
            onClick={() => {
              setVoiceMode((v) => !v);
              setChatMenuModalOpen(false);
            }}
          >
            {voiceMode ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            {voiceMode ? 'Gemini Voice: ON' : 'Mode Teks'}
          </Button>
          {isVoiceInterruptible ? (
            <Button
              type="button"
              variant="danger"
              className="w-full justify-start"
              onClick={() => {
                geminiVoicePlayer.stop();
                setChatMenuModalOpen(false);
              }}
            >
              <Square className="h-4 w-4" />
              Stop Suara
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            className="w-full justify-start text-destructive-fg"
            disabled={messages.length === 0}
            onClick={() => {
              setChatMenuModalOpen(false);
              setConfirmClearOpen(true);
            }}
          >
            <Trash2 className="h-4 w-4" />
            Hapus Chat
          </Button>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={confirmClearOpen}
        onOpenChange={setConfirmClearOpen}
        title="Hapus Riwayat Chat"
        description="Seluruh percakapan asisten akan dihapus. Penghitung kuota harian Gemini tetap tersimpan akurat."
        confirmLabel="Hapus Semua"
        destructive
        isLoading={clearChatMutation.isPending}
        onConfirm={() => clearChatMutation.mutate()}
      />
    </div>
  );
}
