import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Navigate } from '@tanstack/react-router';
import {
  RENEWAL_MONTH_OPTIONS,
  type AuthUserDto,
  type BillingConfigDto,
  type SubscriptionInvoiceDto,
  type SubscriptionStatus,
  type UserRole,
} from '@repo/contracts';
import { Banknote, CalendarCheck2, Copy, CreditCard, Loader2, Receipt, Upload } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { AlertBanner, Badge, Button, Card, Input, Label, StatCard } from '@/components/ui';
import { ApiClientError, apiFetch } from '@/lib/api-client';

export const Route = createFileRoute('/dashboard/billing')({
  component: BillingPage,
});

interface TenantBillingSummaryResponse {
  subscription: {
    role: UserRole;
    isActive: boolean;
    monthlyPriceIdr: number;
    subscriptionExpiresAt: string | null;
    subscriptionStatus: SubscriptionStatus;
    daysRemaining: number | null;
  };
  billingConfig: BillingConfigDto;
  invoices: SubscriptionInvoiceDto[];
}

function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function BillingPage() {
  const queryClient = useQueryClient();
  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ user: AuthUserDto }>('/api/auth/me'),
  });

  const isSuperadmin = meQuery.data?.user.role === 'superadmin';

  const billingQuery = useQuery({
    queryKey: ['tenant-billing'],
    queryFn: () => apiFetch<TenantBillingSummaryResponse>('/api/billing/summary'),
    enabled: Boolean(meQuery.data?.user) && !isSuperadmin,
  });

  const [months, setMonths] = useState<number>(1);
  const [paymentNote, setPaymentNote] = useState('');
  const [proofImageData, setProofImageData] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  const renewMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/billing/renew', {
        method: 'POST',
        body: JSON.stringify({
          months,
          paymentNote: paymentNote.trim(),
          proofImageData,
        }),
      }),
    onSuccess: async () => {
      setPaymentNote('');
      setProofImageData(null);
      setFeedback({
        tone: 'success',
        msg: 'Pengajuan perpanjangan langganan terkirim! Menunggu verifikasi oleh Vendor / Superadmin.',
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['tenant-billing'] }),
        queryClient.invalidateQueries({ queryKey: ['auth-me'] }),
      ]);
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal mengirim pengajuan perpanjangan.',
      });
    },
  });

  if (meQuery.data && isSuperadmin) {
    return <Navigate to="/dashboard/admin/tenants" />;
  }

  const sub = billingQuery.data?.subscription;
  const cfg = billingQuery.data?.billingConfig;
  const invoices = billingQuery.data?.invoices ?? [];
  const monthlyPrice = sub?.monthlyPriceIdr ?? meQuery.data?.user.monthlyPriceIdr ?? 100_000;
  const totalAmount = monthlyPrice * months;

  function handleProofUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 850_000) {
      setFeedback({
        tone: 'danger',
        msg: 'Ukuran file bukti transfer maksimal 850 KB.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProofImageData(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!paymentNote.trim()) {
      setFeedback({ tone: 'danger', msg: 'Catatan / referensi transfer wajib diisi.' });
      return;
    }
    renewMutation.mutate();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Billing & Perpanjangan Langganan"
        description="Pantau masa aktif paket Smart Home Anda dan ajukan perpanjangan langganan."
      />

      {feedback ? (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.msg}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Status Paket"
          value={
            sub?.subscriptionStatus === 'active'
              ? 'Aktif'
              : sub?.subscriptionStatus === 'expiring_soon'
                ? 'Segera Habis'
                : 'Kedaluwarsa'
          }
          hint={
            sub?.daysRemaining && sub.daysRemaining > 0
              ? `Sisa masa aktif ${String(sub.daysRemaining)} hari`
              : 'Perpanjang untuk mengaktifkan kembali akses'
          }
          accent={
            sub?.subscriptionStatus === 'active'
              ? 'emerald'
              : sub?.subscriptionStatus === 'expiring_soon'
                ? 'amber'
                : 'rose'
          }
        />
        <StatCard
          label="Berakhir Pada"
          value={
            sub?.subscriptionExpiresAt
              ? new Date(sub.subscriptionExpiresAt).toLocaleDateString('id-ID', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })
              : '-'
          }
          hint="Tanggal akhir periode langganan"
          accent="sky"
        />
        <StatCard
          label="Tarif Khusus Akun Anda"
          value={`${formatIdr(monthlyPrice)}/bln`}
          hint="Harga langganan per bulan sesuai akun"
          accent="emerald"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Form Perpanjangan */}
        <Card className="space-y-4 p-4 lg:col-span-7">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-primary" />
            <h2 className="text-xs font-semibold text-foreground">Ajukan Perpanjangan Paket</h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Pilih Durasi Perpanjangan</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {RENEWAL_MONTH_OPTIONS.map((m) => {
                  const selected = months === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMonths(m)}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        selected
                          ? 'border-primary bg-primary/10 ring-1 ring-primary'
                          : 'border-border bg-muted/30 hover:border-primary/40'
                      }`}
                    >
                      <p className="text-xs font-semibold text-foreground">{String(m)} Bulan</p>
                      <p className="mt-0.5 font-mono text-[11px] text-primary">
                        {formatIdr(monthlyPrice * m)}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs">
              <span className="text-muted-foreground">Total Tagihan ({String(months)} bulan)</span>
              <span className="font-mono text-sm font-bold text-primary">
                {formatIdr(totalAmount)}
              </span>
            </div>

            <div>
              <Label htmlFor="bill-note">Catatan / Referensi Transfer</Label>
              <Input
                id="bill-note"
                required
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
                placeholder="Contoh: Transfer BCA a.n Budi tgl 12 Des jam 20:15"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bill-proof">Bukti Transfer (Opsional, maks 850KB)</Label>
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="bill-proof"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{proofImageData ? 'Ganti Gambar Bukti' : 'Unggah Bukti Transfer'}</span>
                </label>
                <input
                  id="bill-proof"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleProofUpload}
                  className="hidden"
                />
                {proofImageData ? (
                  <span className="text-[11px] text-emerald-400">Gambar bukti siap dikirim</span>
                ) : null}
              </div>
            </div>

            <Button type="submit" size="sm" disabled={renewMutation.isPending}>
              {renewMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CalendarCheck2 className="h-3.5 w-3.5" />
              )}
              {renewMutation.isPending ? 'Mengirim...' : 'Kirim Pengajuan Perpanjangan'}
            </Button>
          </form>
        </Card>

        {/* Info Rekening Pembayaran Vendor */}
        <Card className="space-y-3 p-4 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Banknote className="h-4 w-4 text-emerald-400" />
            <h2 className="text-xs font-semibold text-foreground">Rekening Pembayaran Resmi</h2>
          </div>
          {cfg ? (
            <div className="space-y-2.5 rounded-xl border border-border bg-muted/35 p-3.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Bank / Tujuan</span>
                <span className="font-semibold text-foreground">{cfg.bankName}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">No. Rekening</span>
                <div className="flex items-center gap-1.5">
                  <code className="font-mono font-bold text-primary">{cfg.accountNumber}</code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(cfg.accountNumber);
                      setFeedback({ tone: 'success', msg: 'Nomor rekening disalin.' });
                    }}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                    title="Salin rekening"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Atas Nama</span>
                <span className="font-medium text-foreground">{cfg.accountHolder}</span>
              </div>
              <p className="border-t border-border pt-2 text-[11px] leading-relaxed text-muted-foreground">
                {cfg.paymentInstructions}
              </p>
            </div>
          ) : null}
        </Card>
      </div>

      {/* Riwayat Tagihan */}
      <Card className="space-y-3 p-4">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-primary" />
          <h2 className="text-xs font-semibold text-foreground">
            Riwayat Tagihan &amp; Perpanjangan ({String(invoices.length)})
          </h2>
        </div>
        {invoices.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            Belum ada riwayat pengajuan perpanjangan langganan.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-[11px] text-muted-foreground">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">Tanggal</th>
                  <th className="py-1.5 pr-3 font-medium">Durasi</th>
                  <th className="py-1.5 pr-3 font-medium">Total</th>
                  <th className="py-1.5 pr-3 font-medium">Status</th>
                  <th className="py-1.5 font-medium">Catatan Vendor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="text-[11px]">
                    <td className="whitespace-nowrap py-2 pr-3 text-muted-foreground">
                      {new Date(inv.createdAt).toLocaleString('id-ID')}
                    </td>
                    <td className="py-2 pr-3 font-medium text-foreground">
                      {String(inv.months)} Bulan
                    </td>
                    <td className="py-2 pr-3 font-mono font-semibold text-primary">
                      {formatIdr(inv.totalAmountIdr)}
                    </td>
                    <td className="py-2 pr-3">
                      <Badge
                        tone={
                          inv.status === 'approved'
                            ? 'success'
                            : inv.status === 'rejected'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {inv.status === 'approved'
                          ? 'Disetujui'
                          : inv.status === 'rejected'
                            ? 'Ditolak'
                            : 'Menunggu Verifikasi'}
                      </Badge>
                    </td>
                    <td className="py-2 text-muted-foreground">{inv.reviewedNote ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
