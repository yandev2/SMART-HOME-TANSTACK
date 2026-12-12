import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  ASSISTANT_STYLE_OPTIONS,
  type AssistantGender,
  type AssistantProfile,
} from '@repo/contracts';
import { ArrowLeft, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { AlertBanner, Button, Card, Input, Label, Select } from '@/components/ui';
import AssistantAvatar from '@/features/avatar/AssistantAvatar';
import { ApiClientError, apiFetch } from '@/lib/api-client';

export const Route = createFileRoute('/dashboard/settings/personality')({
  component: PersonalitySettingsPage,
});

function PersonalitySettingsPage() {
  const queryClient = useQueryClient();
  const profileQuery = useQuery({
    queryKey: ['assistant-profile'],
    queryFn: () => apiFetch<{ profile: AssistantProfile }>('/api/settings/assistant'),
  });

  const [name, setName] = useState('Surya');
  const [gender, setGender] = useState<AssistantGender>('laki-laki');
  const [styles, setStyles] = useState<string[]>(['santai', 'ceria']);
  const [description, setDescription] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  useEffect(() => {
    const p = profileQuery.data?.profile;
    if (!p) return;
    setName(p.name);
    setGender(p.gender);
    setStyles([...p.styles]);
    setDescription(p.description);
  }, [profileQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ profile: AssistantProfile }>('/api/settings/assistant', {
        method: 'PUT',
        body: JSON.stringify({ name, gender, styles, description }),
      }),
    onSuccess: async () => {
      setFeedback({
        tone: 'success',
        msg: 'Kepribadian asisten berhasil diperbarui dan langsung aktif di seluruh percakapan & suara AI.',
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['assistant-profile'] }),
        queryClient.invalidateQueries({ queryKey: ['voice-settings'] }),
      ]);
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan pengaturan.',
      });
    },
  });

  const styleLabelMap = new Map(ASSISTANT_STYLE_OPTIONS.map((opt) => [opt.id, opt.label]));
  const profile = profileQuery.data?.profile;

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Kepribadian Asisten AI — ${name.trim() || profile?.name || 'Surya'}`}
        description="Ubah nama panggilan, gender, gaya bicara, dan instruksi respons asisten Smart Home."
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

      <div className="grid items-start gap-5 lg:grid-cols-12">
        <Card className="space-y-4 p-4 lg:col-span-8">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Nama Asisten</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
            </div>
            <div className="space-y-1.5">
              <Label>Gender</Label>
              <Select value={gender} onChange={(e) => setGender(e.target.value as AssistantGender)}>
                <option value="laki-laki">Laki-laki</option>
                <option value="perempuan">Perempuan</option>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Gaya Bicara</Label>
            <div className="flex flex-wrap gap-1.5">
              {ASSISTANT_STYLE_OPTIONS.map((opt) => {
                const active = styles.includes(opt.id);
                return (
                  <Button
                    key={opt.id}
                    type="button"
                    size="sm"
                    variant={active ? 'primary' : 'outline'}
                    onClick={() =>
                      setStyles((prev) =>
                        active
                          ? prev.length > 1
                            ? prev.filter((s) => s !== opt.id)
                            : prev
                          : [...prev, opt.id],
                      )
                    }
                  >
                    {opt.label}
                  </Button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Instruksi Tambahan (Opsional)</Label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Panggil saya Bos, gunakan bahasa santai sehari-hari..."
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-none"
            />
          </div>

          <Button
            size="sm"
            disabled={!name.trim() || saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
          >
            <Save className="h-3.5 w-3.5" />
            {saveMutation.isPending ? 'Menyimpan...' : 'Simpan Kepribadian'}
          </Button>
        </Card>

        <Card className="space-y-3 p-4 lg:sticky lg:top-6 lg:col-span-4">
          <div className="flex items-center gap-3">
            <AssistantAvatar
              gender={gender}
              mouthLevel={0}
              isSpeaking={false}
              avatarMode={profile?.avatarMode ?? 'default'}
              customAvatar={profile?.customAvatar ?? null}
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">
                {name.trim() || 'Surya'}
              </p>
              <p className="text-xs text-muted-foreground">
                {gender === 'perempuan' ? 'Perempuan' : 'Laki-laki'}
              </p>
            </div>
          </div>

          <div className="space-y-1.5 border-t border-border pt-3">
            <p className="text-[11px] font-medium text-foreground">Gaya Bicara Aktif:</p>
            <div className="flex flex-wrap gap-1">
              {styles.map((id) => (
                <span
                  key={id}
                  className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-400"
                >
                  {styleLabelMap.get(id) ?? id}
                </span>
              ))}
            </div>
          </div>

          {description.trim() ? (
            <div className="space-y-1 border-t border-border pt-3">
              <p className="text-[11px] font-medium text-foreground">Instruksi Kustom:</p>
              <p className="line-clamp-4 text-xs leading-relaxed text-muted-foreground">
                {description.trim()}
              </p>
            </div>
          ) : null}

          <div className="border-t border-border pt-3 text-[11px] text-muted-foreground">
            Ingin ubah tampilan visual atau mimik wajahnya?{' '}
            <Link to="/dashboard/avatar" className="font-semibold text-primary hover:underline">
              Buka Studio Karakter →
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
