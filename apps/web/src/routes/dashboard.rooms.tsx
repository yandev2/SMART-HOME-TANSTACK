import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
  formatGpioLabel,
  NODEMCU_GPIO_OPTIONS,
  type ControllerDto,
  type DeviceDto,
  type PresetDto,
  type RoomDto,
} from '@repo/contracts';
import { DoorOpen, Lightbulb, Pencil, Plus, Power, Sparkles, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { AlertBanner, Badge, Button, Input, Label, Select } from '@/components/ui';
import { ApiClientError, apiFetch } from '@/lib/api-client';

export const Route = createFileRoute('/dashboard/rooms')({
  component: RoomsAndDevicesPage,
});

function RoomsAndDevicesPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'devices' | 'rooms' | 'presets'>('devices');
  const [search, setSearch] = useState('');
  const [roomFilter, setRoomFilter] = useState('');
  const [stateFilter, setStateFilter] = useState<'all' | 'on' | 'off'>('all');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );

  // Room Modal
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<RoomDto | null>(null);
  const [roomName, setRoomName] = useState('');

  // Device Modal
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [editingDevice, setEditingDevice] = useState<DeviceDto | null>(null);
  const [devName, setDevName] = useState('');
  const [devRoomId, setDevRoomId] = useState('');
  const [devCtrlId, setDevCtrlId] = useState('');
  const [devAliases, setDevAliases] = useState('');
  const [devGpio, setDevGpio] = useState(5);
  const [devActiveLow, setDevActiveLow] = useState(true);

  // Preset Modal
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [editingPreset, setEditingPreset] = useState<PresetDto | null>(null);
  const [presetName, setPresetName] = useState('');
  const [presetRoomId, setPresetRoomId] = useState('');
  const [presetKeywords, setPresetKeywords] = useState('');
  const [presetDeviceIds, setPresetDeviceIds] = useState<string[]>([]);
  const [presetTurnOffOthers, setPresetTurnOffOthers] = useState(true);

  // Confirm Delete
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'device' | 'room' | 'preset';
    id: string;
    name: string;
  } | null>(null);

  const roomsQuery = useQuery({
    queryKey: ['rooms'],
    queryFn: () => apiFetch<{ items: RoomDto[] }>('/api/rooms'),
  });
  const controllersQuery = useQuery({
    queryKey: ['controllers'],
    queryFn: () => apiFetch<{ items: ControllerDto[] }>('/api/controllers'),
  });
  const devicesQuery = useQuery({
    queryKey: ['devices'],
    queryFn: () => apiFetch<{ items: DeviceDto[] }>('/api/devices'),
  });
  const presetsQuery = useQuery({
    queryKey: ['presets'],
    queryFn: () => apiFetch<{ items: PresetDto[] }>('/api/presets'),
  });

  const rooms = roomsQuery.data?.items ?? [];
  const controllers = controllersQuery.data?.items ?? [];
  const devices = devicesQuery.data?.items ?? [];
  const presets = presetsQuery.data?.items ?? [];

  const roomMap = useMemo(() => new Map(rooms.map((r) => [r.id, r.name])), [rooms]);
  const ctrlMap = useMemo(() => new Map(controllers.map((c) => [c.id, c.name])), [controllers]);

  const saveRoomMutation = useMutation({
    mutationFn: () =>
      editingRoom
        ? apiFetch(`/api/rooms/${editingRoom.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ name: roomName }),
          })
        : apiFetch('/api/rooms', {
            method: 'POST',
            body: JSON.stringify({ name: roomName }),
          }),
    onSuccess: async () => {
      setRoomModalOpen(false);
      setFeedback({ tone: 'success', msg: 'Ruangan berhasil disimpan.' });
      await queryClient.invalidateQueries({ queryKey: ['rooms'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan ruangan.',
      });
    },
  });

  const saveDeviceMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: devName,
        roomId: devRoomId || null,
        controllerId: devCtrlId || null,
        aliases: devAliases,
        gpioPin: devGpio,
        activeLow: devActiveLow,
      };
      return editingDevice
        ? apiFetch(`/api/devices/${editingDevice.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : apiFetch('/api/devices', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
    },
    onSuccess: async () => {
      setDeviceModalOpen(false);
      setFeedback({ tone: 'success', msg: 'Perangkat berhasil disimpan.' });
      await queryClient.invalidateQueries({ queryKey: ['devices'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan perangkat.',
      });
    },
  });

  const toggleDeviceMutation = useMutation({
    mutationFn: (d: DeviceDto) =>
      apiFetch(`/api/devices/${d.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isOn: !d.isOn }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['devices'] }),
  });

  const savePresetMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: presetName,
        roomId: presetRoomId || null,
        keywords: presetKeywords,
        deviceIds: presetDeviceIds,
        turnOffOthers: presetTurnOffOthers,
      };
      return editingPreset
        ? apiFetch(`/api/presets/${editingPreset.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : apiFetch('/api/presets', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
    },
    onSuccess: async () => {
      setPresetModalOpen(false);
      setFeedback({ tone: 'success', msg: 'Mode kombinasi berhasil disimpan.' });
      await queryClient.invalidateQueries({ queryKey: ['presets'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menyimpan preset.',
      });
    },
  });

  const activatePresetMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/presets/${id}/activate`, { method: 'POST' }),
    onSuccess: async () => {
      setFeedback({ tone: 'success', msg: 'Mode kombinasi diaktifkan.' });
      await queryClient.invalidateQueries({ queryKey: ['devices'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => {
      if (!deleteTarget) return Promise.resolve();
      const base =
        deleteTarget.kind === 'device'
          ? '/api/devices'
          : deleteTarget.kind === 'room'
            ? '/api/rooms'
            : '/api/presets';
      return apiFetch(`${base}/${deleteTarget.id}`, { method: 'DELETE' });
    },
    onSuccess: async () => {
      setDeleteTarget(null);
      setFeedback({ tone: 'success', msg: 'Data berhasil dihapus.' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['devices'] }),
        queryClient.invalidateQueries({ queryKey: ['rooms'] }),
        queryClient.invalidateQueries({ queryKey: ['presets'] }),
      ]);
    },
  });

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices.filter((d) => {
      const matchQ = !q || d.name.toLowerCase().includes(q) || d.aliases.toLowerCase().includes(q);
      const matchRoom = !roomFilter || d.roomId === roomFilter;
      const matchState =
        stateFilter === 'all' ||
        (stateFilter === 'on' && d.isOn) ||
        (stateFilter === 'off' && !d.isOn);
      return matchQ && matchRoom && matchState;
    });
  }, [devices, search, roomFilter, stateFilter]);

  const activeFilterCount = (roomFilter ? 1 : 0) + (stateFilter !== 'all' ? 1 : 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Ruangan, Perangkat Relay & Preset"
        description="Kelola pemetaan ruangan, channel GPIO NodeMCU, serta Mode Kombinasi untuk AI."
        actions={
          <div className="flex items-center gap-2">
            {tab === 'rooms' ? (
              <Button
                size="sm"
                onClick={() => {
                  setEditingRoom(null);
                  setRoomName('');
                  setRoomModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Ruangan
              </Button>
            ) : tab === 'presets' ? (
              <Button
                size="sm"
                onClick={() => {
                  setEditingPreset(null);
                  setPresetName('');
                  setPresetRoomId('');
                  setPresetKeywords('');
                  setPresetDeviceIds([]);
                  setPresetTurnOffOthers(true);
                  setPresetModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Buat Mode Kombinasi
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => {
                  setEditingDevice(null);
                  setDevName('');
                  setDevRoomId('');
                  setDevCtrlId('');
                  setDevAliases('');
                  setDevGpio(5);
                  setDevActiveLow(true);
                  setDeviceModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Perangkat
              </Button>
            )}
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

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'devices', label: 'Perangkat Relay', icon: Lightbulb },
          { id: 'rooms', label: 'Ruangan', icon: DoorOpen },
          { id: 'presets', label: 'Mode Kombinasi', icon: Sparkles },
        ]}
      />

      {tab === 'devices' ? (
        <>
          <TableFilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Cari perangkat atau alias..."
            activeFilterCount={activeFilterCount}
            onReset={() => {
              setSearch('');
              setRoomFilter('');
              setStateFilter('all');
            }}
            filterModalContent={
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label>Ruangan</Label>
                  <Select value={roomFilter} onChange={(e) => setRoomFilter(e.target.value)}>
                    <option value="">Semua Ruangan</option>
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Status Daya</Label>
                  <Select
                    value={stateFilter}
                    onChange={(e) => setStateFilter(e.target.value as 'all' | 'on' | 'off')}
                  >
                    <option value="all">Semua</option>
                    <option value="on">Menyala (ON)</option>
                    <option value="off">Mati (OFF)</option>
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
                    <th className="px-3.5 py-2.5">Perangkat</th>
                    <th className="px-3.5 py-2.5">Ruangan</th>
                    <th className="px-3.5 py-2.5">NodeMCU &amp; Pin</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredDevices.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-3.5 py-6 text-center text-xs text-muted-foreground"
                      >
                        Tidak ada perangkat yang cocok.
                      </td>
                    </tr>
                  ) : (
                    filteredDevices.map((d) => (
                      <tr key={d.id} className="hover:bg-muted/35">
                        <td className="px-3.5 py-2.5">
                          <p className="font-semibold text-foreground">{d.name}</p>
                          {d.aliases ? (
                            <p className="text-[11px] text-muted-foreground">Alias: {d.aliases}</p>
                          ) : null}
                        </td>
                        <td className="px-3.5 py-2.5 text-muted-foreground">
                          {d.roomId ? (roomMap.get(d.roomId) ?? '-') : 'Tanpa Ruangan'}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <p className="text-foreground">
                            {d.controllerId ? (ctrlMap.get(d.controllerId) ?? '-') : 'Simulasi'}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {formatGpioLabel(d.gpioPin)} •{' '}
                            {d.activeLow ? 'Active LOW' : 'Active HIGH'}
                          </p>
                        </td>
                        <td className="px-3.5 py-2.5">
                          <button
                            type="button"
                            onClick={() => toggleDeviceMutation.mutate(d)}
                            className="inline-flex items-center"
                          >
                            <Badge tone={d.isOn ? 'success' : 'neutral'}>
                              <Power className="mr-1 h-2.5 w-2.5" />
                              {d.isOn ? 'ON' : 'OFF'}
                            </Badge>
                          </button>
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditingDevice(d);
                                setDevName(d.name);
                                setDevRoomId(d.roomId ?? '');
                                setDevCtrlId(d.controllerId ?? '');
                                setDevAliases(d.aliases);
                                setDevGpio(d.gpioPin);
                                setDevActiveLow(d.activeLow);
                                setDeviceModalOpen(true);
                              }}
                            >
                              <Pencil className="h-3 w-3" />
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() =>
                                setDeleteTarget({ kind: 'device', id: d.id, name: d.name })
                              }
                            >
                              <Trash2 className="h-3 w-3" />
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
        </>
      ) : null}

      {tab === 'rooms' ? (
        <div className="dms-table-wrapper">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/50 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th className="px-3.5 py-2.5">Nama Ruangan</th>
                  <th className="px-3.5 py-2.5">Jumlah Perangkat</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rooms.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="px-3.5 py-6 text-center text-xs text-muted-foreground"
                    >
                      Belum ada ruangan.
                    </td>
                  </tr>
                ) : (
                  rooms.map((r) => (
                    <tr key={r.id} className="hover:bg-muted/35">
                      <td className="px-3.5 py-2.5 font-semibold text-foreground">{r.name}</td>
                      <td className="px-3.5 py-2.5 text-muted-foreground">
                        {String(devices.filter((d) => d.roomId === r.id).length)} perangkat
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingRoom(r);
                              setRoomName(r.name);
                              setRoomModalOpen(true);
                            }}
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              setDeleteTarget({ kind: 'room', id: r.id, name: r.name })
                            }
                          >
                            <Trash2 className="h-3 w-3" />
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

      {tab === 'presets' ? (
        <div className="dms-table-wrapper">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/50 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th className="px-3.5 py-2.5">Nama Mode</th>
                  <th className="px-3.5 py-2.5">Ruangan</th>
                  <th className="px-3.5 py-2.5">Target Nyala</th>
                  <th className="px-3.5 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {presets.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-3.5 py-6 text-center text-xs text-muted-foreground"
                    >
                      Belum ada Mode Kombinasi / Preset.
                    </td>
                  </tr>
                ) : (
                  presets.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/35">
                      <td className="px-3.5 py-2.5">
                        <p className="font-semibold text-foreground">{p.name}</p>
                        {p.keywords ? (
                          <p className="text-[11px] text-muted-foreground">
                            Kata kunci: {p.keywords}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3.5 py-2.5 text-muted-foreground">
                        {p.roomId ? (roomMap.get(p.roomId) ?? '-') : 'Semua Ruangan'}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Badge tone="info">{String(p.deviceIds.length)} Perangkat</Badge>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button size="sm" onClick={() => activatePresetMutation.mutate(p.id)}>
                            <Sparkles className="h-3 w-3" />
                            Aktifkan
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingPreset(p);
                              setPresetName(p.name);
                              setPresetRoomId(p.roomId ?? '');
                              setPresetKeywords(p.keywords);
                              setPresetDeviceIds([...p.deviceIds]);
                              setPresetTurnOffOthers(p.turnOffOthers);
                              setPresetModalOpen(true);
                            }}
                          >
                            <Pencil className="h-3 w-3" />
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() =>
                              setDeleteTarget({ kind: 'preset', id: p.id, name: p.name })
                            }
                          >
                            <Trash2 className="h-3 w-3" />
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

      {/* Room Modal */}
      <FormDialog
        open={roomModalOpen}
        onOpenChange={setRoomModalOpen}
        title={editingRoom ? 'Ubah Nama Ruangan' : 'Tambah Ruangan'}
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Nama Ruangan</Label>
            <Input
              placeholder="Contoh: Ruang Tamu"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setRoomModalOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={!roomName.trim() || saveRoomMutation.isPending}
              onClick={() => saveRoomMutation.mutate()}
            >
              Simpan
            </Button>
          </div>
        </div>
      </FormDialog>

      {/* Device Modal */}
      <FormDialog
        open={deviceModalOpen}
        onOpenChange={setDeviceModalOpen}
        title={editingDevice ? 'Edit Perangkat Relay' : 'Tambah Perangkat Relay'}
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Nama Perangkat</Label>
            <Input
              placeholder="Contoh: Lampu Utama"
              value={devName}
              onChange={(e) => setDevName(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <Label>Ruangan</Label>
              <Select value={devRoomId} onChange={(e) => setDevRoomId(e.target.value)}>
                <option value="">Tanpa Ruangan</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Unit NodeMCU</Label>
              <Select value={devCtrlId} onChange={(e) => setDevCtrlId(e.target.value)}>
                <option value="">Mode Simulasi</option>
                {controllers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <Label>Pin GPIO ESP8266</Label>
              <Select value={String(devGpio)} onChange={(e) => setDevGpio(Number(e.target.value))}>
                {NODEMCU_GPIO_OPTIONS.map((g) => (
                  <option key={g.pin} value={String(g.pin)}>
                    {g.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Tipe Relay</Label>
              <Select
                value={devActiveLow ? 'low' : 'high'}
                onChange={(e) => setDevActiveLow(e.target.value === 'low')}
              >
                <option value="low">Active LOW (Umum)</option>
                <option value="high">Active HIGH</option>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Alias / Kata Panggilan AI (Opsional)</Label>
            <Input
              placeholder="Pisahkan dengan koma: lampu depan, teras"
              value={devAliases}
              onChange={(e) => setDevAliases(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setDeviceModalOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={!devName.trim() || saveDeviceMutation.isPending}
              onClick={() => saveDeviceMutation.mutate()}
            >
              Simpan
            </Button>
          </div>
        </div>
      </FormDialog>

      {/* Preset Modal */}
      <FormDialog
        open={presetModalOpen}
        onOpenChange={setPresetModalOpen}
        title={editingPreset ? 'Edit Mode Kombinasi' : 'Buat Mode Kombinasi / Preset'}
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Nama Mode</Label>
            <Input
              placeholder="Contoh: Mode Tidur / Mode Gaming"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Ruangan (Opsional)</Label>
            <Select value={presetRoomId} onChange={(e) => setPresetRoomId(e.target.value)}>
              <option value="">Semua Ruangan</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Kata Kunci Pemicu AI</Label>
            <Input
              placeholder="Contoh: mau tidur, istirahat, gaming"
              value={presetKeywords}
              onChange={(e) => setPresetKeywords(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Perangkat yang Dinyalakan</Label>
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
              {devices.map((d) => {
                const checked = presetDeviceIds.includes(d.id);
                return (
                  <label key={d.id} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setPresetDeviceIds((prev) =>
                          checked ? prev.filter((x) => x !== d.id) : [...prev, d.id],
                        )
                      }
                    />
                    <span>{d.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={presetTurnOffOthers}
              onChange={(e) => setPresetTurnOffOthers(e.target.checked)}
            />
            <span>Matikan perangkat lain di ruangan yang sama</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setPresetModalOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              disabled={!presetName.trim() || savePresetMutation.isPending}
              onClick={() => savePresetMutation.mutate()}
            >
              Simpan
            </Button>
          </div>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Hapus Data?"
        description={`Yakin ingin menghapus "${deleteTarget?.name ?? ''}"?`}
        confirmLabel="Hapus"
        destructive
        isLoading={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate()}
      />
    </div>
  );
}
