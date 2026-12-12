import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowLeft, KeyRound, Plus, RefreshCw, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { AlertBanner, Badge, Button, Card, Input, Label, StatCard } from '@/components/ui';
import {
  WeeklyTokenChartWidget,
  type WeeklySummaryDto,
  type WeeklyUsageDayDto,
} from '@/features/settings/WeeklyTokenChartWidget';
import { ApiClientError, apiFetch } from '@/lib/api-client';

export const Route = createFileRoute('/dashboard/settings/tokens')({
  component: TokensAndQuotaPage,
});

interface ApiKeyItem {
  readonly id: string;
  readonly label: string;
  readonly maskedKey: string;
  readonly priority: number;
  readonly isPrimary: boolean;
}

interface QuotaReport {
  readonly hasApiKey: boolean;
  readonly tokenCount: number;
  readonly readyTokensCount: number;
  readonly status: 'no-key' | 'cooldown' | 'ready';
  readonly rpd: {
    readonly used: number;
    readonly remaining: number;
    readonly limit: number;
    readonly percentRemaining: number;
    readonly breakdown: {
      readonly chatAndVoice: number;
      readonly voiceTestPreview: number;
    };
  };
  readonly rpm: {
    readonly used: number;
    readonly remaining: number;
    readonly limit: number;
  };
  readonly tokensToday: {
    readonly used: number;
    readonly remaining: number;
    readonly limit: number;
  };
  readonly tokens: readonly {
    readonly id: string;
    readonly label: string;
    readonly maskedKey: string;
    readonly status: 'ready' | 'cooldown' | 'exhausted';
    readonly cooldownRemainingSec: number;
    readonly usedToday: number;
    readonly used7d: number;
    readonly tokens7d: number;
    readonly limitToday: number;
    readonly lastError: string | null;
  }[];
  readonly weeklyUsage: readonly WeeklyUsageDayDto[];
  readonly weeklySummary: WeeklySummaryDto;
  readonly reset: { readonly resetWibLabel: string };
}

function TokensAndQuotaPage() {
  const queryClient = useQueryClient();
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [makePrimary, setMakePrimary] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ApiKeyItem | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  const keysQuery = useQuery({
    queryKey: ['api-keys'],
    queryFn: () => apiFetch<{ keys: ApiKeyItem[]; maxTokens: number }>('/api/settings/api-key'),
  });

  const quotaQuery = useQuery({
    queryKey: ['quota-report'],
    queryFn: () => apiFetch<QuotaReport>('/api/settings/quota'),
  });

  const addMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/settings/api-key', {
        method: 'POST',
        body: JSON.stringify({ apiKey: newKey, label: newLabel || undefined, makePrimary }),
      }),
    onSuccess: async () => {
      setAddModalOpen(false);
      setNewKey('');
      setNewLabel('');
      setMakePrimary(false);
      setFeedback({ tone: 'success', msg: 'Token Gemini terverifikasi dan disimpan.' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['api-keys'] }),
        queryClient.invalidateQueries({ queryKey: ['quota-report'] }),
      ]);
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menambah token Gemini.',
      });
    },
  });

  const patchMutation = useMutation({
    mutationFn: (payload: { id: string; action: 'set-primary' | 'reset-cooldown' }) =>
      apiFetch('/api/settings/api-key', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['api-keys'] }),
        queryClient.invalidateQueries({ queryKey: ['quota-report'] }),
      ]);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/settings/api-key?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setConfirmDelete(null);
      setFeedback({ tone: 'success', msg: 'Token berhasil dihapus.' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['api-keys'] }),
        queryClient.invalidateQueries({ queryKey: ['quota-report'] }),
      ]);
    },
  });

  const keys = keysQuery.data?.keys ?? [];
  const q = quotaQuery.data;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pool Token Gemini & Monitor Kuota"
        description="Enkripsi AES-256-GCM per akun dengan Auto-Failover Multi-Token & cache Redis."
        actions={
          <div className="flex items-center gap-2">
            <Link to="/dashboard/settings">
              <Button variant="outline" size="sm">
                <ArrowLeft className="h-3.5 w-3.5" />
                Kembali
              </Button>
            </Link>
            <Button size="sm" onClick={() => setAddModalOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Tambah Token Gemini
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

      {q ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              label="Sisa Kuota Harian (RPD)"
              value={`${String(q.rpd.remaining)} / ${String(q.rpd.limit)}`}
              hint={`Reset pukul ${q.reset.resetWibLabel} (${String(q.rpd.percentRemaining)}% tersisa)`}
              accent="emerald"
            />
            <StatCard
              label="Kuota Menit Ini (RPM)"
              value={`${String(q.rpm.remaining)} / ${String(q.rpm.limit)}`}
              hint={`Terpakai ${String(q.rpm.used)} req/menit`}
              accent="sky"
            />
            <StatCard
              label="Token Siap Pakai"
              value={`${String(q.readyTokensCount)} / ${String(q.tokenCount)}`}
              hint={`Status pool: ${q.status.toUpperCase()}`}
              accent="amber"
            />
          </div>

          <WeeklyTokenChartWidget
            weeklyUsage={q.weeklyUsage}
            weeklySummary={q.weeklySummary}
            tokensToday={q.tokensToday}
            rpdBreakdown={q.rpd.breakdown}
            resetWibLabel={q.reset.resetWibLabel}
          />
        </>
      ) : null}

      <div className="dms-table-wrapper">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-3.5 py-2.5">Prioritas &amp; Label</th>
                <th className="px-3.5 py-2.5">API Key</th>
                <th className="px-3.5 py-2.5">Pemakaian Hari Ini</th>
                <th className="px-3.5 py-2.5">Pemakaian 7 Hari</th>
                <th className="px-3.5 py-2.5">Status</th>
                <th className="px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {keys.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3.5 py-6 text-center text-xs text-muted-foreground">
                    Belum ada token Gemini terdaftar. Klik &ldquo;Tambah Token Gemini&rdquo; untuk
                    memulai.
                  </td>
                </tr>
              ) : (
                keys.map((k) => {
                  const stat = q?.tokens.find((t) => t.id === k.id);
                  const usedToday = stat?.usedToday ?? 0;
                  const limitToday = stat?.limitToday ?? 1500;
                  const usedPct = Math.min(
                    100,
                    Math.round((usedToday / Math.max(1, limitToday)) * 100),
                  );
                  return (
                    <tr key={k.id} className="hover:bg-muted/35">
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-center gap-2">
                          <KeyRound className="h-3.5 w-3.5 text-primary" />
                          <span className="font-semibold text-foreground">{k.label}</span>
                          {k.isPrimary ? <Badge tone="info">Utama</Badge> : null}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {k.maskedKey}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="w-32 space-y-1">
                          <div className="flex justify-between font-mono text-[11px]">
                            <span className="text-foreground">{String(usedToday)} req</span>
                            <span className="text-muted-foreground">/ {String(limitToday)}</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: `${String(usedPct)}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-muted-foreground">
                        {String(stat?.used7d ?? 0)} req
                        <span className="ml-1 text-[10px]">
                          (~{Math.round((stat?.tokens7d ?? 0) / 1000)}K tok)
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="space-y-0.5">
                          <Badge
                            tone={
                              stat?.status === 'cooldown'
                                ? 'warning'
                                : stat?.status === 'exhausted'
                                  ? 'danger'
                                  : 'success'
                            }
                          >
                            {stat?.status === 'cooldown'
                              ? `cooldown (${String(stat.cooldownRemainingSec)}s)`
                              : (stat?.status ?? 'ready')}
                          </Badge>
                          {stat?.lastError && stat.status !== 'ready' ? (
                            <p className="max-w-[180px] truncate text-[10px] text-muted-foreground">
                              {stat.lastError}
                            </p>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          {!k.isPrimary ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                patchMutation.mutate({ id: k.id, action: 'set-primary' })
                              }
                              title="Jadikan Utama"
                            >
                              <Star className="h-3 w-3" />
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              patchMutation.mutate({ id: k.id, action: 'reset-cooldown' })
                            }
                            title="Reset Cooldown"
                          >
                            <RefreshCw className="h-3 w-3" />
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => setConfirmDelete(k)}
                            title="Hapus"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Card className="p-3.5 text-xs text-muted-foreground">
        Setiap API Key yang ditambahkan diverifikasi langsung ke Google Gemini API sebelum
        dienkripsi dengan AES-256-GCM. Jika token utama mencapai batas RPM/RPD, sistem otomatis
        beralih ke token cadangan berikutnya.
      </Card>

      <FormDialog
        open={addModalOpen}
        onOpenChange={setAddModalOpen}
        title="Tambah Token Gemini Baru"
        description="Dapatkan API Key gratis dari Google AI Studio (aistudio.google.com/apikey)."
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Gemini API Key</Label>
            <Input
              type="password"
              placeholder="AIza..."
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Label Token (Opsional)</Label>
            <Input
              placeholder="Contoh: Akun Google Cadangan #2"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={makePrimary}
              onChange={(e) => setMakePrimary(e.target.checked)}
            />
            <span>Jadikan sebagai Token Utama (Prioritas #1)</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setAddModalOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={!newKey.trim() || addMutation.isPending}
              onClick={() => addMutation.mutate()}
            >
              {addMutation.isPending ? 'Memverifikasi...' : 'Verifikasi & Simpan'}
            </Button>
          </div>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        title="Hapus Token Gemini?"
        description={`Token "${confirmDelete?.label ?? ''}" akan dihapus dari akun Anda.`}
        confirmLabel="Hapus Token"
        destructive
        isLoading={deleteMutation.isPending}
        onConfirm={() => {
          if (confirmDelete) deleteMutation.mutate(confirmDelete.id);
        }}
      />
    </div>
  );
}
