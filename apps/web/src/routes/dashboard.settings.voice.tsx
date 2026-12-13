import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  GEMINI_VOICE_OPTIONS,
  VOICE_PRESETS,
  type AssistantProfile,
  type VoiceSettings,
} from '@repo/contracts';
import { ArrowLeft, ArrowRight, KeyRound, Play, Save, Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { AlertBanner, Badge, Button, Card, Label, Select } from '@/components/ui';
import AssistantAvatar from '@/features/avatar/AssistantAvatar';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { geminiVoicePlayer, sampleSpeechMeterFromAnalyser } from '@/lib/voice-player';

export const Route = createFileRoute('/dashboard/settings/voice')({
  component: VoiceSettingsPage,
});

function VoiceSettingsPage() {
  const queryClient = useQueryClient();
  const voiceQuery = useQuery({
    queryKey: ['voice-settings'],
    queryFn: () => apiFetch<{ settings: VoiceSettings }>('/api/settings/voice'),
  });
  const profileQuery = useQuery({
    queryKey: ['assistant-profile'],
    queryFn: () => apiFetch<{ profile: AssistantProfile }>('/api/settings/assistant'),
  });
  const apiKeyQuery = useQuery({
    queryKey: ['api-keys'],
    queryFn: () => apiFetch<{ hasKey: boolean }>('/api/settings/api-key'),
  });

  const [geminiVoice, setGeminiVoice] = useState('Puck');
  const [pitch, setPitch] = useState(4);
  const [rate, setRate] = useState(4);
  const [warmEq, setWarmEq] = useState(true);
  const [testing, setTesting] = useState(false);
  const [fetchingPreview, setFetchingPreview] = useState(false);
  const [mouthLevel, setMouthLevel] = useState(0);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  useEffect(() => {
    const s = voiceQuery.data?.settings;
    if (!s) return;
    setGeminiVoice(s.geminiVoice);
    setPitch(s.pitch);
    setRate(s.rate);
    setWarmEq(s.warmEq);
  }, [voiceQuery.data]);

  useEffect(() => {
    let rafId = 0;
    let analyserRef: AnalyserNode | null = null;

    const tick = () => {
      if (analyserRef) {
        const sample = sampleSpeechMeterFromAnalyser(analyserRef, 16);
        setMouthLevel(sample.mouthLevel);
        rafId = requestAnimationFrame(tick);
      }
    };

    geminiVoicePlayer.setCallbacks({
      onPreparingChange: (preparing) => setFetchingPreview(preparing),
      onStart: () => {
        setFetchingPreview(false);
        setTesting(true);
      },
      onEnd: () => {
        setFetchingPreview(false);
        setTesting(false);
        setMouthLevel(0);
        cancelAnimationFrame(rafId);
      },
      onError: (msg) => {
        setFetchingPreview(false);
        setTesting(false);
        setFeedback({ tone: 'danger', msg });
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
      geminiVoicePlayer.stop();
      geminiVoicePlayer.setCallbacks({});
    };
  }, []);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ settings: VoiceSettings }>('/api/settings/voice', {
        method: 'PUT',
        body: JSON.stringify({ geminiVoice, pitch, rate, warmEq }),
      }),
    onSuccess: async () => {
      setFeedback({
        tone: 'success',
        msg: 'Pengaturan suara Gemini TTS disimpan dan langsung aktif untuk chat suara & live audio.',
      });
      await queryClient.invalidateQueries({ queryKey: ['voice-settings'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan pengaturan suara.',
      });
    },
  });

  const handleTestVoice = async () => {
    if (testing || fetchingPreview) {
      geminiVoicePlayer.stop();
      return;
    }

    setFeedback(null);
    setFetchingPreview(true);
    void geminiVoicePlayer.unlock();
    const assistantName = profileQuery.data?.profile.name ?? 'Surya';
    try {
      await geminiVoicePlayer.speakViaGeminiTts({
        text: `Halo Bos! Ini ${assistantName}, suara aku sekarang sudah disetel lewat Gemini TTS. Gimana menurutmu, udah pas belum?`,
        gender: profileQuery.data?.profile.gender ?? 'laki-laki',
        geminiVoice,
        pitch,
        rate,
        warmEq,
      });
      await queryClient.invalidateQueries({ queryKey: ['quota-report'] });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        msg: err instanceof Error ? err.message : 'Gagal memutar pratinjau Gemini TTS.',
      });
    } finally {
      setFetchingPreview(false);
    }
  };

  const profile = profileQuery.data?.profile;
  const hasApiKey = apiKeyQuery.data?.hasKey ?? true;
  const selectedVoiceOption = GEMINI_VOICE_OPTIONS.find((v) => v.id === geminiVoice);
  const femaleVoices = GEMINI_VOICE_OPTIONS.filter((v) => v.gender === 'perempuan');
  const maleVoices = GEMINI_VOICE_OPTIONS.filter((v) => v.gender === 'laki-laki');

  return (
    <div className="space-y-4">
      <PageHeader
        title="Suara Asisten (Gemini TTS Only)"
        description="Konfigurasi vokal Gemini 3.8 TTS & Live Native Audio tanpa fallback suara browser."
        actions={
          <Link to="/dashboard/settings">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali
            </Button>
          </Link>
        }
      />

      {feedback ? (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.msg}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      <Card className="max-w-2xl space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-foreground">
            <KeyRound
              className={`h-3.5 w-3.5 shrink-0 ${hasApiKey ? 'text-emerald-400' : 'text-amber-400'}`}
            />
            <span>
              {hasApiKey
                ? 'Engine aktif: Gemini 3.8 TTS & Live Audio (Gemini Only).'
                : 'API Key Gemini belum ditambahkan — tambahkan agar Gemini TTS aktif.'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="success">Gemini TTS Only</Badge>
            <Link
              to="/dashboard/settings/tokens"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
            >
              <span>Token &amp; Kuota</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="voice-model">Model Suara Google Gemini</Label>
          <Select
            id="voice-model"
            value={geminiVoice}
            onChange={(e) => setGeminiVoice(e.target.value)}
          >
            <optgroup label="Suara Perempuan">
              {femaleVoices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Suara Laki-laki">
              {maleVoices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </optgroup>
          </Select>
          {selectedVoiceOption ? (
            <p className="text-[11px] text-muted-foreground">{selectedVoiceOption.note}</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label>Preset Karakter Suara</Label>
          <div className="flex flex-wrap gap-1.5">
            {VOICE_PRESETS.map((p) => {
              const active = pitch === p.pitch && rate === p.rate && warmEq === p.warmEq;
              return (
                <Button
                  key={p.id}
                  type="button"
                  size="sm"
                  variant={active ? 'primary' : 'outline'}
                  onClick={() => {
                    setPitch(p.pitch);
                    setRate(p.rate);
                    setWarmEq(p.warmEq);
                  }}
                >
                  {p.label}
                </Button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <Label>Arah Nada / Pitch</Label>
              <span className="font-mono text-[11px] text-primary">
                {pitch >= 0 ? `+${String(pitch)}` : String(pitch)}%
              </span>
            </div>
            <input
              type="range"
              min={-20}
              max={30}
              value={pitch}
              onChange={(e) => setPitch(Number(e.target.value))}
              className="w-full accent-primary"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>Lebih Berat (-20%)</span>
              <span>Lebih Muda (+30%)</span>
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <Label>Kecepatan Bicara</Label>
              <span className="font-mono text-[11px] text-primary">
                {rate >= 0 ? `+${String(rate)}` : String(rate)}%
              </span>
            </div>
            <input
              type="range"
              min={-25}
              max={30}
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
              className="w-full accent-primary"
            />
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>Santai (-25%)</span>
              <span>Cepat (+30%)</span>
            </div>
          </div>
        </div>

        <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-muted/30 p-2.5 text-xs">
          <input
            type="checkbox"
            checked={warmEq}
            onChange={(e) => setWarmEq(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            <strong className="block font-medium text-foreground">Studio Warmth EQ</strong>
            <span className="block text-[11px] text-muted-foreground">
              Menambah kehangatan vokal, mengurangi nada metalik, dan meratakan volume secara
              real-time via Web Audio.
            </span>
          </span>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <div className="flex items-center gap-2.5">
            <AssistantAvatar
              gender={profile?.gender ?? 'laki-laki'}
              mouthLevel={mouthLevel}
              isSpeaking={testing}
              isThinking={fetchingPreview && !testing}
              avatarMode={profile?.avatarMode ?? 'default'}
              customAvatar={profile?.customAvatar ?? null}
            />
            <div className="text-xs">
              <p className="font-medium text-foreground">Uji Hasil Audio Gemini TTS</p>
              <p className="text-[11px] text-muted-foreground">
                {fetchingPreview
                  ? 'Menyiapkan suara Gemini TTS...'
                  : testing
                    ? `Memutar suara ${geminiVoice} via Gemini TTS...`
                    : 'Klik Tes Suara Gemini untuk mendengar langsung.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              <Save className="h-3.5 w-3.5" />
              {saveMutation.isPending ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </Button>
            <Button
              size="sm"
              variant={testing || fetchingPreview ? 'danger' : 'outline'}
              onClick={() => void handleTestVoice()}
            >
              {testing || fetchingPreview ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  {fetchingPreview ? 'Batal Proses' : 'Stop Tes'}
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Tes Suara Gemini
                </>
              )}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
