import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  AVATAR_EMOTION_OPTIONS,
  DEFAULT_AVATAR_RIG,
  DEFAULT_MODULAR_AVATAR,
  DEFAULT_MODULAR_RIG,
  type AssistantProfile,
  type AvatarEmotion,
  type AvatarRig,
  type CustomAvatarConfig,
  type ModularAvatarConfig,
  type ModularAvatarRig,
} from '@repo/contracts';
import {
  ArrowLeft,
  Download,
  ImagePlus,
  Layers,
  Link2,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Upload,
  UserCircle2,
} from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { AlertBanner, Button, Card, Input, Label } from '@/components/ui';
import AssistantAvatar from '@/features/avatar/AssistantAvatar';
import MeshAvatarCanvas from '@/features/avatar/MeshAvatarCanvas';
import {
  analyzeFaceAppearance,
  compressAvatarSourceToDataUrl,
  readFileAsDataUrl,
} from '@/features/avatar/face-mesh-2d';
import { compressModularLayerToDataUrl } from '@/features/avatar/modular-avatar';
import { ApiClientError, apiFetch } from '@/lib/api-client';

export const Route = createFileRoute('/dashboard/avatar')({
  component: AvatarStudioPage,
});

type StudioTabMode = 'modular' | 'single' | 'default';
type PinKey = 'leftEye' | 'rightEye' | 'mouth' | 'neckY';
type ModularSlot = 'base' | 'eyes' | 'mouths';

const PIN_LABELS: Record<PinKey, string> = {
  leftEye: 'Mata Kiri',
  rightEye: 'Mata Kanan',
  mouth: 'Mulut',
  neckY: 'Batas Leher',
};

function clampCoord(val: number, min = 0.08, max = 0.92): number {
  return Number(Math.min(max, Math.max(min, val)).toFixed(3));
}

function getInitialStudioMode(profile: AssistantProfile): StudioTabMode {
  if (profile.avatarMode === 'custom') {
    return profile.customAvatar?.variant === 'modular' ? 'modular' : 'single';
  }
  return 'default';
}

function AvatarStudioPage() {
  const queryClient = useQueryClient();
  const profileQuery = useQuery({
    queryKey: ['assistant-profile'],
    queryFn: () => apiFetch<{ profile: AssistantProfile }>('/api/settings/assistant'),
  });

  const [studioMode, setStudioMode] = useState<StudioTabMode>('default');
  const [modular, setModular] = useState<ModularAvatarConfig>(DEFAULT_MODULAR_AVATAR);
  const [modularUrlSlot, setModularUrlSlot] = useState<ModularSlot | null>(null);
  const [modularUrlInput, setModularUrlInput] = useState('');

  const [singleImageUrl, setSingleImageUrl] = useState('');
  const [singleRig, setSingleRig] = useState<AvatarRig>(DEFAULT_AVATAR_RIG);
  const [singleUrlInput, setSingleUrlInput] = useState('');
  const [activePin, setActivePin] = useState<PinKey>('mouth');
  const [draggingPin, setDraggingPin] = useState<PinKey | null>(null);

  const [previewEmotion, setPreviewEmotion] = useState<AvatarEmotion>('neutral');
  const [simulating, setSimulating] = useState(false);
  const [simMouth, setSimMouth] = useState(0);
  const [simWaveBins, setSimWaveBins] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const p = profileQuery.data?.profile;
    if (!p) return;
    setStudioMode(getInitialStudioMode(p));
    if (p.customAvatar?.modular) {
      setModular(p.customAvatar.modular);
    }
    if (p.customAvatar?.variant !== 'modular' && p.customAvatar?.imageDataUrl) {
      setSingleImageUrl(p.customAvatar.imageDataUrl);
      setSingleRig(p.customAvatar.rig ?? DEFAULT_AVATAR_RIG);
    }
  }, [profileQuery.data]);

  useEffect(() => {
    if (!simulating) {
      setSimMouth(0);
      setSimWaveBins([]);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      const syllablePulse = Math.max(0, Math.sin(t * 7.6));
      const envelope = 0.58 + 0.42 * Math.sin(t * 3.1 + 0.6);
      const wave = syllablePulse * envelope;
      setSimMouth(Math.min(1, wave));
      const bins: number[] = [];
      for (let b = 0; b < 12; b++) {
        bins.push(Math.max(0.02, Math.min(1, Math.abs(Math.sin(t * (4 + b * 0.65))) * wave * 1.2)));
      }
      setSimWaveBins(bins);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [simulating]);

  const fetchUrlMutation = useMutation({
    mutationFn: (url: string) =>
      apiFetch<{ dataUrl: string }>('/api/avatar-fetch', {
        method: 'POST',
        body: JSON.stringify({ url }),
      }),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const p = profileQuery.data?.profile;
      if (!p) throw new Error('Profil belum termuat.');
      if (studioMode === 'single' && !singleImageUrl) {
        throw new Error('Unggah atau ambil gambar Foto Tunggal terlebih dahulu.');
      }

      const customAvatar: CustomAvatarConfig | null =
        studioMode === 'modular'
          ? {
              variant: 'modular',
              imageDataUrl: modular.baseImageUrl,
              rig: singleRig,
              modular,
            }
          : studioMode === 'single'
            ? {
                variant: 'single',
                imageDataUrl: singleImageUrl,
                rig: singleRig,
              }
            : null;

      return apiFetch('/api/settings/assistant', {
        method: 'PUT',
        body: JSON.stringify({
          name: p.name,
          gender: p.gender,
          styles: [...p.styles],
          description: p.description,
          avatarMode: studioMode === 'default' ? 'default' : 'custom',
          customAvatar,
        }),
      });
    },
    onSuccess: async () => {
      setFeedback({
        tone: 'success',
        msg: 'Karakter & pengaturan Avatar Studio berhasil disimpan.',
      });
      await queryClient.invalidateQueries({ queryKey: ['assistant-profile'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg:
          err instanceof ApiClientError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Gagal menyimpan karakter.',
      });
    },
  });

  const handleModularFileUpload = async (slot: ModularSlot, file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    if (!file.type.startsWith('image/')) {
      setFeedback({ tone: 'danger', msg: 'Pilih file gambar PNG, JPG, atau WebP.' });
      return;
    }
    try {
      const raw = await readFileAsDataUrl(file);
      const compressed = await compressModularLayerToDataUrl(raw, slot);
      setModular((prev) => ({
        ...prev,
        ...(slot === 'base'
          ? { baseImageUrl: compressed }
          : slot === 'eyes'
            ? { eyesSheetUrl: compressed }
            : { mouthsSheetUrl: compressed }),
      }));
      setStudioMode('modular');
      setFeedback({ tone: 'success', msg: `Layer ${slot} berhasil diperbarui.` });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        msg: err instanceof Error ? err.message : 'Gagal memproses gambar layer.',
      });
    }
  };

  const handleModularUrlFetch = async () => {
    if (!modularUrlSlot || !modularUrlInput.trim()) return;
    try {
      const res = await fetchUrlMutation.mutateAsync(modularUrlInput.trim());
      const compressed = await compressModularLayerToDataUrl(res.dataUrl, modularUrlSlot);
      setModular((prev) => ({
        ...prev,
        ...(modularUrlSlot === 'base'
          ? { baseImageUrl: compressed }
          : modularUrlSlot === 'eyes'
            ? { eyesSheetUrl: compressed }
            : { mouthsSheetUrl: compressed }),
      }));
      setModularUrlSlot(null);
      setModularUrlInput('');
      setStudioMode('modular');
      setFeedback({ tone: 'success', msg: 'Layer modular berhasil diambil dari URL.' });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        msg: err instanceof Error ? err.message : 'Gagal mengunduh gambar.',
      });
    }
  };

  const handleSingleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    setSimulating(false);
    try {
      const raw = await readFileAsDataUrl(file);
      const compressed = await compressAvatarSourceToDataUrl(raw);
      setSingleImageUrl(compressed);
      setStudioMode('single');
      setFeedback({
        tone: 'success',
        msg: 'Foto dimuat! Kalibrasi posisi 4 pin lalu klik Simpan Karakter.',
      });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        msg: err instanceof Error ? err.message : 'Gagal memproses gambar.',
      });
    }
  };

  const handleSingleUrlFetch = async () => {
    if (!singleUrlInput.trim()) return;
    try {
      const res = await fetchUrlMutation.mutateAsync(singleUrlInput.trim());
      const compressed = await compressAvatarSourceToDataUrl(res.dataUrl);
      setSingleImageUrl(compressed);
      setSingleUrlInput('');
      setStudioMode('single');
      setFeedback({ tone: 'success', msg: 'Gambar berhasil diambil dari URL.' });
    } catch (err) {
      setFeedback({
        tone: 'danger',
        msg: err instanceof Error ? err.message : 'Gagal mengambil gambar.',
      });
    }
  };

  const handleAutoSnapMouth = () => {
    if (!singleImageUrl) return;
    const img = new Image();
    img.onload = () => {
      const detected = analyzeFaceAppearance(img, singleRig);
      setSingleRig((prev) => ({
        ...prev,
        mouth: {
          ...prev.mouth,
          y: Number(detected.detectedMouthY.toFixed(3)),
          curve: Number(detected.smileCurveNorm.toFixed(2)),
        },
      }));
      setFeedback({
        tone: 'success',
        msg: 'Posisi & lengkungan bibir otomatis disesuaikan ke garis bibir!',
      });
    };
    img.src = singleImageUrl;
  };

  const updatePinPosition = (pin: PinKey, nx: number, ny: number) => {
    setSingleRig((prev) => {
      if (pin === 'leftEye') {
        return { ...prev, leftEye: { ...prev.leftEye, x: clampCoord(nx), y: clampCoord(ny) } };
      }
      if (pin === 'rightEye') {
        return { ...prev, rightEye: { ...prev.rightEye, x: clampCoord(nx), y: clampCoord(ny) } };
      }
      if (pin === 'mouth') {
        return {
          ...prev,
          mouth: { ...prev.mouth, x: clampCoord(nx, 0.1, 0.9), y: clampCoord(ny, 0.15, 0.92) },
        };
      }
      return { ...prev, neckY: clampCoord(ny, 0.35, 0.95) };
    });
  };

  const clientToNormalized = (clientX: number, clientY: number) => {
    const stage = stageRef.current;
    if (!stage) return null;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      nx: clampCoord((clientX - rect.left) / rect.width),
      ny: clampCoord((clientY - rect.top) / rect.height),
    };
  };

  const handlePinPointerDown = (pin: PinKey, e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setActivePin(pin);
    setDraggingPin(pin);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePinPointerMove = (pin: PinKey, e: PointerEvent<HTMLButtonElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const coords = clientToNormalized(e.clientX, e.clientY);
    if (coords) updatePinPosition(pin, coords.nx, coords.ny);
  };

  const handlePinKeyDown = (pin: PinKey, e: KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 0.03 : 0.012;
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = -step;
    else if (e.key === 'ArrowDown') dy = step;
    else return;

    e.preventDefault();
    setActivePin(pin);
    setSingleRig((prev) => {
      if (pin === 'leftEye') {
        return {
          ...prev,
          leftEye: {
            ...prev.leftEye,
            x: clampCoord(prev.leftEye.x + dx),
            y: clampCoord(prev.leftEye.y + dy),
          },
        };
      }
      if (pin === 'rightEye') {
        return {
          ...prev,
          rightEye: {
            ...prev.rightEye,
            x: clampCoord(prev.rightEye.x + dx),
            y: clampCoord(prev.rightEye.y + dy),
          },
        };
      }
      if (pin === 'mouth') {
        return {
          ...prev,
          mouth: {
            ...prev.mouth,
            x: clampCoord(prev.mouth.x + dx, 0.1, 0.9),
            y: clampCoord(prev.mouth.y + dy, 0.15, 0.92),
          },
        };
      }
      return { ...prev, neckY: clampCoord(prev.neckY + dy, 0.35, 0.95) };
    });
  };

  const handleStageClick = (e: MouseEvent<HTMLDivElement>) => {
    if (simulating || !singleImageUrl || studioMode !== 'single') return;
    if ((e.target as HTMLElement).closest('button')) return;
    const coords = clientToNormalized(e.clientX, e.clientY);
    if (coords) updatePinPosition(activePin, coords.nx, coords.ny);
  };

  const updateModularRig = <K extends keyof ModularAvatarRig>(key: K, val: number) => {
    setModular((prev) => ({
      ...prev,
      rig: { ...prev.rig, [key]: val },
    }));
  };

  const profile = profileQuery.data?.profile;
  const previewCustomAvatar: CustomAvatarConfig | null =
    studioMode === 'modular'
      ? { variant: 'modular', imageDataUrl: modular.baseImageUrl, rig: singleRig, modular }
      : studioMode === 'single' && singleImageUrl
        ? { variant: 'single', imageDataUrl: singleImageUrl, rig: singleRig }
        : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Studio Karakter & Mimik Wajah — ${profile?.name ?? 'Surya'}`}
        description="Kustomisasi karakter 3-layer modular (Base + Mata + Mulut), Foto Tunggal Face Mesh, atau Vektor Bawaan dengan 7 ekspresi AI."
        actions={
          <div className="flex items-center gap-2">
            <Link to="/dashboard/settings">
              <Button variant="outline" size="sm">
                <ArrowLeft className="h-3.5 w-3.5" />
                Pengaturan
              </Button>
            </Link>
            <Button
              size="sm"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              <Save className="h-3.5 w-3.5" />
              {saveMutation.isPending ? 'Menyimpan...' : 'Simpan Karakter'}
            </Button>
          </div>
        }
      />

      {feedback ? (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.msg}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Panggung Live 60 FPS + Uji 7 Mimik */}
        <Card className="flex flex-col justify-between p-4 lg:col-span-5">
          <div>
            <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
              <div>
                <h2 className="text-xs font-semibold text-foreground">Panggung Live 60 FPS</h2>
                <p className="text-[11px] text-muted-foreground">
                  {studioMode === 'modular'
                    ? 'Mode Modular: Base + 5 Mata + 7 Mulut + Dagu & Leher Elastis'
                    : studioMode === 'single'
                      ? 'Mode Foto Tunggal: 2D Face Mesh + Pin Kalibrasi'
                      : 'Mode Vektor Bawaan: Avatar Ikon Ringan'}
                </p>
              </div>
              <Button
                size="sm"
                variant={simulating ? 'danger' : 'outline'}
                onClick={() => setSimulating((v) => !v)}
              >
                {simulating ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                {simulating ? 'Stop' : 'Simulasi Bicara'}
              </Button>
            </div>

            <div className="my-5 flex justify-center">
              <AssistantAvatar
                gender={profile?.gender ?? 'laki-laki'}
                mouthLevel={simMouth}
                isSpeaking={simulating}
                emotion={previewEmotion}
                waveBins={simWaveBins}
                size="lg"
                avatarMode={studioMode === 'default' ? 'default' : 'custom'}
                customAvatar={previewCustomAvatar}
              />
            </div>
          </div>

          <div className="border-t border-border pt-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-foreground">
                Uji 7 Mimik Wajah (Simulasi Emosi AI)
              </span>
              <span className="text-[10px] text-primary">Otomatis merespons stream chat AI</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {AVATAR_EMOTION_OPTIONS.map((em) => (
                <Button
                  key={em.id}
                  size="sm"
                  variant={previewEmotion === em.id ? 'primary' : 'outline'}
                  onClick={() => setPreviewEmotion(em.id)}
                  title={em.hint}
                  className="justify-start px-2 text-[11px]"
                >
                  <span>{em.emoji}</span>
                  <span className="truncate">{em.label}</span>
                </Button>
              ))}
            </div>
          </div>
        </Card>

        {/* Right: 1. Arsitektur + 2. Assets + 3. Kalibrasi */}
        <div className="space-y-4 lg:col-span-7">
          {/* 1. Pilih Arsitektur */}
          <Card className="p-4">
            <p className="mb-2.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              1. Pilih Arsitektur Karakter Asisten
            </p>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {(
                [
                  {
                    id: 'modular',
                    title: 'Modular Live2D',
                    desc: '3 Gambar (Base + Mata + Mulut), mendukung 7 mimik ekspresi AI.',
                    icon: Layers,
                  },
                  {
                    id: 'single',
                    title: 'Foto Tunggal',
                    desc: '1 gambar utuh dengan pin mata, mulut, & leher elastis.',
                    icon: ImagePlus,
                  },
                  {
                    id: 'default',
                    title: 'Vektor Bawaan',
                    desc: 'Avatar ikon SVG standar super ringan.',
                    icon: UserCircle2,
                  },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = studioMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStudioMode(opt.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? 'border-primary bg-primary/10'
                        : 'border-border bg-surface hover:bg-muted/50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Icon className="h-3.5 w-3.5 text-primary" />
                      <span>{opt.title}</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* 2 & 3: Modular Mode */}
          {studioMode === 'modular' ? (
            <>
              <Card className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                      2. Asset 3-Layer Modular (Mix &amp; Match)
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Ganti salah satu layer atau gunakan Preset HD bawaan.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setModular(DEFAULT_MODULAR_AVATAR);
                      setFeedback({ tone: 'success', msg: 'Preset HD bawaan dipulihkan.' });
                    }}
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset Preset HD
                  </Button>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  {(
                    [
                      {
                        slot: 'base' as const,
                        title: '1. Base Wajah Polos',
                        hint: 'Tubuh, rambut, baju, & hidung tanpa mata/mulut',
                        img: modular.baseImageUrl,
                      },
                      {
                        slot: 'eyes' as const,
                        title: '2. Sprite Mata (5 Baris)',
                        hint: 'Normal, Merem, Sayu, Marah, Sedih',
                        img: modular.eyesSheetUrl,
                      },
                      {
                        slot: 'mouths' as const,
                        title: '3. Sprite Mulut (7 Sel)',
                        hint: 'Tutup, Senyum, Cemberut, A, O, E/I, Julur Lidah',
                        img: modular.mouthsSheetUrl,
                      },
                    ] as const
                  ).map((layer) => (
                    <div
                      key={layer.slot}
                      className="flex flex-col justify-between rounded-xl border border-border bg-muted/25 p-2.5"
                    >
                      <div>
                        <p className="text-xs font-semibold text-foreground">{layer.title}</p>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">{layer.hint}</p>
                        <div className="my-2 flex h-24 items-center justify-center overflow-hidden rounded-lg border border-border bg-white/90 p-1">
                          <img
                            src={layer.img}
                            alt={layer.title}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted">
                          <Upload className="h-3 w-3" />
                          <span>File</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) =>
                              void handleModularFileUpload(layer.slot, e.target.files?.[0])
                            }
                          />
                        </label>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setModularUrlSlot(layer.slot);
                            setModularUrlInput('');
                          }}
                        >
                          <Link2 className="h-3 w-3" />
                          URL
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="space-y-3 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    3. Kalibrasi Posisi Mata, Mulut, &amp; Leher Elastis
                  </p>
                  <button
                    type="button"
                    onClick={() => setModular((prev) => ({ ...prev, rig: DEFAULT_MODULAR_RIG }))}
                    className="text-[11px] font-medium text-primary hover:underline"
                  >
                    Reset Slider
                  </button>
                </div>

                <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-3">
                  {(
                    [
                      {
                        key: 'eyeY',
                        label: 'Posisi Mata (Y)',
                        min: 0.18,
                        max: 0.65,
                        step: 0.005,
                        fmt: (v: number) => `${String(Math.round(v * 100))}%`,
                      },
                      {
                        key: 'eyeX',
                        label: 'Geser Mata (X)',
                        min: 0.25,
                        max: 0.75,
                        step: 0.005,
                        fmt: (v: number) => `${String(Math.round(v * 100))}%`,
                      },
                      {
                        key: 'eyeScale',
                        label: 'Ukuran Mata',
                        min: 0.1,
                        max: 0.48,
                        step: 0.005,
                        fmt: (v: number) => `${String(Math.round(v * 100))}%`,
                      },
                      {
                        key: 'mouthY',
                        label: 'Posisi Mulut (Y)',
                        min: 0.3,
                        max: 0.78,
                        step: 0.005,
                        fmt: (v: number) => `${String(Math.round(v * 100))}%`,
                      },
                      {
                        key: 'mouthX',
                        label: 'Geser Mulut (X)',
                        min: 0.25,
                        max: 0.75,
                        step: 0.005,
                        fmt: (v: number) => `${String(Math.round(v * 100))}%`,
                      },
                      {
                        key: 'mouthScale',
                        label: 'Ukuran Mulut',
                        min: 0.04,
                        max: 0.25,
                        step: 0.005,
                        fmt: (v: number) => `${String(Math.round(v * 100))}%`,
                      },
                      {
                        key: 'neckY',
                        label: 'Poros Leher (Y)',
                        min: 0.4,
                        max: 0.9,
                        step: 0.005,
                        fmt: (v: number) => `${String(Math.round(v * 100))}%`,
                      },
                      {
                        key: 'blushIntensity',
                        label: 'Rona Pipi (Blush)',
                        min: 0,
                        max: 1.6,
                        step: 0.05,
                        fmt: (v: number) => `${String(Math.round(v * 100))}%`,
                      },
                      {
                        key: 'motionIntensity',
                        label: 'Gerak Kepala/Leher',
                        min: 0.2,
                        max: 1.6,
                        step: 0.05,
                        fmt: (v: number) => `${v.toFixed(1)}x`,
                      },
                    ] as const
                  ).map((s) => (
                    <div key={s.key} className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-muted-foreground">{s.label}</span>
                        <span className="font-semibold text-foreground">
                          {s.fmt(modular.rig[s.key])}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={s.min}
                        max={s.max}
                        step={s.step}
                        value={modular.rig[s.key]}
                        onChange={(e) => updateModularRig(s.key, Number(e.target.value))}
                        className="w-full"
                      />
                    </div>
                  ))}
                </div>
              </Card>
            </>
          ) : null}

          {/* 2 & 3: Single Photo Mode */}
          {studioMode === 'single' ? (
            <Card className="space-y-4 p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Unggah Foto Karakter (PNG/JPG/WebP)</Label>
                  <Input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => void handleSingleFileChange(e.target.files?.[0])}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Atau Ambil dari URL Publik</Label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="https://..."
                      value={singleUrlInput}
                      onChange={(e) => setSingleUrlInput(e.target.value)}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!singleUrlInput.trim() || fetchUrlMutation.isPending}
                      onClick={() => void handleSingleUrlFetch()}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Ambil
                    </Button>
                  </div>
                </div>
              </div>

              {singleImageUrl ? (
                <div className="grid gap-4 border-t border-border pt-3 sm:grid-cols-12">
                  <div className="flex flex-col items-center sm:col-span-5">
                    <div
                      ref={stageRef}
                      onClick={handleStageClick}
                      className="relative h-56 w-56 cursor-crosshair overflow-hidden rounded-xl border border-border bg-muted/40"
                    >
                      {simulating ? (
                        <MeshAvatarCanvas
                          imageDataUrl={singleImageUrl}
                          rig={singleRig}
                          mouthLevel={simMouth}
                          isSpeaking={simulating}
                          emotion={previewEmotion}
                          waveBins={simWaveBins}
                          className="h-full w-full"
                        />
                      ) : (
                        <>
                          <img
                            src={singleImageUrl}
                            alt="Calibrate Avatar"
                            className="h-full w-full object-contain"
                          />
                          {(
                            [
                              {
                                key: 'leftEye' as const,
                                x: singleRig.leftEye.x,
                                y: singleRig.leftEye.y,
                                short: 'L',
                              },
                              {
                                key: 'rightEye' as const,
                                x: singleRig.rightEye.x,
                                y: singleRig.rightEye.y,
                                short: 'R',
                              },
                              {
                                key: 'mouth' as const,
                                x: singleRig.mouth.x,
                                y: singleRig.mouth.y,
                                short: 'M',
                              },
                              { key: 'neckY' as const, x: 0.5, y: singleRig.neckY, short: 'N' },
                            ] as const
                          ).map((pin) => (
                            <button
                              key={pin.key}
                              type="button"
                              onPointerDown={(e) => handlePinPointerDown(pin.key, e)}
                              onPointerMove={(e) => handlePinPointerMove(pin.key, e)}
                              onPointerUp={() => setDraggingPin(null)}
                              onKeyDown={(e) => handlePinKeyDown(pin.key, e)}
                              style={{
                                left: `${String(pin.x * 100)}%`,
                                top: `${String(pin.y * 100)}%`,
                              }}
                              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border px-1.5 py-0.5 text-[10px] font-bold shadow ${
                                activePin === pin.key || draggingPin === pin.key
                                  ? 'border-white bg-primary text-primary-fg'
                                  : 'border-border bg-surface/90 text-foreground'
                              }`}
                              title={PIN_LABELS[pin.key]}
                            >
                              {pin.short}
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                    <div className="mt-2 flex gap-1.5">
                      <Button size="sm" variant="outline" onClick={handleAutoSnapMouth}>
                        <Sparkles className="h-3 w-3" />
                        Auto-Deteksi Bibir
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSingleRig(DEFAULT_AVATAR_RIG)}
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset Pin
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2.5 sm:col-span-7">
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      Pin Aktif: <span className="text-primary">{PIN_LABELS[activePin]}</span> (klik
                      atau seret pin L/R/M/N di gambar)
                    </p>
                    <div className="space-y-1">
                      <Label>Lebar Mulut ({singleRig.mouth.rx.toFixed(3)})</Label>
                      <input
                        type="range"
                        min={0.03}
                        max={0.22}
                        step={0.005}
                        value={singleRig.mouth.rx}
                        onChange={(e) =>
                          setSingleRig((p) => ({
                            ...p,
                            mouth: { ...p.mouth, rx: Number(e.target.value) },
                          }))
                        }
                        className="w-full"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>
                        Lengkungan Bibir ({(singleRig.mouth.curve ?? -0.25).toFixed(2)})
                      </Label>
                      <input
                        type="range"
                        min={-0.6}
                        max={0.45}
                        step={0.02}
                        value={singleRig.mouth.curve ?? -0.25}
                        onChange={(e) =>
                          setSingleRig((p) => ({
                            ...p,
                            mouth: { ...p.mouth, curve: Number(e.target.value) },
                          }))
                        }
                        className="w-full"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Poros Leher ({singleRig.neckY.toFixed(2)})</Label>
                      <input
                        type="range"
                        min={0.35}
                        max={0.95}
                        step={0.01}
                        value={singleRig.neckY}
                        onChange={(e) =>
                          setSingleRig((p) => ({ ...p, neckY: Number(e.target.value) }))
                        }
                        className="w-full"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Intensitas Gerak ({singleRig.motionIntensity.toFixed(1)}x)</Label>
                      <input
                        type="range"
                        min={0.2}
                        max={1.6}
                        step={0.1}
                        value={singleRig.motionIntensity}
                        onChange={(e) =>
                          setSingleRig((p) => ({
                            ...p,
                            motionIntensity: Number(e.target.value),
                          }))
                        }
                        className="w-full"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Unggah gambar atau ambil dari URL untuk mulai mengkalibrasi 4 pin wajah.
                </p>
              )}
            </Card>
          ) : null}

          {studioMode === 'default' ? (
            <Card className="p-4 text-xs text-muted-foreground">
              Mode Vektor Bawaan aktif. Avatar ikon SVG ringan otomatis menyesuaikan gender asisten
              dan animasi bibir saat berbicara.
            </Card>
          ) : null}
        </div>
      </div>

      <FormDialog
        open={Boolean(modularUrlSlot)}
        onOpenChange={(open) => {
          if (!open) setModularUrlSlot(null);
        }}
        title={`Ambil Gambar Layer ${
          modularUrlSlot === 'base'
            ? 'Base Wajah'
            : modularUrlSlot === 'eyes'
              ? 'Sprite Mata'
              : 'Sprite Mulut'
        } dari URL`}
        description="Server akan mengunduh gambar secara aman (Anti-SSRF) dan menyesuaikannya ke ukuran layer modular."
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>URL Gambar Publik</Label>
            <Input
              placeholder="https://..."
              value={modularUrlInput}
              onChange={(e) => setModularUrlInput(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setModularUrlSlot(null)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={!modularUrlInput.trim() || fetchUrlMutation.isPending}
              onClick={() => void handleModularUrlFetch()}
            >
              {fetchUrlMutation.isPending ? 'Mengambil...' : 'Ambil Gambar'}
            </Button>
          </div>
        </div>
      </FormDialog>
    </div>
  );
}
