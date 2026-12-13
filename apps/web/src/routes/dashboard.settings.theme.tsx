import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import type { UiThemeSettings, UiThemeStyle } from '@repo/contracts';
import { ArrowLeft, Check, Layers, Monitor, Moon, Save, Sparkles, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { AlertBanner, Badge, Button, Card } from '@/components/ui';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import {
  applyThemePreference,
  applyThemeStyle,
  readStoredTheme,
  readStoredThemeStyle,
  type ThemePreference,
} from '@/lib/theme';

export const Route = createFileRoute('/dashboard/settings/theme')({
  component: ThemeSettingsPage,
});

const STYLE_OPTIONS: readonly {
  readonly id: UiThemeStyle;
  readonly title: string;
  readonly badge: string;
  readonly description: string;
  readonly highlights: readonly string[];
}[] = [
  {
    id: 'solid',
    title: 'Solid (Klasik Compact)',
    badge: 'Default',
    description:
      'Permukaan datar dan kontras tinggi tanpa transparansi. Ringan, bersih, dan fokus penuh pada keterbacaan data.',
    highlights: [
      'Kartu & sidebar solid bebas distorsi',
      'Konsumsi GPU sangat minimal',
      'Cocok untuk kerja cepat & perangkat hemat daya',
    ],
  },
  {
    id: 'glassmorph',
    title: 'Glassmorphism Cosmic',
    badge: 'Parallax Interaktif',
    description:
      'Latar galaksi berlapis dengan bintang parallax, nebula bergerak mengikuti kursor & scroll, serta kartu kaca frosted dengan Spotlight Glow.',
    highlights: [
      'Parallax multi-kedalaman & warp trail saat scroll',
      'Kartu kaca frosted blur dengan pointer spotlight border',
      'Adaptif otomatis untuk mode Gelap maupun Terang',
    ],
  },
];

function ThemeSettingsPage() {
  const queryClient = useQueryClient();
  const themeQuery = useQuery({
    queryKey: ['ui-theme-settings'],
    queryFn: () => apiFetch<{ settings: UiThemeSettings }>('/api/settings/theme'),
  });

  const [style, setStyle] = useState<UiThemeStyle>(() => readStoredThemeStyle());
  const [colorScheme, setColorScheme] = useState<ThemePreference>(() => readStoredTheme());
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );
  const committedStyleRef = useRef<UiThemeStyle>(readStoredThemeStyle());

  useEffect(() => {
    const saved = themeQuery.data?.settings?.style;
    if (!saved) return;
    committedStyleRef.current = saved;
    setStyle(saved);
    applyThemeStyle(saved);
  }, [themeQuery.data]);

  // Jika user keluar halaman tanpa menekan Simpan, kembalikan style ke nilai tersimpan
  useEffect(() => {
    return () => {
      applyThemeStyle(committedStyleRef.current);
    };
  }, []);

  const saveMutation = useMutation({
    mutationFn: (nextStyle: UiThemeStyle) =>
      apiFetch<{ settings: UiThemeSettings }>('/api/settings/theme', {
        method: 'PUT',
        body: JSON.stringify({ style: nextStyle }),
      }),
    onSuccess: (res) => {
      const savedStyle = res.settings.style;
      committedStyleRef.current = savedStyle;
      setStyle(savedStyle);
      applyThemeStyle(savedStyle);
      queryClient.setQueryData(['ui-theme-settings'], res);
      setFeedback({
        tone: 'success',
        msg:
          savedStyle === 'glassmorph'
            ? 'Tema Glassmorphism Cosmic Parallax berhasil disimpan ke akun Anda.'
            : 'Tema Solid Klasik berhasil disimpan ke akun Anda.',
      });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan pengaturan tema.',
      });
    },
  });

  const handleSelectStyle = (next: UiThemeStyle) => {
    setStyle(next);
    applyThemeStyle(next);
    setFeedback(null);
  };

  const handleSelectColorScheme = (next: ThemePreference) => {
    setColorScheme(next);
    applyThemePreference(next);
  };

  const isDirty = style !== committedStyleRef.current;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Tema & Gaya Antarmuka"
        description="Pilih tampilan Solid klasik atau Glassmorphism kosmik dengan latar parallax interaktif."
        actions={
          <div className="flex items-center gap-2">
            <Link to="/dashboard/settings">
              <Button variant="outline" size="sm">
                <ArrowLeft className="h-3.5 w-3.5" />
                Kembali
              </Button>
            </Link>
            <Button
              size="sm"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate(style)}
            >
              <Save className="h-3.5 w-3.5" />
              {saveMutation.isPending ? 'Menyimpan...' : 'Simpan Tema'}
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

      {isDirty ? (
        <AlertBanner
          tone="info"
          message="Pratinjau langsung aktif. Klik 'Simpan Tema' agar gaya tampilan ini tersimpan ke akun Anda."
        />
      ) : null}

      {/* 1. Pilihan Style Antarmuka */}
      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Gaya Permukaan (Surface Style)
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Klik salah satu kartu untuk mencoba pratinjau langsung sebelum menyimpan.
            </p>
          </div>
          <Badge tone={style === 'glassmorph' ? 'info' : 'neutral'}>
            {style === 'glassmorph' ? 'Glassmorphism' : 'Solid'}
          </Badge>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {STYLE_OPTIONS.map((opt) => {
            const active = style === opt.id;
            const isGlass = opt.id === 'glassmorph';
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectStyle(opt.id)}
                className={`group flex flex-col gap-3 rounded-xl border p-4 text-left transition-all ${
                  active
                    ? 'border-primary bg-primary/8 ring-2 ring-primary/25'
                    : 'border-border bg-muted/30 hover:border-primary/40 hover:bg-muted/50'
                }`}
              >
                {/* Mini Visual Preview */}
                <div
                  className="relative h-28 w-full overflow-hidden rounded-lg border border-border/80 p-3"
                  style={
                    isGlass
                      ? {
                          background:
                            'radial-gradient(circle at 20% 20%, rgba(37,99,235,0.28), transparent 55%), radial-gradient(circle at 85% 75%, rgba(139,92,246,0.25), transparent 55%), linear-gradient(180deg, #05091d 0%, #030614 100%)',
                        }
                      : undefined
                  }
                >
                  {isGlass ? (
                    <>
                      <span className="absolute top-3 left-6 h-1 w-1 rounded-full bg-white/80" />
                      <span className="absolute top-8 right-12 h-1.5 w-1.5 rounded-full bg-sky-300/80" />
                      <span className="absolute bottom-5 left-1/3 h-1 w-1 rounded-full bg-indigo-300/75" />
                      <div className="relative flex h-full gap-2">
                        <div className="w-12 rounded-md border border-white/15 bg-slate-900/55 backdrop-blur-md" />
                        <div className="flex flex-1 flex-col gap-2">
                          <div className="h-5 rounded-md border border-white/15 bg-slate-900/55 backdrop-blur-md" />
                          <div className="grid flex-1 grid-cols-2 gap-2">
                            <div className="rounded-md border border-sky-400/35 bg-slate-900/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-md" />
                            <div className="rounded-md border border-white/15 bg-slate-900/55 backdrop-blur-md" />
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="flex h-full gap-2 rounded bg-background p-1.5">
                      <div className="w-12 rounded border border-border bg-card" />
                      <div className="flex flex-1 flex-col gap-2">
                        <div className="h-5 rounded border border-border bg-card" />
                        <div className="grid flex-1 grid-cols-2 gap-2">
                          <div className="rounded border border-border bg-card" />
                          <div className="rounded border border-border bg-card" />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/15 text-primary">
                      {isGlass ? (
                        <Sparkles className="h-3.5 w-3.5" />
                      ) : (
                        <Layers className="h-3.5 w-3.5" />
                      )}
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-foreground">{opt.title}</p>
                      <span className="text-[10px] font-medium text-muted-foreground">
                        {opt.badge}
                      </span>
                    </div>
                  </div>
                  {active ? (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check className="h-3 w-3" />
                    </span>
                  ) : null}
                </div>

                <p className="text-xs leading-relaxed text-muted-foreground">{opt.description}</p>

                <ul className="space-y-1 border-t border-border/70 pt-2 text-[11px] text-muted-foreground">
                  {opt.highlights.map((h) => (
                    <li key={h} className="flex items-center gap-1.5">
                      <span className="h-1 w-1 rounded-full bg-primary" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </button>
            );
          })}
        </div>
      </Card>

      {/* 2. Mode Warna (Sinkron dengan Dropdown Navbar) */}
      <Card className="p-4 sm:p-5">
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-foreground">Mode Warna (Terang / Gelap)</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Mengatur palet warna dasar. Mode Glassmorphism mendukung tampilan Terang maupun Gelap
            kosmik (direkomendasikan Gelap atau Sistem).
          </p>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3">
          {(
            [
              { id: 'system', label: 'Ikuti Sistem', icon: Monitor },
              { id: 'light', label: 'Mode Terang', icon: Sun },
              { id: 'dark', label: 'Mode Gelap', icon: Moon },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = colorScheme === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectColorScheme(item.id)}
                className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-xs font-medium transition ${
                  active
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-muted/30 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </span>
                {active ? <Check className="h-3.5 w-3.5" /> : null}
              </button>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
