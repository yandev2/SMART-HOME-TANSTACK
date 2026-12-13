import { createFileRoute, Link } from '@tanstack/react-router';
import { KeyRound, Palette, Sliders, Sparkles, Volume2 } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { Card } from '@/components/ui';

export const Route = createFileRoute('/dashboard/settings/')({
  component: SettingsHubPage,
});

const SETTINGS_CARDS = [
  {
    to: '/dashboard/settings/personality',
    title: 'Kepribadian Asisten',
    desc: 'Atur nama panggilan, gender, gaya bicara, dan instruksi karakter asisten.',
    icon: Sliders,
  },
  {
    to: '/dashboard/settings/voice',
    title: 'Suara Gemini TTS',
    desc: 'Pilih suara Gemini 3.8 TTS, atur pitch, kecepatan bicara, dan Warm EQ.',
    icon: Volume2,
  },
  {
    to: '/dashboard/settings/tokens',
    title: 'Token Gemini & Kuota',
    desc: 'Kelola Multi-Token Pool Auto-Failover dan pantau kuota RPD/RPM real-time.',
    icon: KeyRound,
  },
  {
    to: '/dashboard/avatar',
    title: 'Avatar Studio',
    desc: 'Kustomisasi avatar 2D Face Mesh & uji 7 ekspresi emosi.',
    icon: Sparkles,
  },
  {
    to: '/dashboard/settings/theme',
    title: 'Tema & Gaya Antarmuka',
    desc: 'Pilih tampilan Solid klasik atau Glassmorphism kosmik dengan parallax interaktif.',
    icon: Palette,
  },
] as const;

function SettingsHubPage() {
  return (
    <div className="space-y-4">
      <PageHeader
        title="Pengaturan Sistem & Asisten AI"
        description="Pusat konfigurasi kepribadian asisten, suara Gemini TTS, pool API Key, dan avatar."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        {SETTINGS_CARDS.map((item) => {
          const Icon = item.icon;
          return (
            <Link key={item.to} to={item.to}>
              <Card className="h-full p-4 transition-colors hover:border-primary/50 hover:bg-muted/30">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">{item.title}</h2>
                    <p className="mt-1 text-xs text-muted-foreground">{item.desc}</p>
                  </div>
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
