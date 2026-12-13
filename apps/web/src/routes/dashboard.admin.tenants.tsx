import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Navigate } from '@tanstack/react-router';
import type {
  AuthUserDto,
  BillingConfigDto,
  SubscriptionInvoiceDto,
  TenantSummaryDto,
} from '@repo/contracts';
import {
  Banknote,
  CheckCircle2,
  Eye,
  Loader2,
  Pencil,
  Receipt,
  Save,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  CurrencyInput,
  DatePicker,
  Input,
  Label,
  StatCard,
} from '@/components/ui';
import { ApiClientError, apiFetch, resolveApiUrl } from '@/lib/api-client';

export const Route = createFileRoute('/dashboard/admin/tenants')({
  component: AdminTenantsPage,
});

interface AdminTenantsResponse {
  items: TenantSummaryDto[];
  invoices: SubscriptionInvoiceDto[];
  billingConfig: BillingConfigDto;
}

function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function addDaysToDateInput(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function addMonthsToDateInput(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

function toDateInputValue(iso: string | null): string {
  if (!iso) return addMonthsToDateInput(1);
  return iso.slice(0, 10);
}

function AdminTenantsPage() {
  const queryClient = useQueryClient();
  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<{ user: AuthUserDto }>('/api/auth/me'),
  });

  const isSuperadmin = meQuery.data?.user.role === 'superadmin';

  const adminQuery = useQuery({
    queryKey: ['admin-tenants'],
    queryFn: () => apiFetch<AdminTenantsResponse>('/api/admin/tenants'),
    enabled: isSuperadmin,
  });

  const [tab, setTab] = useState<'tenants' | 'invoices' | 'bank'>('tenants');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  // Form Tenant Modal
  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState<TenantSummaryDto | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [monthlyPriceIdr, setMonthlyPriceIdr] = useState(100_000);
  const [expiresAtDate, setExpiresAtDate] = useState(addMonthsToDateInput(1));
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete Tenant Confirm
  const [deleteTarget, setDeleteTarget] = useState<TenantSummaryDto | null>(null);

  // Proof Image Preview Modal
  const [previewInvoice, setPreviewInvoice] = useState<SubscriptionInvoiceDto | null>(null);

  // Billing Config Form
  const [bankName, setBankName] = useState('BCA');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [paymentInstructions, setPaymentInstructions] = useState('');

  useEffect(() => {
    const cfg = adminQuery.data?.billingConfig;
    if (!cfg) return;
    setBankName(cfg.bankName);
    setAccountNumber(cfg.accountNumber);
    setAccountHolder(cfg.accountHolder);
    setPaymentInstructions(cfg.paymentInstructions);
  }, [adminQuery.data?.billingConfig]);

  const saveTenantMutation = useMutation({
    mutationFn: async () => {
      if (editingTenant) {
        return apiFetch(`/api/admin/tenants/${editingTenant.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fullName: fullName.trim(),
            ...(password.trim() ? { password: password.trim() } : {}),
            monthlyPriceIdr,
            subscriptionExpiresAt: expiresAtDate,
            isActive,
          }),
        });
      }
      return apiFetch('/api/admin/tenants', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          monthlyPriceIdr,
          subscriptionExpiresAt: expiresAtDate,
          isActive,
        }),
      });
    },
    onSuccess: async () => {
      setTenantModalOpen(false);
      setFormError(null);
      setFeedback({
        tone: 'success',
        msg: editingTenant
          ? 'Data & paket langganan tenant diperbarui.'
          : 'Akun tenant baru berhasil didaftarkan.',
      });
      await queryClient.invalidateQueries({ queryKey: ['admin-tenants'] });
    },
    onError: (err) => {
      setFormError(
        err instanceof ApiClientError || err instanceof Error
          ? err.message
          : 'Gagal menyimpan akun tenant.',
      );
    },
  });

  const deleteTenantMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/admin/tenants/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleteTarget(null);
      setFeedback({ tone: 'success', msg: 'Akun tenant dihapus.' });
      await queryClient.invalidateQueries({ queryKey: ['admin-tenants'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menghapus tenant.',
      });
    },
  });

  const reviewInvoiceMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      apiFetch(`/api/admin/invoices/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          reviewedNote:
            decision === 'approved'
              ? 'Pembayaran terverifikasi oleh vendor.'
              : 'Bukti transfer tidak valid / ditolak.',
        }),
      }),
    onSuccess: async (_, vars) => {
      setFeedback({
        tone: 'success',
        msg:
          vars.decision === 'approved'
            ? 'Pembayaran disetujui & masa aktif tenant otomatis diperpanjang.'
            : 'Pengajuan perpanjangan ditolak.',
      });
      await queryClient.invalidateQueries({ queryKey: ['admin-tenants'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal memproses tagihan.',
      });
    },
  });

  const saveConfigMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/billing-config', {
        method: 'PUT',
        body: JSON.stringify({ bankName, accountNumber, accountHolder, paymentInstructions }),
      }),
    onSuccess: async () => {
      setFeedback({ tone: 'success', msg: 'Pengaturan rekening transfer vendor disimpan.' });
      await queryClient.invalidateQueries({ queryKey: ['admin-tenants'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan rekening vendor.',
      });
    },
  });

  if (meQuery.data && !isSuperadmin) {
    return <Navigate to="/dashboard" />;
  }

  const tenants = adminQuery.data?.items ?? [];
  const invoices = adminQuery.data?.invoices ?? [];
  const activeTenants = tenants.filter(
    (t) =>
      t.isActive && (t.subscriptionStatus === 'active' || t.subscriptionStatus === 'expiring_soon'),
  ).length;
  const expiredTenants = tenants.filter(
    (t) => !t.isActive || t.subscriptionStatus === 'expired' || t.subscriptionStatus === 'inactive',
  ).length;
  const pendingInvoicesCount = invoices.filter((inv) => inv.status === 'pending').length;

  function openAddTenant() {
    setEditingTenant(null);
    setFullName('');
    setEmail('');
    setPassword('');
    setMonthlyPriceIdr(100_000);
    setExpiresAtDate(addMonthsToDateInput(1));
    setIsActive(true);
    setFormError(null);
    setTenantModalOpen(true);
  }

  function openEditTenant(t: TenantSummaryDto) {
    setEditingTenant(t);
    setFullName(t.fullName);
    setEmail(t.email);
    setPassword('');
    setMonthlyPriceIdr(t.monthlyPriceIdr);
    setExpiresAtDate(toDateInputValue(t.subscriptionExpiresAt));
    setIsActive(t.isActive);
    setFormError(null);
    setTenantModalOpen(true);
  }

  function handleSaveTenant(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    saveTenantMutation.mutate();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Manajemen User (Tenant SaaS)"
        description="Daftarkan pelanggan Smart Home baru, atur harga langganan khusus per user, masa aktif, dan verifikasi perpanjangan."
        actions={
          <Button size="sm" onClick={openAddTenant}>
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            Daftarkan User Baru
          </Button>
        }
      />

      {feedback ? (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.msg}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      {/* Stat Cards khusus di halaman Manajemen User */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Tenant"
          value={String(tenants.length)}
          hint="Akun pelanggan terdaftar"
          accent="sky"
        />
        <StatCard
          label="Tenant Aktif"
          value={String(activeTenants)}
          hint="Langganan berjalan normal"
          accent="emerald"
        />
        <StatCard
          label="Kedaluwarsa / Nonaktif"
          value={String(expiredTenants)}
          hint="Perlu perpanjangan langganan"
          accent="rose"
        />
        <StatCard
          label="Tagihan Pending"
          value={String(pendingInvoicesCount)}
          hint="Menunggu verifikasi vendor"
          accent="amber"
        />
      </div>

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'tenants', label: `Daftar Tenant (${String(tenants.length)})`, icon: Users },
          {
            id: 'invoices',
            label: `Verifikasi Pembayaran${pendingInvoicesCount > 0 ? ` (${String(pendingInvoicesCount)})` : ''}`,
            icon: Receipt,
          },
          { id: 'bank', label: 'Rekening Vendor', icon: Banknote },
        ]}
      />

      {tab === 'tenants' ? (
        <div className="dms-table-wrapper">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/50 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th className="px-3.5 py-2.5">Pelanggan / Tenant</th>
                  <th className="px-3.5 py-2.5">Harga / Bulan</th>
                  <th className="px-3.5 py-2.5">Masa Langganan</th>
                  <th className="px-3.5 py-2.5">Perangkat</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {tenants.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                    >
                      Belum ada akun tenant. Klik &ldquo;Daftarkan User Baru&rdquo; untuk membuat
                      akun pelanggan pertama.
                    </td>
                  </tr>
                ) : (
                  tenants.map((t) => (
                    <tr key={t.id} className="hover:bg-muted/35">
                      <td className="px-3.5 py-2.5">
                        <p className="font-semibold text-foreground">{t.fullName}</p>
                        <p className="text-[11px] text-muted-foreground">{t.email}</p>
                      </td>
                      <td className="px-3.5 py-2.5 font-mono font-semibold text-foreground">
                        {formatIdr(t.monthlyPriceIdr)}
                      </td>
                      <td className="px-3.5 py-2.5 text-[11px]">
                        <p className="font-medium text-foreground">
                          {t.subscriptionExpiresAt
                            ? new Date(t.subscriptionExpiresAt).toLocaleDateString('id-ID', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })
                            : '-'}
                        </p>
                        <p className="text-muted-foreground">
                          {t.daysRemaining && t.daysRemaining > 0
                            ? `Sisa ${String(t.daysRemaining)} hari`
                            : 'Sudah berakhir'}
                        </p>
                      </td>
                      <td className="px-3.5 py-2.5 text-[11px] text-muted-foreground">
                        {String(t.deviceCount)} Relay • {String(t.wledCount)} WLED
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Badge
                          tone={
                            t.subscriptionStatus === 'active'
                              ? 'success'
                              : t.subscriptionStatus === 'expiring_soon'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {t.subscriptionStatus === 'active'
                            ? 'Aktif'
                            : t.subscriptionStatus === 'expiring_soon'
                              ? 'Segera Habis'
                              : !t.isActive
                                ? 'Nonaktif'
                                : 'Kedaluwarsa'}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEditTenant(t)}
                            title="Edit Tenant & Harga"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => setDeleteTarget(t)}
                            title="Hapus Tenant"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === 'invoices' ? (
        <div className="dms-table-wrapper">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/50 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th className="px-3.5 py-2.5">Tanggal</th>
                  <th className="px-3.5 py-2.5">Tenant</th>
                  <th className="px-3.5 py-2.5">Paket &amp; Nominal</th>
                  <th className="px-3.5 py-2.5">Catatan / Bukti</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5 text-right">Verifikasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {invoices.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-3.5 py-8 text-center text-xs text-muted-foreground"
                    >
                      Belum ada pengajuan perpanjangan langganan.
                    </td>
                  </tr>
                ) : (
                  invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-muted/35">
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-[11px] text-muted-foreground">
                        {new Date(inv.createdAt).toLocaleString('id-ID')}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <p className="font-semibold text-foreground">{inv.userFullName}</p>
                        <p className="text-[11px] text-muted-foreground">{inv.userEmail}</p>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <p className="font-semibold text-foreground">{String(inv.months)} Bulan</p>
                        <p className="font-mono text-[11px] text-primary">
                          {formatIdr(inv.totalAmountIdr)}
                        </p>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <p className="max-w-[200px] truncate text-[11px] text-foreground">
                          {inv.paymentNote}
                        </p>
                        {inv.proofImageData ? (
                          <button
                            type="button"
                            onClick={() => setPreviewInvoice(inv)}
                            className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-primary hover:underline"
                          >
                            <Eye className="h-3 w-3" />
                            Lihat Bukti Transfer
                          </button>
                        ) : null}
                      </td>
                      <td className="px-3.5 py-2.5">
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
                              : 'Pending'}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        {inv.status === 'pending' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              disabled={reviewInvoiceMutation.isPending}
                              onClick={() =>
                                reviewInvoiceMutation.mutate({ id: inv.id, decision: 'approved' })
                              }
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Setujui
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={reviewInvoiceMutation.isPending}
                              onClick={() =>
                                reviewInvoiceMutation.mutate({ id: inv.id, decision: 'rejected' })
                              }
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Tolak
                            </Button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">Selesai</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === 'bank' ? (
        <Card className="max-w-xl space-y-3.5 p-4">
          <h2 className="text-xs font-semibold text-foreground">
            Pengaturan Rekening Pembayaran Vendor
          </h2>
          <p className="text-[11px] text-muted-foreground">
            Informasi ini akan ditampilkan pada menu Billing seluruh akun tenant saat melakukan
            perpanjangan langganan.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="cfg-bank">Nama Bank / E-Wallet</Label>
              <Input id="cfg-bank" value={bankName} onChange={(e) => setBankName(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="cfg-acc-num">Nomor Rekening</Label>
              <Input
                id="cfg-acc-num"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="cfg-holder">Atas Nama</Label>
            <Input
              id="cfg-holder"
              value={accountHolder}
              onChange={(e) => setAccountHolder(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="cfg-inst">Instruksi Pembayaran</Label>
            <textarea
              id="cfg-inst"
              rows={3}
              value={paymentInstructions}
              onChange={(e) => setPaymentInstructions(e.target.value)}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-primary focus:outline-none"
            />
          </div>
          <Button
            size="sm"
            disabled={saveConfigMutation.isPending}
            onClick={() => saveConfigMutation.mutate()}
          >
            <Save className="h-3.5 w-3.5" />
            {saveConfigMutation.isPending ? 'Menyimpan...' : 'Simpan Rekening Vendor'}
          </Button>
        </Card>
      ) : null}

      {/* Modal Tambah / Edit Tenant */}
      <FormDialog
        open={tenantModalOpen}
        onOpenChange={(open) => {
          if (!saveTenantMutation.isPending) setTenantModalOpen(open);
        }}
        title={
          editingTenant ? `Edit Tenant — ${editingTenant.fullName}` : 'Daftarkan User Tenant Baru'
        }
        description="Atur kredensial login, tarif bulanan khusus user, serta batas akhir masa langganan."
      >
        <form onSubmit={handleSaveTenant} className="space-y-3.5">
          {formError ? (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-destructive-fg">
              {formError}
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="t-name">Nama Lengkap</Label>
              <Input
                id="t-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Contoh: Budi Santoso"
              />
            </div>
            <div>
              <Label htmlFor="t-email">Email</Label>
              <Input
                id="t-email"
                type="email"
                required
                disabled={Boolean(editingTenant)}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="pelanggan@domain.com"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="t-pass">
                {editingTenant ? 'Password Baru (Opsional)' : 'Password Awal'}
              </Label>
              <Input
                id="t-pass"
                type="password"
                required={!editingTenant}
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={editingTenant ? 'Kosongkan jika tidak diubah' : 'Minimal 6 karakter'}
              />
            </div>
            <div>
              <Label htmlFor="t-price">Harga Langganan / Bulan (Rp)</Label>
              <CurrencyInput
                id="t-price"
                required
                value={monthlyPriceIdr}
                onChange={setMonthlyPriceIdr}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="t-exp">Masa Aktif Langganan Hingga</Label>
              <div className="flex flex-wrap gap-1">
                {[
                  { label: 'Trial 7H', fn: () => addDaysToDateInput(7) },
                  { label: '+1 Bln', fn: () => addMonthsToDateInput(1) },
                  { label: '+3 Bln', fn: () => addMonthsToDateInput(3) },
                  { label: '+6 Bln', fn: () => addMonthsToDateInput(6) },
                  { label: '+1 Thn', fn: () => addMonthsToDateInput(12) },
                ].map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    onClick={() => setExpiresAtDate(q.fn())}
                    className="rounded-md border border-border px-2 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>
            <DatePicker id="t-exp" required value={expiresAtDate} onChange={setExpiresAtDate} />
          </div>

          <label className="flex items-center gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <span>Akun aktif (dapat login ke platform)</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={saveTenantMutation.isPending}
              onClick={() => setTenantModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={saveTenantMutation.isPending}>
              {saveTenantMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : null}
              {editingTenant ? 'Simpan Perubahan' : 'Daftarkan Tenant'}
            </Button>
          </div>
        </form>
      </FormDialog>

      {/* Preview Bukti Transfer */}
      <FormDialog
        open={Boolean(previewInvoice)}
        onOpenChange={(open) => {
          if (!open) setPreviewInvoice(null);
        }}
        title={`Bukti Transfer — ${previewInvoice?.userFullName ?? ''}`}
      >
        {previewInvoice?.proofImageData ? (
          <div className="space-y-3">
            <img
              src={
                previewInvoice.proofImageData.startsWith('/')
                  ? resolveApiUrl(previewInvoice.proofImageData)
                  : previewInvoice.proofImageData
              }
              alt="Bukti transfer"
              className="max-h-[420px] w-full rounded-xl border border-border object-contain"
            />
            <p className="text-xs text-muted-foreground">{previewInvoice.paymentNote}</p>
          </div>
        ) : null}
      </FormDialog>

      {/* Confirm Hapus Tenant */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Hapus Akun Tenant?"
        description={`Akun "${deleteTarget?.fullName ?? ''}" (${deleteTarget?.email ?? ''}) beserta seluruh perangkat & jadwalnya akan dihapus permanen.`}
        confirmLabel="Hapus Tenant"
        destructive
        isLoading={deleteTenantMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteTenantMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
