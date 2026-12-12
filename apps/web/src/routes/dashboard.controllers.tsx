import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { isControllerOnline, type ControllerDto, type DeviceDto } from '@repo/contracts';
import { Copy, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { AlertBanner, Badge, Button, Input, Label, Select } from '@/components/ui';
import { ApiClientError, apiFetch } from '@/lib/api-client';

export const Route = createFileRoute('/dashboard/controllers')({
  component: ControllersPage,
});

function ControllersPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ControllerDto | null>(null);
  const [name, setName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<ControllerDto | null>(null);
  const [confirmRegen, setConfirmRegen] = useState<ControllerDto | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  const controllersQuery = useQuery({
    queryKey: ['controllers'],
    queryFn: () => apiFetch<{ items: ControllerDto[] }>('/api/controllers'),
  });

  const devicesQuery = useQuery({
    queryKey: ['devices'],
    queryFn: () => apiFetch<{ items: DeviceDto[] }>('/api/devices'),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editing) {
        return apiFetch(`/api/controllers/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ name }),
        });
      }
      return apiFetch('/api/controllers', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
    },
    onSuccess: async () => {
      setModalOpen(false);
      setEditing(null);
      setName('');
      setFeedback({ tone: 'success', msg: 'Data NodeMCU berhasil disimpan.' });
      await queryClient.invalidateQueries({ queryKey: ['controllers'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan NodeMCU.',
      });
    },
  });

  const regenMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/controllers/${id}/regenerate-token`, { method: 'POST' }),
    onSuccess: async () => {
      setConfirmRegen(null);
      setFeedback({ tone: 'success', msg: 'Device Token baru berhasil dibuat.' });
      await queryClient.invalidateQueries({ queryKey: ['controllers'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/controllers/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setConfirmDelete(null);
      setFeedback({ tone: 'success', msg: 'NodeMCU berhasil dihapus.' });
      await queryClient.invalidateQueries({ queryKey: ['controllers'] });
    },
  });

  const controllers = controllersQuery.data?.items ?? [];
  const devices = devicesQuery.data?.items ?? [];

  const filtered = useMemo(() => {
    return controllers.filter((c) => {
      const matchSearch =
        !search.trim() || c.name.toLowerCase().includes(search.trim().toLowerCase());
      const online = isControllerOnline(c.lastSeen);
      const matchStatus =
        statusFilter === 'all' ||
        (statusFilter === 'online' && online) ||
        (statusFilter === 'offline' && !online);
      return matchSearch && matchStatus;
    });
  }, [controllers, search, statusFilter]);

  const activeFilterCount = statusFilter === 'all' ? 0 : 1;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Unit Hardware NodeMCU Relay"
        description="Kelola mikrokontroler ESP8266 dan Device Token untuk endpoint /api/iot/sync."
        actions={
          <Button
            size="sm"
            onClick={() => {
              setEditing(null);
              setName('');
              setModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah NodeMCU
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

      <TableFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nama NodeMCU..."
        activeFilterCount={activeFilterCount}
        onReset={() => {
          setSearch('');
          setStatusFilter('all');
        }}
        filterModalContent={
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Status Koneksi</Label>
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'online' | 'offline')}
              >
                <option value="all">Semua Status</option>
                <option value="online">Online (Sync &lt; 30 dtk)</option>
                <option value="offline">Offline</option>
              </Select>
            </div>
          </div>
        }
      />

      <div className="dms-table-wrapper">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/50 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-3.5 py-2.5">Nama Unit</th>
                <th className="px-3.5 py-2.5">Status</th>
                <th className="px-3.5 py-2.5">Perangkat</th>
                <th className="px-3.5 py-2.5">Device Token</th>
                <th className="px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3.5 py-6 text-center text-xs text-muted-foreground">
                    Belum ada unit NodeMCU yang cocok.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const online = isControllerOnline(c.lastSeen);
                  const linkedCount = devices.filter((d) => d.controllerId === c.id).length;
                  return (
                    <tr key={c.id} className="hover:bg-muted/35">
                      <td className="px-3.5 py-2.5 font-semibold text-foreground">{c.name}</td>
                      <td className="px-3.5 py-2.5">
                        <Badge tone={online ? 'success' : 'danger'}>
                          {online ? 'Online' : 'Offline'}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5 text-muted-foreground">
                        {String(linkedCount)} Relay
                      </td>
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
                            {c.apiToken.slice(0, 12)}...{c.apiToken.slice(-6)}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(c.apiToken);
                              setFeedback({ tone: 'success', msg: 'Device Token disalin.' });
                            }}
                            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                            title="Salin Token"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditing(c);
                              setName(c.name);
                              setModalOpen(true);
                            }}
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setConfirmRegen(c)}
                            title="Buat Ulang Token"
                          >
                            <RefreshCw className="h-3 w-3" />
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => setConfirmDelete(c)}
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

      <FormDialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editing ? 'Ubah Nama NodeMCU' : 'Tambah Unit NodeMCU'}
        description="Satu unit NodeMCU dapat mengontrol 1 hingga banyak channel relay sekaligus."
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Nama NodeMCU</Label>
            <Input
              placeholder="Contoh: NodeMCU Ruang Tamu"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={!name.trim() || saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              {saveMutation.isPending ? 'Menyimpan...' : 'Simpan'}
            </Button>
          </div>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={Boolean(confirmRegen)}
        onOpenChange={(open) => {
          if (!open) setConfirmRegen(null);
        }}
        title="Buat Ulang Device Token?"
        description="Token lama akan langsung tidak berlaku. Anda harus memperbarui token baru di Portal Wi-Fi NodeMCU."
        confirmLabel="Buat Token Baru"
        isLoading={regenMutation.isPending}
        onConfirm={() => {
          if (confirmRegen) regenMutation.mutate(confirmRegen.id);
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        title="Hapus Unit NodeMCU?"
        description={`Unit "${confirmDelete?.name ?? ''}" akan dihapus. Perangkat relay terkait akan menjadi Mode Simulasi.`}
        confirmLabel="Hapus"
        destructive
        isLoading={deleteMutation.isPending}
        onConfirm={() => {
          if (confirmDelete) deleteMutation.mutate(confirmDelete.id);
        }}
      />
    </div>
  );
}
