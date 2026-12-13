import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import {
  clampWledByte,
  sanitizeHexColor,
  WLED_EFFECT_OPTIONS,
  WLED_GPIO_OPTIONS,
  type RoomDto,
  type WledDeviceDto,
  type WledEffect,
  type WledPresetDto,
} from '@repo/contracts';
import { Loader2, Palette, Plus, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { AlertBanner, Button, Input, Label, Select } from '@/components/ui';
import { WledDeviceCard, type WledDraftState } from '@/features/wled/WledDeviceCard';
import { ApiClientError, apiFetch } from '@/lib/api-client';

export const Route = createFileRoute('/dashboard/wled')({
  component: WledPage,
});

function WledPage() {
  const baseUid = useId();
  const queryClient = useQueryClient();

  // Draft lokal per WLED untuk respons UI 60 FPS saat geser Color Wheel & slider
  const [drafts, setDrafts] = useState<Record<string, WledDraftState>>({});
  const debounceTimersRef = useRef<Map<string, number>>(new Map());
  const pendingPatchesRef = useRef<Map<string, Partial<WledDraftState>>>(new Map());

  // Tick setiap 15 detik agar badge Online/Offline selalu akurat
  const [, setOnlineTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setOnlineTick((t) => t + 1), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timers = debounceTimersRef.current;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; msg: string } | null>(
    null,
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);

  // Modal Tambah / Edit WLED Device
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [editingDevice, setEditingDevice] = useState<WledDeviceDto | null>(null);
  const [name, setName] = useState('');
  const [aliases, setAliases] = useState('');
  const [roomId, setRoomId] = useState('');
  const [gpioPin, setGpioPin] = useState<number>(2);
  const [ledCount, setLedCount] = useState<number>(60);
  const [deviceError, setDeviceError] = useState<string | null>(null);

  // Modal Tambah / Edit Preset WLED
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [editingPreset, setEditingPreset] = useState<WledPresetDto | null>(null);
  const [presetName, setPresetName] = useState('');
  const [presetKeywords, setPresetKeywords] = useState('');
  const [presetDeviceId, setPresetDeviceId] = useState('');
  const [presetIsOn, setPresetIsOn] = useState(true);
  const [presetColorHex, setPresetColorHex] = useState('#38BDF8');
  const [presetBrightness, setPresetBrightness] = useState(180);
  const [presetEffect, setPresetEffect] = useState<WledEffect>('solid');
  const [presetSpeed, setPresetSpeed] = useState(128);
  const [presetSmoothness, setPresetSmoothness] = useState(160);
  const [presetError, setPresetError] = useState<string | null>(null);

  // Modal Konfirmasi Hapus
  const [deleteDeviceTarget, setDeleteDeviceTarget] = useState<WledDeviceDto | null>(null);
  const [deletePresetTarget, setDeletePresetTarget] = useState<WledPresetDto | null>(null);

  const wledQuery = useQuery({
    queryKey: ['wled-devices'],
    queryFn: () => apiFetch<{ items: WledDeviceDto[] }>('/api/wled/devices'),
  });
  const presetsQuery = useQuery({
    queryKey: ['wled-presets'],
    queryFn: () => apiFetch<{ items: WledPresetDto[] }>('/api/wled/presets'),
  });
  const roomsQuery = useQuery({
    queryKey: ['rooms'],
    queryFn: () => apiFetch<{ items: RoomDto[] }>('/api/rooms'),
  });

  const wleds = wledQuery.data?.items ?? [];
  const wledPresets = presetsQuery.data?.items ?? [];
  const rooms = roomsQuery.data?.items ?? [];
  const roomMap = new Map(rooms.map((r) => [r.id, r.name]));

  // Sinkronisasi draft lokal dengan data server (tanpa menimpa draft yang sedang di-debounce)
  useEffect(() => {
    setDrafts((prev) => {
      const next: Record<string, WledDraftState> = {};
      for (const dev of wleds) {
        const existingDraft = prev[dev.id];
        if (debounceTimersRef.current.has(dev.id) && existingDraft) {
          next[dev.id] = existingDraft;
        } else {
          next[dev.id] = {
            isOn: dev.isOn,
            colorHex: sanitizeHexColor(dev.colorHex),
            brightness: clampWledByte(dev.brightness, 1, 255, 180),
            effect: dev.effect,
            speed: clampWledByte(dev.speed, 0, 255, 128),
            smoothness: clampWledByte(dev.smoothness, 0, 255, 160),
            activePresetId: dev.activePresetId,
          };
        }
      }
      return next;
    });
  }, [wleds]);

  function getState(dev: WledDeviceDto): WledDraftState {
    return (
      drafts[dev.id] ?? {
        isOn: dev.isOn,
        colorHex: sanitizeHexColor(dev.colorHex),
        brightness: clampWledByte(dev.brightness, 1, 255, 180),
        effect: dev.effect,
        speed: clampWledByte(dev.speed, 0, 255, 128),
        smoothness: clampWledByte(dev.smoothness, 0, 255, 160),
        activePresetId: dev.activePresetId,
      }
    );
  }

  const patchWledMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<WledDraftState> }) =>
      apiFetch(`/api/wled/devices/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['wled-devices'] }),
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal memperbarui status WLED.',
      });
    },
  });

  const commitWledPatch = useCallback(
    (deviceId: string, patch: Partial<WledDraftState>) => {
      patchWledMutation.mutate({ id: deviceId, patch });
    },
    [patchWledMutation],
  );

  function updateWledState(dev: WledDeviceDto, patch: Partial<WledDraftState>, debounceMs = 0) {
    const current = getState(dev);
    const merged: WledDraftState = { ...current, ...patch };
    setDrafts((prev) => ({ ...prev, [dev.id]: merged }));

    // Gabungkan patch tertunda agar perubahan cepat di 2 kontrol berbeda tidak saling menimpa
    const accumulated: Partial<WledDraftState> = {
      ...(pendingPatchesRef.current.get(dev.id) ?? {}),
      ...patch,
    };
    pendingPatchesRef.current.set(dev.id, accumulated);

    const existingTimer = debounceTimersRef.current.get(dev.id);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      debounceTimersRef.current.delete(dev.id);
    }

    if (debounceMs > 0) {
      const timerId = window.setTimeout(() => {
        debounceTimersRef.current.delete(dev.id);
        const finalPatch = pendingPatchesRef.current.get(dev.id) ?? patch;
        pendingPatchesRef.current.delete(dev.id);
        commitWledPatch(dev.id, finalPatch);
      }, debounceMs);
      debounceTimersRef.current.set(dev.id, timerId);
    } else {
      pendingPatchesRef.current.delete(dev.id);
      commitWledPatch(dev.id, accumulated);
    }
  }

  function applyPresetToDevice(dev: WledDeviceDto, preset: WledPresetDto) {
    updateWledState(dev, {
      isOn: preset.isOn,
      colorHex: sanitizeHexColor(preset.colorHex),
      brightness: clampWledByte(preset.brightness, 1, 255, 180),
      effect: preset.effect,
      speed: clampWledByte(preset.speed, 0, 255, 128),
      smoothness: clampWledByte(preset.smoothness, 0, 255, 160),
      activePresetId: preset.id,
    });
  }

  const saveDeviceMutation = useMutation({
    mutationFn: async () => {
      const trimmed = name.trim();
      if (!trimmed) throw new Error('Nama unit WLED wajib diisi.');
      const payload = {
        name: trimmed,
        aliases: aliases.trim(),
        roomId: roomId || null,
        gpioPin,
        ledCount: clampWledByte(ledCount, 1, 300, 60),
      };

      if (editingDevice) {
        return apiFetch(`/api/wled/devices/${editingDevice.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/api/wled/devices', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      setDeviceModalOpen(false);
      setFeedback({
        tone: 'success',
        msg: editingDevice ? 'Perubahan unit WLED disimpan.' : 'Unit WLED berhasil ditambahkan.',
      });
      await queryClient.invalidateQueries({ queryKey: ['wled-devices'] });
    },
    onError: (err) => {
      setDeviceError(
        err instanceof ApiClientError || err instanceof Error
          ? err.message
          : 'Gagal menyimpan perangkat WLED.',
      );
    },
  });

  const deleteDeviceMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/wled/devices/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeleteDeviceTarget(null);
      setFeedback({ tone: 'success', msg: 'Unit WLED dihapus.' });
      await queryClient.invalidateQueries({ queryKey: ['wled-devices'] });
      await queryClient.invalidateQueries({ queryKey: ['wled-presets'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menghapus unit WLED.',
      });
    },
  });

  const regenTokenMutation = useMutation({
    mutationFn: (id: string) => {
      setRegeneratingId(id);
      return apiFetch(`/api/wled/devices/${id}/regenerate-token`, { method: 'POST' });
    },
    onSuccess: async () => {
      setFeedback({ tone: 'success', msg: 'Token pairing WLED berhasil diperbarui.' });
      await queryClient.invalidateQueries({ queryKey: ['wled-devices'] });
    },
    onSettled: () => setRegeneratingId(null),
  });

  const savePresetMutation = useMutation({
    mutationFn: async () => {
      const trimmed = presetName.trim();
      if (!trimmed) throw new Error('Nama preset WLED wajib diisi.');
      const payload = {
        wledDeviceId: presetDeviceId || null,
        name: trimmed,
        keywords: presetKeywords.trim(),
        isOn: presetIsOn,
        colorHex: sanitizeHexColor(presetColorHex),
        brightness: clampWledByte(presetBrightness, 1, 255, 180),
        effect: presetEffect,
        speed: clampWledByte(presetSpeed, 0, 255, 128),
        smoothness: clampWledByte(presetSmoothness, 0, 255, 160),
      };

      if (editingPreset) {
        return apiFetch(`/api/wled/presets/${editingPreset.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/api/wled/presets', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      setPresetModalOpen(false);
      setFeedback({
        tone: 'success',
        msg: editingPreset ? 'Preset WLED diperbarui.' : 'Preset WLED disimpan.',
      });
      await queryClient.invalidateQueries({ queryKey: ['wled-presets'] });
    },
    onError: (err) => {
      setPresetError(
        err instanceof ApiClientError || err instanceof Error
          ? err.message
          : 'Gagal menyimpan preset WLED.',
      );
    },
  });

  const deletePresetMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/wled/presets/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setDeletePresetTarget(null);
      setFeedback({ tone: 'success', msg: 'Preset WLED dihapus.' });
      await queryClient.invalidateQueries({ queryKey: ['wled-presets'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'danger',
        msg: err instanceof ApiClientError ? err.message : 'Gagal menghapus preset WLED.',
      });
    },
  });

  function openAddDevice() {
    setEditingDevice(null);
    setName('');
    setAliases('');
    setRoomId(rooms[0]?.id ?? '');
    setGpioPin(2);
    setLedCount(60);
    setDeviceError(null);
    setDeviceModalOpen(true);
  }

  function openEditDevice(dev: WledDeviceDto) {
    setEditingDevice(dev);
    setName(dev.name);
    setAliases(dev.aliases ?? '');
    setRoomId(dev.roomId ?? '');
    setGpioPin(dev.gpioPin);
    setLedCount(dev.ledCount);
    setDeviceError(null);
    setDeviceModalOpen(true);
  }

  function openSavePresetFromDevice(dev: WledDeviceDto) {
    const st = getState(dev);
    setEditingPreset(null);
    setPresetName('');
    setPresetKeywords('');
    setPresetDeviceId(dev.id);
    setPresetIsOn(true);
    setPresetColorHex(st.colorHex);
    setPresetBrightness(st.brightness);
    setPresetEffect(st.effect);
    setPresetSpeed(st.speed);
    setPresetSmoothness(st.smoothness);
    setPresetError(null);
    setPresetModalOpen(true);
  }

  function openEditPreset(preset: WledPresetDto) {
    setEditingPreset(preset);
    setPresetName(preset.name);
    setPresetKeywords(preset.keywords ?? '');
    setPresetDeviceId(preset.wledDeviceId ?? '');
    setPresetIsOn(preset.isOn);
    setPresetColorHex(sanitizeHexColor(preset.colorHex));
    setPresetBrightness(clampWledByte(preset.brightness, 1, 255, 180));
    setPresetEffect(preset.effect);
    setPresetSpeed(clampWledByte(preset.speed, 0, 255, 128));
    setPresetSmoothness(clampWledByte(preset.smoothness, 0, 255, 160));
    setPresetError(null);
    setPresetModalOpen(true);
  }

  async function handleCopyToken(dev: WledDeviceDto) {
    try {
      await navigator.clipboard.writeText(dev.apiToken);
      setCopiedId(dev.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === dev.id ? null : prev));
      }, 2500);
    } catch {
      // Abaikan jika clipboard diblokir browser
    }
  }

  const isLocalhost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const syncEndpointUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/iot/led-sync`
      : 'https://domain-kamu.com/api/iot/led-sync';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Smart LED WS2812"
        description="Kontrol spektrum warna, efek halus 50 FPS, dan preset suasana lewat sentuhan atau suara AI."
        actions={
          <Button size="sm" onClick={openAddDevice}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Tambah WLED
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

      {wleds.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/40 p-8 text-center">
          <Palette className="mx-auto h-10 w-10 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-foreground">
            Belum ada unit WLED / WS2812 terdaftar.
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            Klik &quot;Tambah WLED&quot; untuk mendaftarkan strip lampu RGB pertama Anda, lalu salin
            token ke Captive Portal <code>nodemcu_ws2812.ino</code>.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 2xl:grid-cols-3">
          {wleds.map((dev) => {
            const st = getState(dev);
            const roomName = dev.roomId
              ? (roomMap.get(dev.roomId) ?? 'Tanpa Ruangan')
              : 'Tanpa Ruangan';
            const unitPresets = wledPresets.filter(
              (p) => p.wledDeviceId === dev.id || p.wledDeviceId === null,
            );
            return (
              <WledDeviceCard
                key={dev.id}
                baseUid={baseUid}
                device={dev}
                state={st}
                roomName={roomName}
                unitPresets={unitPresets}
                syncEndpointUrl={syncEndpointUrl}
                isLocalhost={isLocalhost}
                isCopied={copiedId === dev.id}
                isRegeneratingToken={regeneratingId === dev.id}
                onUpdateState={(patch, debounceMs) => updateWledState(dev, patch, debounceMs)}
                onApplyPreset={(preset) => applyPresetToDevice(dev, preset)}
                onEditDevice={() => openEditDevice(dev)}
                onDeleteDevice={() => setDeleteDeviceTarget(dev)}
                onCopyToken={() => void handleCopyToken(dev)}
                onRegenerateToken={() => regenTokenMutation.mutate(dev.id)}
                onSavePresetFromDevice={() => openSavePresetFromDevice(dev)}
                onEditPreset={openEditPreset}
                onDeletePreset={(preset) => setDeletePresetTarget(preset)}
              />
            );
          })}
        </div>
      )}

      {/* Tips AI Kreatif */}
      {wleds.length > 0 ? (
        <div className="flex items-start gap-2.5 rounded-2xl border border-violet-500/25 bg-violet-500/10 p-3.5 text-xs text-foreground">
          <Sparkles
            className="mt-0.5 h-4 w-4 shrink-0 [color:light-dark(#7c3aed,#c4b5fd)]"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            <strong>Kontrol AI Kreatif:</strong> Coba chat atau bicara ke Asisten seperti{' '}
            <em>&quot;Ubah WLED jadi ungu redup&quot;</em>,{' '}
            <em>&quot;Aktifkan preset gaming&quot;</em>, atau{' '}
            <em>&quot;Aku lagi sedih nih&quot;</em> — AI akan merangkai warna, kecerahan, dan efek
            yang cocok secara otomatis.
          </p>
        </div>
      ) : null}

      {/* Modal Tambah / Edit Unit WLED */}
      <FormDialog
        open={deviceModalOpen}
        onOpenChange={(open) => {
          if (!saveDeviceMutation.isPending) setDeviceModalOpen(open);
        }}
        title={editingDevice ? 'Ubah Unit WLED' : 'Tambah Unit WLED (WS2812)'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveDeviceMutation.mutate();
          }}
          className="space-y-3"
        >
          {deviceError ? (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-destructive-fg">
              {deviceError}
            </p>
          ) : null}

          <div>
            <Label htmlFor="wled-name">Nama Unit WLED</Label>
            <Input
              id="wled-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: WLED Kamar A"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="wled-room">Ruangan</Label>
              <Select id="wled-room" value={roomId} onChange={(e) => setRoomId(e.target.value)}>
                <option value="">Tanpa Ruangan</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="wled-count">Jumlah Mata LED (1–300)</Label>
              <Input
                id="wled-count"
                type="number"
                min={1}
                max={300}
                required
                value={ledCount}
                onChange={(e) => setLedCount(Number(e.target.value))}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="wled-pin">Pin Data WS2812 di NodeMCU</Label>
            <Select
              id="wled-pin"
              value={String(gpioPin)}
              onChange={(e) => setGpioPin(Number(e.target.value))}
            >
              {WLED_GPIO_OPTIONS.map((opt) => (
                <option key={opt.pin} value={String(opt.pin)}>
                  {opt.label} — {opt.note}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="wled-aliases">Alias / Panggilan Suara AI (opsional)</Label>
            <Input
              id="wled-aliases"
              value={aliases}
              onChange={(e) => setAliases(e.target.value)}
              placeholder="Contoh: lampu rgb kamar, strip led, neon"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeviceModalOpen(false)}
              disabled={saveDeviceMutation.isPending}
            >
              Batal
            </Button>
            <Button type="submit" disabled={saveDeviceMutation.isPending}>
              {saveDeviceMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              {editingDevice ? 'Simpan Perubahan' : 'Simpan Unit WLED'}
            </Button>
          </div>
        </form>
      </FormDialog>

      {/* Modal Tambah / Edit Preset WLED */}
      <FormDialog
        open={presetModalOpen}
        onOpenChange={(open) => {
          if (!savePresetMutation.isPending) setPresetModalOpen(open);
        }}
        title={editingPreset ? 'Ubah Preset WLED' : 'Simpan Preset WLED'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            savePresetMutation.mutate();
          }}
          className="space-y-3"
        >
          {presetError ? (
            <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-destructive-fg">
              {presetError}
            </p>
          ) : null}

          <div>
            <Label htmlFor="wp-name">Nama Preset</Label>
            <Input
              id="wp-name"
              required
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Contoh: Gaming Neon / Sunset / Tidur"
            />
          </div>

          <div>
            <Label htmlFor="wp-keywords">Kata Kunci Pemicu Suara AI (opsional)</Label>
            <Input
              id="wp-keywords"
              value={presetKeywords}
              onChange={(e) => setPresetKeywords(e.target.value)}
              placeholder="Contoh: main game, santai sore, mau tidur"
            />
          </div>

          <div>
            <Label htmlFor="wp-scope">Berlaku Untuk</Label>
            <Select
              id="wp-scope"
              value={presetDeviceId}
              onChange={(e) => setPresetDeviceId(e.target.value)}
            >
              <option value="">Semua Unit WLED (Preset Global)</option>
              {wleds.map((d) => (
                <option key={d.id} value={d.id}>
                  Hanya {d.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="wp-color">Warna ({presetColorHex})</Label>
              <input
                id="wp-color"
                type="color"
                value={presetColorHex}
                onChange={(e) => setPresetColorHex(sanitizeHexColor(e.target.value))}
                className="h-9 w-full cursor-pointer rounded-lg border border-border bg-card p-1"
              />
            </div>
            <div>
              <Label htmlFor="wp-effect">Efek Animasi</Label>
              <Select
                id="wp-effect"
                value={presetEffect}
                onChange={(e) => setPresetEffect(e.target.value as WledEffect)}
              >
                {WLED_EFFECT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="wp-bri">
                Kecerahan ({Math.round((presetBrightness / 255) * 100)}%)
              </Label>
              <input
                id="wp-bri"
                type="range"
                min={1}
                max={255}
                value={presetBrightness}
                onChange={(e) => setPresetBrightness(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
            </div>
            <div>
              <Label htmlFor="wp-spd">Kecepatan ({Math.round((presetSpeed / 255) * 100)}%)</Label>
              <input
                id="wp-spd"
                type="range"
                min={0}
                max={255}
                value={presetSpeed}
                onChange={(e) => setPresetSpeed(Number(e.target.value))}
                className="w-full accent-sky-400"
              />
            </div>
            <div>
              <Label htmlFor="wp-sm">Gradien ({Math.round((presetSmoothness / 255) * 100)}%)</Label>
              <input
                id="wp-sm"
                type="range"
                min={0}
                max={255}
                value={presetSmoothness}
                onChange={(e) => setPresetSmoothness(Number(e.target.value))}
                className="w-full accent-violet-400"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPresetModalOpen(false)}
              disabled={savePresetMutation.isPending}
            >
              Batal
            </Button>
            <Button type="submit" disabled={savePresetMutation.isPending}>
              {savePresetMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              Simpan Preset
            </Button>
          </div>
        </form>
      </FormDialog>

      {/* Modal Konfirmasi Hapus Unit WLED */}
      <ConfirmDialog
        open={Boolean(deleteDeviceTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteDeviceTarget(null);
        }}
        title="Hapus Unit WLED?"
        description={`Unit WLED "${deleteDeviceTarget?.name ?? ''}" beserta preset khusus miliknya akan dihapus. Sistem Relay NodeMCU Anda tidak akan terpengaruh.`}
        confirmLabel="Hapus WLED"
        destructive
        isLoading={deleteDeviceMutation.isPending}
        onConfirm={() => {
          if (deleteDeviceTarget) deleteDeviceMutation.mutate(deleteDeviceTarget.id);
        }}
      />

      {/* Modal Konfirmasi Hapus Preset WLED */}
      <ConfirmDialog
        open={Boolean(deletePresetTarget)}
        onOpenChange={(open) => {
          if (!open) setDeletePresetTarget(null);
        }}
        title="Hapus Preset WLED?"
        description={`Preset "${deletePresetTarget?.name ?? ''}" akan dihapus permanen.`}
        confirmLabel="Hapus Preset"
        destructive
        isLoading={deletePresetMutation.isPending}
        onConfirm={() => {
          if (deletePresetTarget) deletePresetMutation.mutate(deletePresetTarget.id);
        }}
      />
    </div>
  );
}
