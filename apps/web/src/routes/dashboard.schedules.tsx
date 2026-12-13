import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
  SCHEDULE_DAYS_OPTIONS,
  SCHEDULE_TIMEZONE_OPTIONS,
  WLED_EFFECT_OPTIONS,
  type DeviceDto,
  type DeviceScheduleDto,
  type RoomDto,
  type ScheduleAction,
  type ScheduleExecutionLogDto,
  type ScheduleKind,
  type ScheduleTargetType,
  type ScheduleWorkerStatusDto,
  type WledDeviceDto,
  type WledEffect,
} from '@repo/contracts';
import {
  CalendarClock,
  Clock,
  DoorOpen,
  History,
  Lightbulb,
  Loader2,
  Palette,
  Pause,
  Pencil,
  Play,
  Plus,
  Power,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { AlertBanner, Badge, Button, Card, Input, Label, Select, StatCard } from '@/components/ui';
import { ApiClientError, apiFetch } from '@/lib/api-client';

export const Route = createFileRoute('/dashboard/schedules')({
  component: SchedulesPage,
});

interface SchedulesResponse {
  items: DeviceScheduleDto[];
  logs: ScheduleExecutionLogDto[];
  workerStatus: ScheduleWorkerStatusDto;
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKENDS = [0, 6];

function formatDaysLabel(days: readonly number[], runOnce: boolean): string {
  if (runOnce) return 'Sekali Saja';
  const set = new Set(days);
  if (set.size === 7) return 'Setiap Hari';
  if (set.size === 5 && WEEKDAYS.every((d) => set.has(d))) return 'Senin – Jumat';
  if (set.size === 2 && WEEKENDS.every((d) => set.has(d))) return 'Akhir Pekan';
  return SCHEDULE_DAYS_OPTIONS.filter((opt) => set.has(opt.value))
    .map((opt) => opt.shortLabel)
    .join(', ');
}

function SchedulesPage() {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<DeviceScheduleDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeviceScheduleDto | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [targetType, setTargetType] = useState<ScheduleTargetType>('device');
  const [deviceId, setDeviceId] = useState('');
  const [wledDeviceId, setWledDeviceId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [scheduleKind, setScheduleKind] = useState<ScheduleKind>('on_off_window');
  const [singleAction, setSingleAction] = useState<ScheduleAction>('on');
  const [turnOnTime, setTurnOnTime] = useState('18:00');
  const [turnOffTime, setTurnOffTime] = useState('06:00');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(ALL_DAYS);
  const [runOnce, setRunOnce] = useState(false);
  const [timezone, setTimezone] = useState('Asia/Jakarta');
  const [useWledCustom, setUseWledCustom] = useState(false);
  const [wledColorHex, setWledColorHex] = useState('#38BDF8');
  const [wledBrightness, setWledBrightness] = useState(180);
  const [wledEffect, setWledEffect] = useState<WledEffect>('solid');

  const schedulesQuery = useQuery({
    queryKey: ['schedules'],
    queryFn: () => apiFetch<SchedulesResponse>('/api/schedules'),
    refetchInterval: 15_000,
  });

  const devicesQuery = useQuery({
    queryKey: ['devices'],
    queryFn: () => apiFetch<{ items: DeviceDto[] }>('/api/devices'),
  });

  const wledQuery = useQuery({
    queryKey: ['wled-devices'],
    queryFn: () => apiFetch<{ items: WledDeviceDto[] }>('/api/wled/devices'),
  });

  const roomsQuery = useQuery({
    queryKey: ['rooms'],
    queryFn: () => apiFetch<{ items: RoomDto[] }>('/api/rooms'),
  });

  const schedules = schedulesQuery.data?.items ?? [];
  const logs = schedulesQuery.data?.logs ?? [];
  const workerStatus = schedulesQuery.data?.workerStatus;
  const devices = devicesQuery.data?.items ?? [];
  const wleds = wledQuery.data?.items ?? [];
  const rooms = roomsQuery.data?.items ?? [];

  const deviceMap = new Map(devices.map((d) => [d.id, d.name]));
  const wledMap = new Map(wleds.map((w) => [w.id, w.name]));
  const roomMap = new Map(rooms.map((r) => [r.id, r.name]));

  const activeCount = schedules.filter((s) => s.isEnabled).length;

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: name.trim(),
        targetType,
        deviceId: targetType === 'device' ? deviceId || null : null,
        wledDeviceId: targetType === 'wled' ? wledDeviceId || null : null,
        roomId: targetType === 'room' ? roomId || null : null,
        scheduleKind,
        singleAction,
        turnOnTime,
        turnOffTime: scheduleKind === 'on_off_window' ? turnOffTime : null,
        daysOfWeek,
        runOnce,
        timezone,
        wledPayload:
          targetType === 'wled' && useWledCustom
            ? {
                colorHex: wledColorHex,
                brightness: wledBrightness,
                effect: wledEffect,
              }
            : null,
        isEnabled: editingSchedule ? editingSchedule.isEnabled : true,
      };

      if (editingSchedule) {
        return apiFetch(`/api/schedules/${editingSchedule.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/api/schedules', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      setModalOpen(false);
      setFormError(null);
      setFeedback({
        tone: 'success',
        msg: editingSchedule
          ? 'Jadwal perangkat berhasil diperbarui.'
          : 'Jadwal perangkat berhasil dibuat & disinkronkan ke cache worker.',
      });
      await queryClient.invalidateQueries({ queryKey: ['schedules'] });
    },
    onError: (err) => {
      setFormError(
        err instanceof ApiClientError || err instanceof Error
          ? err.message
          : 'Gagal menyimpan jadwal.',
      );
    },
  });

  const toggleEnabledMutation = useMutation({
    mutationFn: (schedule: DeviceScheduleDto) =>
      apiFetch(`/api/schedules/${schedule.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !schedule.isEnabled }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['schedules'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal mengubah status jadwal.',
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/schedules/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleteTarget(null);
      setFeedback({ tone: 'success', msg: 'Jadwal perangkat dihapus.' });
      await queryClient.invalidateQueries({ queryKey: ['schedules'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menghapus jadwal.',
      });
    },
  });

  const testMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: ScheduleAction }) =>
      apiFetch<{ ok: boolean; message: string }>(`/api/schedules/${id}/test`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      }),
    onSuccess: async (res) => {
      setFeedback({
        tone: res.ok ? 'success' : 'danger',
        msg: res.message,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['schedules'] }),
        queryClient.invalidateQueries({ queryKey: ['devices'] }),
        queryClient.invalidateQueries({ queryKey: ['wled-devices'] }),
      ]);
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menjalankan uji jadwal.',
      });
    },
  });

  function openCreateModal() {
    setEditingSchedule(null);
    const defaultDevice = devices[0]?.id ?? '';
    const defaultWled = wleds[0]?.id ?? '';
    const defaultRoom = rooms[0]?.id ?? '';
    setTargetType(defaultDevice ? 'device' : defaultWled ? 'wled' : 'room');
    setDeviceId(defaultDevice);
    setWledDeviceId(defaultWled);
    setRoomId(defaultRoom);
    setName(
      devices[0]?.name
        ? `Jadwal ${devices[0].name}`
        : wleds[0]?.name
          ? `Jadwal ${wleds[0].name}`
          : '',
    );
    setScheduleKind('on_off_window');
    setSingleAction('on');
    setTurnOnTime('18:00');
    setTurnOffTime('06:00');
    setDaysOfWeek(ALL_DAYS);
    setRunOnce(false);
    setTimezone('Asia/Jakarta');
    setUseWledCustom(false);
    setWledColorHex('#38BDF8');
    setWledBrightness(180);
    setWledEffect('solid');
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(sc: DeviceScheduleDto) {
    setEditingSchedule(sc);
    setName(sc.name);
    setTargetType(sc.targetType);
    setDeviceId(sc.deviceId ?? devices[0]?.id ?? '');
    setWledDeviceId(sc.wledDeviceId ?? wleds[0]?.id ?? '');
    setRoomId(sc.roomId ?? rooms[0]?.id ?? '');
    setScheduleKind(sc.scheduleKind);
    setSingleAction(sc.singleAction);
    setTurnOnTime(sc.turnOnTime);
    setTurnOffTime(sc.turnOffTime ?? '06:00');
    setDaysOfWeek([...sc.daysOfWeek]);
    setRunOnce(sc.runOnce);
    setTimezone(sc.timezone);
    setUseWledCustom(Boolean(sc.wledPayload));
    setWledColorHex(sc.wledPayload?.colorHex ?? '#38BDF8');
    setWledBrightness(sc.wledPayload?.brightness ?? 180);
    setWledEffect(sc.wledPayload?.effect ?? 'solid');
    setFormError(null);
    setModalOpen(true);
  }

  function toggleDay(dayValue: number) {
    setDaysOfWeek((prev) => {
      if (prev.includes(dayValue)) {
        return prev.length > 1 ? prev.filter((d) => d !== dayValue) : prev;
      }
      return [...prev, dayValue].sort((a, b) => a - b);
    });
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Nama jadwal wajib diisi.');
      return;
    }
    saveMutation.mutate();
  }

  const resolveTargetDisplay = (sc: DeviceScheduleDto) => {
    if (sc.targetType === 'device') {
      return {
        label: deviceMap.get(sc.deviceId ?? '') ?? 'Switch Relay',
        kindLabel: 'Switch Relay',
        Icon: Lightbulb,
      };
    }
    if (sc.targetType === 'wled') {
      return {
        label: wledMap.get(sc.wledDeviceId ?? '') ?? 'Lampu WLED',
        kindLabel: 'Smart LED WLED',
        Icon: Palette,
      };
    }
    return {
      label: roomMap.get(sc.roomId ?? '') ?? 'Ruangan',
      kindLabel: 'Seluruh Ruangan',
      Icon: DoorOpen,
    };
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Jadwal Otomatis Perangkat"
        description="Atur jam nyala dan mati otomatis untuk Switch Relay, Lampu WLED, maupun satu ruangan penuh melalui Background Worker."
        actions={
          <Button size="sm" onClick={openCreateModal}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Buat Jadwal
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

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Jadwal Aktif"
          value={String(activeCount)}
          hint="Aturan berjalan otomatis"
          accent="emerald"
        />
        <StatCard
          label="Total Jadwal"
          value={String(schedules.length)}
          hint="Tersimpan di PostgreSQL & Cache"
          accent="sky"
        />
        <StatCard
          label="Background Worker"
          value={workerStatus?.online ? 'Online' : 'Offline'}
          hint={
            workerStatus?.online
              ? workerStatus.mode === 'bullmq-redis'
                ? 'BullMQ + Redis Cache Aktif'
                : 'Local Ticker (Dev Mode)'
              : 'Jalankan @repo/worker untuk eksekusi otomatis'
          }
          accent={workerStatus?.online ? 'emerald' : 'amber'}
        />
      </div>

      {/* Tips AI */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-violet-500/25 bg-violet-500/10 p-3.5 text-xs text-foreground">
        <Sparkles
          className="mt-0.5 h-4 w-4 shrink-0 [color:light-dark(#7c3aed,#c4b5fd)]"
          aria-hidden="true"
        />
        <p className="leading-relaxed">
          <strong>Bisa Lewat Suara &amp; Chat AI:</strong> Cukup ketik atau ucapkan ke Asisten{' '}
          <em>
            &quot;Jadwalkan lampu teras menyala setiap jam 18:00 dan mati setiap jam 06:00&quot;
          </em>{' '}
          atau <em>&quot;Matikan kipas kamar jam 23:30&quot;</em> — AI akan membuat jadwal dan
          menyinkronkannya langsung ke worker.
        </p>
      </div>

      {schedules.length === 0 ? (
        <Card className="p-8 text-center">
          <CalendarClock className="mx-auto h-9 w-9 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-foreground">
            Belum ada jadwal otomatis perangkat
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            Klik &quot;Buat Jadwal&quot; di atas atau perintahkan Asisten AI untuk menyalakan dan
            mematikan lampu secara terjadwal.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {schedules.map((sc) => {
            const target = resolveTargetDisplay(sc);
            const TargetIcon = target.Icon;
            return (
              <Card key={sc.id} className="flex flex-col justify-between gap-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/50 text-primary">
                      <TargetIcon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-semibold text-foreground">
                          {sc.name}
                        </h3>
                        <Badge tone={sc.isEnabled ? 'success' : 'neutral'}>
                          {sc.isEnabled ? 'Aktif' : 'Dijeda'}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {target.kindLabel}:{' '}
                        <span className="font-medium text-foreground">{target.label}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      size="sm"
                      variant="outline"
                      title={sc.isEnabled ? 'Jeda jadwal' : 'Aktifkan jadwal'}
                      onClick={() => toggleEnabledMutation.mutate(sc)}
                      disabled={toggleEnabledMutation.isPending}
                    >
                      {sc.isEnabled ? (
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      title="Edit jadwal"
                      onClick={() => openEditModal(sc)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      title="Hapus jadwal"
                      onClick={() => setDeleteTarget(sc)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs">
                  <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  {sc.scheduleKind === 'on_off_window' ? (
                    <span className="font-medium text-foreground">
                      Nyala <code className="text-emerald-400">{sc.turnOnTime}</code> → Mati{' '}
                      <code className="text-rose-400">{sc.turnOffTime}</code>
                    </span>
                  ) : (
                    <span className="font-medium text-foreground">
                      {sc.singleAction === 'on' ? 'Nyalakan' : 'Matikan'} pada{' '}
                      <code className="text-primary">{sc.turnOnTime}</code>
                    </span>
                  )}
                  <span className="text-muted-foreground">•</span>
                  <span className="text-[11px] text-muted-foreground">
                    {formatDaysLabel(sc.daysOfWeek, sc.runOnce)}
                  </span>
                  <span className="text-muted-foreground">•</span>
                  <span className="text-[11px] text-muted-foreground">{sc.timezone}</span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-muted-foreground">
                    {sc.lastExecutedAt
                      ? `Terakhir jalan: ${new Date(sc.lastExecutedAt).toLocaleString('id-ID')} (${sc.lastStatus ?? 'ok'})`
                      : 'Belum pernah dieksekusi'}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {sc.scheduleKind === 'on_off_window' ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={testMutation.isPending}
                          onClick={() => testMutation.mutate({ id: sc.id, action: 'on' })}
                        >
                          <Power className="h-3 w-3 text-emerald-400" />
                          Uji ON
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={testMutation.isPending}
                          onClick={() => testMutation.mutate({ id: sc.id, action: 'off' })}
                        >
                          <Power className="h-3 w-3 text-rose-400" />
                          Uji OFF
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={testMutation.isPending}
                        onClick={() => testMutation.mutate({ id: sc.id, action: sc.singleAction })}
                      >
                        <Power className="h-3 w-3 text-primary" />
                        Uji {sc.singleAction.toUpperCase()}
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Riwayat Eksekusi Worker */}
      {logs.length > 0 ? (
        <Card className="space-y-3 p-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-xs font-semibold text-foreground">
              Riwayat Eksekusi Terbaru ({logs.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] text-muted-foreground">
                  <th className="py-1.5 pr-3 font-medium">Waktu</th>
                  <th className="py-1.5 pr-3 font-medium">Jadwal</th>
                  <th className="py-1.5 pr-3 font-medium">Aksi</th>
                  <th className="py-1.5 pr-3 font-medium">Status</th>
                  <th className="py-1.5 pr-3 font-medium">Sumber</th>
                  <th className="py-1.5 font-medium">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {logs.map((log) => (
                  <tr key={log.id} className="text-[11px]">
                    <td className="whitespace-nowrap py-2 pr-3 text-muted-foreground">
                      {new Date(log.executedAt).toLocaleString('id-ID')}
                    </td>
                    <td className="py-2 pr-3 font-medium text-foreground">{log.scheduleName}</td>
                    <td className="py-2 pr-3">
                      <Badge tone={log.action === 'on' ? 'success' : 'neutral'}>
                        {log.action.toUpperCase()}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3">
                      <Badge tone={log.status === 'success' ? 'success' : 'danger'}>
                        {log.status === 'success' ? 'Sukses' : 'Gagal'}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3 font-mono text-[10px] text-muted-foreground">
                      {log.source}
                    </td>
                    <td className="py-2 text-muted-foreground">{log.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {/* FormDialog Tambah / Edit Jadwal */}
      <FormDialog
        open={modalOpen}
        onOpenChange={(open) => {
          if (!saveMutation.isPending) setModalOpen(open);
        }}
        title={editingSchedule ? 'Ubah Jadwal Perangkat' : 'Buat Jadwal Perangkat Baru'}
        description="Worker akan menjalankan jadwal ini secara otomatis sesuai jam dan zona waktu yang dipilih."
      >
        <form onSubmit={handleFormSubmit} className="space-y-3.5">
          {formError ? (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-destructive-fg">
              {formError}
            </p>
          ) : null}

          <div>
            <Label htmlFor="sched-name">Nama Jadwal</Label>
            <Input
              id="sched-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Lampu Teras Malam"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="sched-target-type">Jenis Target</Label>
              <Select
                id="sched-target-type"
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as ScheduleTargetType)}
              >
                <option value="device">Switch Relay (Lampu / Kipas)</option>
                <option value="wled">Lampu WLED (WS2812 RGB)</option>
                <option value="room">Seluruh Perangkat di 1 Ruangan</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="sched-target-id">Target Perangkat / Ruangan</Label>
              {targetType === 'device' ? (
                <Select
                  id="sched-target-id"
                  value={deviceId}
                  onChange={(e) => setDeviceId(e.target.value)}
                >
                  {devices.length === 0 ? (
                    <option value="">Belum ada perangkat switch</option>
                  ) : (
                    devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))
                  )}
                </Select>
              ) : targetType === 'wled' ? (
                <Select
                  id="sched-target-id"
                  value={wledDeviceId}
                  onChange={(e) => setWledDeviceId(e.target.value)}
                >
                  {wleds.length === 0 ? (
                    <option value="">Belum ada unit WLED</option>
                  ) : (
                    wleds.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))
                  )}
                </Select>
              ) : (
                <Select
                  id="sched-target-id"
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                >
                  {rooms.length === 0 ? (
                    <option value="">Belum ada ruangan</option>
                  ) : (
                    rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))
                  )}
                </Select>
              )}
            </div>
          </div>

          <div>
            <Label>Mode Penjadwalan</Label>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <Button
                type="button"
                size="sm"
                variant={scheduleKind === 'on_off_window' ? 'primary' : 'outline'}
                onClick={() => setScheduleKind('on_off_window')}
              >
                Nyala &amp; Mati Otomatis (Jam X – Y)
              </Button>
              <Button
                type="button"
                size="sm"
                variant={scheduleKind === 'single' ? 'primary' : 'outline'}
                onClick={() => setScheduleKind('single')}
              >
                Satu Aksi Tunggal (ON / OFF)
              </Button>
            </div>
          </div>

          {scheduleKind === 'on_off_window' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="sched-on-time">Jam Menyala</Label>
                <Input
                  id="sched-on-time"
                  type="time"
                  required
                  value={turnOnTime}
                  onChange={(e) => setTurnOnTime(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="sched-off-time">Jam Mati</Label>
                <Input
                  id="sched-off-time"
                  type="time"
                  required
                  value={turnOffTime}
                  onChange={(e) => setTurnOffTime(e.target.value)}
                />
              </div>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="sched-single-action">Aksi</Label>
                <Select
                  id="sched-single-action"
                  value={singleAction}
                  onChange={(e) => setSingleAction(e.target.value as ScheduleAction)}
                >
                  <option value="on">Nyalakan (ON)</option>
                  <option value="off">Matikan (OFF)</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="sched-single-time">Jam Eksekusi</Label>
                <Input
                  id="sched-single-time"
                  type="time"
                  required
                  value={turnOnTime}
                  onChange={(e) => setTurnOnTime(e.target.value)}
                />
              </div>
            </div>
          )}

          {targetType === 'wled' ? (
            <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
              <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={useWledCustom}
                  onChange={(e) => setUseWledCustom(e.target.checked)}
                />
                <span>Terapkan Warna &amp; Efek Khusus WLED Saat Menyala</span>
              </label>
              {useWledCustom ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="sched-wled-color">Warna ({wledColorHex})</Label>
                    <input
                      id="sched-wled-color"
                      type="color"
                      value={wledColorHex}
                      onChange={(e) => setWledColorHex(e.target.value.toUpperCase())}
                      className="h-9 w-full cursor-pointer rounded-lg border border-border bg-card p-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="sched-wled-effect">Efek</Label>
                    <Select
                      id="sched-wled-effect"
                      value={wledEffect}
                      onChange={(e) => setWledEffect(e.target.value as WledEffect)}
                    >
                      {WLED_EFFECT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="sched-wled-bri">
                      Kecerahan ({Math.round((wledBrightness / 255) * 100)}%)
                    </Label>
                    <input
                      id="sched-wled-bri"
                      type="range"
                      min={1}
                      max={255}
                      value={wledBrightness}
                      onChange={(e) => setWledBrightness(Number(e.target.value))}
                      className="mt-2 w-full accent-primary"
                    />
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>Hari Aktif</Label>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setRunOnce(false);
                    setDaysOfWeek(ALL_DAYS);
                  }}
                  className="rounded-md border border-border px-2 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
                >
                  Setiap Hari
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunOnce(false);
                    setDaysOfWeek(WEEKDAYS);
                  }}
                  className="rounded-md border border-border px-2 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
                >
                  Sen–Jum
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunOnce(false);
                    setDaysOfWeek(WEEKENDS);
                  }}
                  className="rounded-md border border-border px-2 py-0.5 text-[10px] text-muted-foreground hover:text-foreground"
                >
                  Sab–Min
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SCHEDULE_DAYS_OPTIONS.map((d) => {
                const active = daysOfWeek.includes(d.value);
                return (
                  <Button
                    key={d.value}
                    type="button"
                    size="sm"
                    disabled={runOnce}
                    variant={active && !runOnce ? 'primary' : 'outline'}
                    onClick={() => toggleDay(d.value)}
                  >
                    {d.shortLabel}
                  </Button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="sched-tz">Zona Waktu</Label>
              <Select id="sched-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                {SCHEDULE_TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz.id} value={tz.id}>
                    {tz.label}
                  </option>
                ))}
              </Select>
            </div>
            <label className="mt-5 flex items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={runOnce}
                onChange={(e) => setRunOnce(e.target.checked)}
              />
              <span>Jalankan sekali saja (auto-nonaktif setelah selesai)</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={saveMutation.isPending}
              onClick={() => setModalOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              {editingSchedule ? 'Simpan Perubahan' : 'Simpan Jadwal'}
            </Button>
          </div>
        </form>
      </FormDialog>

      {/* Confirm Delete */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Hapus Jadwal Perangkat?"
        description={`Jadwal "${deleteTarget?.name ?? ''}" dan riwayat lognya akan dihapus permanen.`}
        confirmLabel="Hapus Jadwal"
        destructive
        isLoading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
