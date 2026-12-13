import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import {
  getDefaultVoiceSettings,
  type AssistantProfile,
  type DeviceDto,
  type PresetDto,
  type RoomDto,
  type VoiceSettings,
} from '@repo/contracts';
import { DoorOpen, Lightbulb, Search, Sparkles, X, Zap } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { AlertBanner, Button, Card, StatCard } from '@/components/ui';
import { ApiClientError, apiFetch } from '@/lib/api-client';

export const Route = createFileRoute('/dashboard/quick-control')({
  component: QuickControlPage,
});

function QuickControlPage() {
  const queryClient = useQueryClient();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const profileQuery = useQuery({
    queryKey: ['assistant-profile'],
    queryFn: () => apiFetch<{ profile: AssistantProfile }>('/api/settings/assistant'),
  });

  const voiceQuery = useQuery({
    queryKey: ['voice-settings'],
    queryFn: () => apiFetch<{ settings: VoiceSettings }>('/api/settings/voice'),
  });

  const devicesQuery = useQuery({
    queryKey: ['devices'],
    queryFn: () => apiFetch<{ items: DeviceDto[] }>('/api/devices'),
  });

  const roomsQuery = useQuery({
    queryKey: ['rooms'],
    queryFn: () => apiFetch<{ items: RoomDto[] }>('/api/rooms'),
  });

  const presetsQuery = useQuery({
    queryKey: ['presets'],
    queryFn: () => apiFetch<{ items: PresetDto[] }>('/api/presets'),
  });

  const toggleDeviceMutation = useMutation({
    mutationFn: (device: DeviceDto) =>
      apiFetch(`/api/devices/${device.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isOn: !device.isOn }),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      await queryClient.invalidateQueries({ queryKey: ['devices'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Gagal mengubah status perangkat.');
    },
  });

  const activatePresetMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/presets/${id}/activate`, { method: 'POST' }),
    onSuccess: async () => {
      setErrorMsg(null);
      await queryClient.invalidateQueries({ queryKey: ['devices'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Gagal mengaktifkan preset.');
    },
  });

  const profile = profileQuery.data?.profile;
  const voiceSettings =
    voiceQuery.data?.settings ?? getDefaultVoiceSettings(profile?.gender ?? 'laki-laki');
  const devices = devicesQuery.data?.items ?? [];
  const rooms = roomsQuery.data?.items ?? [];
  const presets = presetsQuery.data?.items ?? [];
  const activeDevicesCount = devices.filter((d) => d.isOn).length;

  const groupedRooms = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = q ? devices.filter((d) => d.name.toLowerCase().includes(q)) : devices;

    const byRoomId = new Map<string, DeviceDto[]>();
    for (const d of filtered) {
      const key = d.roomId ?? '__unassigned__';
      const list = byRoomId.get(key) ?? [];
      list.push(d);
      byRoomId.set(key, list);
    }

    const groups: { id: string; name: string; items: DeviceDto[] }[] = [];
    for (const room of rooms) {
      const items = byRoomId.get(room.id);
      if (items && items.length > 0) {
        groups.push({ id: room.id, name: room.name, items });
        byRoomId.delete(room.id);
      }
    }

    for (const [roomId, items] of byRoomId.entries()) {
      if (items.length > 0) {
        groups.push({ id: roomId, name: 'Ruangan Lainnya', items });
      }
    }

    return groups;
  }, [devices, rooms, searchTerm]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Kontrol Cepat Perangkat"
        description="Ringkasan status perangkat aktif, saklar cepat, dan aktivasi skenario preset."
        actions={
          <Link to="/dashboard">
            <Button variant="outline" size="sm">
              <Zap className="h-3.5 w-3.5 text-primary" />
              Buka Asisten AI
            </Button>
          </Link>
        }
      />

      {errorMsg ? (
        <AlertBanner tone="danger" message={errorMsg} onClose={() => setErrorMsg(null)} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Perangkat Menyala"
          value={`${String(activeDevicesCount)} / ${String(devices.length)}`}
          hint="Switch Relay aktif saat ini"
          accent="emerald"
        />
        <StatCard
          label="Mode Kombinasi (Preset)"
          value={String(presets.length)}
          hint="Skenario otomatis siap pakai"
          accent="sky"
        />
        <StatCard
          label="Engine Suara"
          value="Gemini TTS"
          hint={`Suara aktif: ${voiceSettings.geminiVoice}`}
          accent="amber"
        />
      </div>

      <Card className="p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-semibold text-foreground">Kontrol Cepat Perangkat</h2>
          <div className="flex flex-1 items-center justify-end gap-3 sm:flex-initial">
            <div className="relative w-full max-w-xs sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama perangkat..."
                aria-label="Cari nama perangkat"
                className="h-8 w-full rounded-md border border-input bg-background pr-7 pl-8 text-xs text-foreground placeholder:text-[11px] placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {searchTerm ? (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Hapus pencarian"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
            </div>
            <Link
              to="/dashboard/rooms"
              className="shrink-0 text-[11px] text-primary hover:underline"
            >
              Kelola →
            </Link>
          </div>
        </div>
        {devices.length === 0 ? (
          <p className="text-xs text-muted-foreground">Belum ada perangkat terdaftar.</p>
        ) : groupedRooms.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">
            Tidak ada perangkat dengan nama &ldquo;{searchTerm.trim()}&rdquo;.
          </p>
        ) : (
          <div className="space-y-5">
            {groupedRooms.map((group) => {
              const groupOnCount = group.items.filter((d) => d.isOn).length;
              return (
                <section key={group.id} className="space-y-2.5">
                  <div className="flex items-center justify-between border-b border-border/70 pb-1.5">
                    <div className="flex items-center gap-2">
                      <DoorOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      <h3 className="text-xs font-semibold text-foreground">{group.name}</h3>
                    </div>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {String(groupOnCount)} / {String(group.items.length)} menyala
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-5 py-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                    {group.items.map((d) => {
                      const isOn = d.isOn;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          aria-pressed={isOn}
                          disabled={toggleDeviceMutation.isPending}
                          onClick={() => toggleDeviceMutation.mutate(d)}
                          className="group flex flex-col items-center gap-2.5 rounded-2xl p-2 text-center transition-transform active:scale-95 disabled:opacity-60"
                        >
                          {/* Outer tactile ring */}
                          <div
                            className="relative flex h-32 w-32 items-center justify-center rounded-full p-2 transition-all duration-300"
                            style={{
                              background: isOn
                                ? 'light-dark(linear-gradient(145deg, #fef3c7, #fde68a), linear-gradient(145deg, #2e2618, #1a1610))'
                                : 'light-dark(linear-gradient(145deg, #e2e8f0, #f8fafc), linear-gradient(145deg, #1b1736, #121024))',
                              boxShadow: isOn
                                ? '0 0 28px rgba(250, 204, 21, 0.32), inset 0 1px 2px rgba(255,255,255,0.2)'
                                : 'light-dark(0 8px 20px rgba(15, 23, 42, 0.08), 0 10px 24px rgba(0, 0, 0, 0.45))',
                            }}
                          >
                            {/* Dotted inner bezel ring */}
                            <div
                              className="flex h-full w-full items-center justify-center rounded-full border border-dashed p-1.5 transition-colors duration-300"
                              style={{
                                borderColor: isOn
                                  ? 'light-dark(rgba(217, 119, 6, 0.55), rgba(250, 204, 21, 0.45))'
                                  : 'light-dark(rgba(100, 116, 139, 0.35), rgba(148, 163, 184, 0.28))',
                              }}
                            >
                              {/* Inner dial surface */}
                              <div
                                className="relative flex h-full w-full flex-col items-center justify-center gap-1 rounded-full border transition-all duration-300 group-hover:scale-[1.02]"
                                style={{
                                  background: isOn
                                    ? 'light-dark(radial-gradient(circle at 50% 38%, #fffbeb 0%, #fef9c3 100%), radial-gradient(circle at 50% 38%, #2b2416 0%, #161822 100%))'
                                    : 'light-dark(radial-gradient(circle at 50% 35%, #ffffff 0%, #f1f5f9 100%), radial-gradient(circle at 50% 35%, #232038 0%, #161526 100%))',
                                  borderColor: isOn
                                    ? 'light-dark(rgba(245, 158, 11, 0.45), rgba(250, 204, 21, 0.35))'
                                    : 'light-dark(rgba(148, 163, 184, 0.3), rgba(255, 255, 255, 0.07))',
                                }}
                              >
                                <Lightbulb
                                  className="h-8 w-8 transition-all duration-300"
                                  style={{
                                    color: isOn
                                      ? 'light-dark(#eab308, #facc15)'
                                      : 'light-dark(#94a3b8, #585578)',
                                    fill: isOn ? 'rgba(250, 204, 21, 0.28)' : 'none',
                                    filter: isOn
                                      ? 'drop-shadow(0 0 10px rgba(250, 204, 21, 0.85)) drop-shadow(0 0 20px rgba(245, 158, 11, 0.45))'
                                      : 'none',
                                  }}
                                  aria-hidden="true"
                                />
                                <span
                                  className="text-[11px] font-medium tracking-wide transition-colors"
                                  style={{
                                    color: isOn
                                      ? 'light-dark(#b45309, #fde047)'
                                      : 'light-dark(#64748b, #7f7ca3)',
                                  }}
                                >
                                  {isOn ? 'On' : 'Off'}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Device name below switch */}
                          <span className="max-w-full truncate text-xs font-semibold text-foreground">
                            {d.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {presets.length > 0 ? (
          <div className="mt-4 border-t border-border pt-3">
            <p className="mb-2 text-[11px] font-semibold text-muted-foreground uppercase">
              Preset Cepat
            </p>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <Button
                  key={p.id}
                  size="sm"
                  variant="outline"
                  disabled={activatePresetMutation.isPending}
                  onClick={() => activatePresetMutation.mutate(p.id)}
                >
                  <Sparkles className="h-3 w-3 text-primary" />
                  {p.name}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
