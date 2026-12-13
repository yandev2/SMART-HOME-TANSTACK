import type { CSSProperties, KeyboardEvent } from 'react';
import { useRef, useState } from 'react';
import {
  clampWledByte,
  formatWledGpioLabel,
  isControllerOnline,
  sanitizeHexColor,
  WLED_EFFECT_OPTIONS,
  WLED_QUICK_COLORS,
  type WledDeviceDto,
  type WledEffect,
  type WledPresetDto,
} from '@repo/contracts';
import {
  Blend,
  Bookmark,
  Check,
  ChevronDown,
  CircleDot,
  Copy,
  FastForward,
  Flame,
  KeyRound,
  Pencil,
  Plus,
  Power,
  Rainbow,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
  Wind,
  Zap,
} from 'lucide-react';
import { applyCosmicSpotlight } from '@/lib/theme';
import WledColorWheel from './WledColorWheel';
import WledStripPreview from './WledStripPreview';

export interface WledDraftState {
  isOn: boolean;
  colorHex: string;
  brightness: number;
  effect: WledEffect;
  speed: number;
  smoothness: number;
  activePresetId: string | null;
}

type CardTabId = 'presets' | 'wheel' | 'scale';

const CARD_TABS: Array<{ id: CardTabId; label: string }> = [
  { id: 'presets', label: 'Presets' },
  { id: 'wheel', label: 'Wheel' },
  { id: 'scale', label: 'Scale' },
];

const EFFECT_META: Record<WledEffect, { shortLabel: string; icon: typeof Sparkles }> = {
  solid: { shortLabel: 'Solid', icon: CircleDot },
  breathe: { shortLabel: 'Breathe', icon: Wind },
  rainbow: { shortLabel: 'Rainbow', icon: Rainbow },
  gradient: { shortLabel: 'Gradient', icon: Blend },
  sparkle: { shortLabel: 'Sparkle', icon: Sparkles },
  chase: { shortLabel: 'Chase', icon: FastForward },
  meteor: { shortLabel: 'Meteor', icon: Zap },
  fire: { shortLabel: 'Fire', icon: Flame },
};

interface WledDeviceCardProps {
  baseUid: string;
  device: WledDeviceDto;
  state: WledDraftState;
  roomName: string;
  unitPresets: WledPresetDto[];
  syncEndpointUrl: string;
  isLocalhost: boolean;
  isCopied: boolean;
  isRegeneratingToken: boolean;
  onUpdateState: (patch: Partial<WledDraftState>, debounceMs?: number) => void;
  onApplyPreset: (preset: WledPresetDto) => void;
  onEditDevice: () => void;
  onDeleteDevice: () => void;
  onCopyToken: () => void;
  onRegenerateToken: () => void;
  onSavePresetFromDevice: () => void;
  onEditPreset: (preset: WledPresetDto) => void;
  onDeletePreset: (preset: WledPresetDto) => void;
}

export function WledDeviceCard({
  baseUid,
  device,
  state: st,
  roomName,
  unitPresets,
  syncEndpointUrl,
  isLocalhost,
  isCopied,
  isRegeneratingToken,
  onUpdateState,
  onApplyPreset,
  onEditDevice,
  onDeleteDevice,
  onCopyToken,
  onRegenerateToken,
  onSavePresetFromDevice,
  onEditPreset,
  onDeletePreset,
}: WledDeviceCardProps) {
  const [activeTab, setActiveTab] = useState<CardTabId>('wheel');
  const [setupOpen, setSetupOpen] = useState(false);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const online = isControllerOnline(device.lastSeen);
  const briPercent = Math.round(((st.brightness - 1) / 254) * 100);
  const spdPercent = Math.round((st.speed / 255) * 100);
  const smoothPercent = Math.round((st.smoothness / 255) * 100);
  const activeEffectMeta = EFFECT_META[st.effect] ?? EFFECT_META.solid;
  const ActiveEffectIcon = activeEffectMeta.icon;

  const wheelSliderId = `${baseUid}-${device.id}-wheel-bri`;
  const scaleBriSliderId = `${baseUid}-${device.id}-scale-bri`;
  const scaleSpdSliderId = `${baseUid}-${device.id}-scale-spd`;
  const scaleSmoothSliderId = `${baseUid}-${device.id}-scale-smooth`;

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, currentIdx: number) {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % CARD_TABS.length;
    else if (e.key === 'ArrowLeft')
      nextIdx = (currentIdx - 1 + CARD_TABS.length) % CARD_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = CARD_TABS.length - 1;

    if (nextIdx === null) return;
    e.preventDefault();
    const nextTab = CARD_TABS[nextIdx];
    if (!nextTab) return;
    setActiveTab(nextTab.id);
    tabRefs.current[nextTab.id]?.focus();
  }

  return (
    <article
      onPointerMove={(e) => applyCosmicSpotlight(e.currentTarget, e.clientX, e.clientY)}
      className="cosmic-card relative flex min-w-0 flex-col gap-4 overflow-hidden rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5"
    >
      {/* Pendar ambien halus di sudut atas sesuai warna aktif */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-44 w-72 -translate-x-1/2 rounded-full blur-3xl transition-opacity duration-500"
        style={{
          backgroundColor: st.colorHex,
          opacity: st.isOn ? 0.14 : 0,
        }}
      />

      {/* Header Ringkas */}
      <header className="relative flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span
            className="h-9 w-9 shrink-0 rounded-2xl border border-border transition-all duration-300"
            style={{
              backgroundColor: st.isOn ? st.colorHex : 'var(--muted)',
              boxShadow: st.isOn ? `0 0 18px ${st.colorHex}77` : 'none',
            }}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-sm font-semibold text-foreground">{device.name}</h3>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  online
                    ? 'bg-emerald-500/15 [color:light-dark(#047857,#6ee7b7)] ring-1 ring-emerald-500/30'
                    : 'bg-muted text-muted-foreground ring-1 ring-border'
                }`}
              >
                {online ? (
                  <Wifi className="h-2.5 w-2.5" aria-hidden="true" />
                ) : (
                  <WifiOff className="h-2.5 w-2.5" aria-hidden="true" />
                )}
                {online ? 'Online' : 'Offline'}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
              {roomName} • {device.ledCount} LED • {formatWledGpioLabel(device.gpioPin)}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setSetupOpen((prev) => !prev)}
            aria-expanded={setupOpen}
            aria-label={`Pengaturan token & URL untuk ${device.name}`}
            className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full border transition ${
              setupOpen
                ? 'border-emerald-500/50 bg-emerald-500/15 [color:light-dark(#047857,#6ee7b7)]'
                : 'border-border bg-muted/60 text-muted-foreground hover:text-foreground'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onEditDevice}
            aria-label={`Edit ${device.name}`}
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full border border-border bg-muted/60 text-muted-foreground transition hover:text-foreground"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDeleteDevice}
            aria-label={`Hapus ${device.name}`}
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full border border-border bg-muted/60 text-muted-foreground transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-destructive-fg"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Preview Strip LED Real-time */}
      <WledStripPreview
        isOn={st.isOn}
        colorHex={st.colorHex}
        brightness={st.brightness}
        effect={st.effect}
        speed={st.speed}
        smoothness={st.smoothness}
      />

      {/* Segmented Pill Switcher: Presets | Wheel | Scale */}
      <div
        role="tablist"
        aria-label={`Mode kontrol ${device.name}`}
        className="mx-auto grid w-full max-w-[310px] grid-cols-3 rounded-full bg-muted p-1 ring-1 ring-border"
      >
        {CARD_TABS.map((tab, idx) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              id={`${baseUid}-${device.id}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`min-h-[36px] rounded-full px-3 py-1.5 text-xs transition ${
                selected
                  ? 'bg-primary font-semibold text-primary-foreground shadow-sm'
                  : 'font-medium text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* PANEL 1: WHEEL (Color Wheel + Luminosity + Central Rainbow Power Dock) */}
      <div
        role="tabpanel"
        aria-labelledby={`${baseUid}-${device.id}-tab-wheel`}
        hidden={activeTab !== 'wheel'}
        className="space-y-4"
      >
        <div className="relative flex flex-col items-center justify-center py-1">
          <WledColorWheel
            colorHex={st.colorHex}
            onChange={(nextHex, commitImmediate) =>
              onUpdateState(
                {
                  isOn: true,
                  colorHex: sanitizeHexColor(nextHex),
                  ...(st.effect === 'rainbow' || st.effect === 'fire' ? { effect: 'solid' } : {}),
                  activePresetId: null,
                },
                commitImmediate ? 0 : 120,
              )
            }
          />
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/70 px-2.5 py-1 text-foreground">
              <span
                className="h-2.5 w-2.5 rounded-full border border-border"
                style={{ backgroundColor: st.colorHex }}
                aria-hidden="true"
              />
              <code className="font-mono text-[11px]">{st.colorHex}</code>
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('scale')}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/70 px-2.5 py-1 text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
            >
              <ActiveEffectIcon className="h-3 w-3 text-emerald-500" aria-hidden="true" />
              <span>{activeEffectMeta.shortLabel}</span>
            </button>
          </div>
        </div>

        {/* Luminosity Slider */}
        <div className="space-y-1 px-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor={wheelSliderId} className="font-medium text-foreground">
              Luminosity
            </label>
            <span className="font-semibold tabular-nums text-foreground">
              {Math.max(1, briPercent)}%
            </span>
          </div>
          <input
            id={wheelSliderId}
            type="range"
            min={1}
            max={255}
            value={st.brightness}
            aria-valuetext={`${Math.max(1, briPercent)} persen`}
            style={{ '--slider-progress': `${briPercent}%` } as CSSProperties}
            onChange={(e) =>
              onUpdateState(
                {
                  brightness: Number(e.target.value),
                  activePresetId: null,
                },
                160,
              )
            }
            className="wled-range-slider"
          />
        </div>

        {/* Bottom Dock dengan Tombol Power Cincin Pelangi di Tengah */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setActiveTab('scale')}
            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full border border-border bg-muted/70 px-3 text-xs font-medium text-foreground transition hover:border-primary/40 hover:bg-muted"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
            <span>Efek</span>
          </button>

          <button
            type="button"
            aria-pressed={st.isOn}
            aria-label={st.isOn ? `Matikan ${device.name}` : `Nyalakan ${device.name}`}
            onClick={() =>
              onUpdateState({
                isOn: !st.isOn,
                activePresetId: null,
              })
            }
            className="relative inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full p-[3px] transition-transform active:scale-95"
            style={{
              background: st.isOn
                ? 'conic-gradient(from 0deg, #ff3b30, #ffcc00, #34c759, #00c7be, #007aff, #af52de, #ff3b30)'
                : 'linear-gradient(135deg, rgba(148,163,184,0.35), rgba(51,65,85,0.4))',
              boxShadow: st.isOn ? `0 0 22px ${st.colorHex}55` : 'none',
            }}
          >
            <span
              className={`flex h-full w-full items-center justify-center rounded-full transition-colors ${
                st.isOn ? 'bg-card text-foreground' : 'bg-muted text-muted-foreground'
              }`}
            >
              <Power className="h-5 w-5" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={onSavePresetFromDevice}
            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full border border-border bg-muted/70 px-3 text-xs font-medium text-foreground transition hover:border-primary/40 hover:bg-muted"
          >
            <Bookmark className="h-3.5 w-3.5 text-violet-500" aria-hidden="true" />
            <span>+ Preset</span>
          </button>
        </div>
      </div>

      {/* PANEL 2: SCALE (Efek Animasi, Kecepatan, Kecerahan & Warna Cepat) */}
      <div
        role="tabpanel"
        aria-labelledby={`${baseUid}-${device.id}-tab-scale`}
        hidden={activeTab !== 'scale'}
        className="space-y-4"
      >
        <div className="space-y-2">
          <span className="block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            Pilih Efek Animasi
          </span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {WLED_EFFECT_OPTIONS.map((opt) => {
              const meta = EFFECT_META[opt.id];
              const Icon = meta.icon;
              const active = st.effect === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    onUpdateState({
                      isOn: true,
                      effect: opt.id,
                      activePresetId: null,
                    })
                  }
                  className={`flex min-h-[44px] flex-col items-start justify-center rounded-2xl border px-3 py-2 text-left transition ${
                    active
                      ? 'border-emerald-500/70 bg-emerald-500/15 text-foreground shadow-sm'
                      : 'border-border bg-muted/50 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1">
                    <Icon
                      className={`h-3.5 w-3.5 ${
                        active ? '[color:light-dark(#047857,#6ee7b7)]' : 'text-muted-foreground'
                      }`}
                      aria-hidden="true"
                    />
                    {active && (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <span className="mt-1 text-xs font-semibold leading-tight">
                    {meta.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Slider Kecepatan, Kemulusan Gradien & Luminosity */}
        <div className="grid gap-3 rounded-2xl border border-border bg-muted/40 p-3.5">
          <div>
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={scaleSpdSliderId} className="font-medium text-foreground">
                Kecepatan Efek
              </label>
              <span className="font-semibold tabular-nums [color:light-dark(#0369a1,#7dd3fc)]">
                {spdPercent}%
              </span>
            </div>
            <input
              id={scaleSpdSliderId}
              type="range"
              min={0}
              max={255}
              value={st.speed}
              aria-valuetext={`${spdPercent} persen`}
              style={{ '--slider-progress': `${spdPercent}%` } as CSSProperties}
              onChange={(e) =>
                onUpdateState(
                  {
                    speed: Number(e.target.value),
                    activePresetId: null,
                  },
                  160,
                )
              }
              className="wled-range-slider"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label htmlFor={scaleSmoothSliderId} className="font-medium text-foreground">
                Kemulusan Gradien
              </label>
              <span className="font-semibold tabular-nums [color:light-dark(#047857,#6ee7b7)]">
                {smoothPercent}%
              </span>
            </div>
            <input
              id={scaleSmoothSliderId}
              type="range"
              min={0}
              max={255}
              value={st.smoothness}
              aria-valuetext={`${smoothPercent} persen`}
              style={{ '--slider-progress': `${smoothPercent}%` } as CSSProperties}
              onChange={(e) =>
                onUpdateState(
                  {
                    smoothness: Number(e.target.value),
                    activePresetId: null,
                  },
                  160,
                )
              }
              className="wled-range-slider"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={scaleBriSliderId} className="font-medium text-foreground">
                Luminosity (Kecerahan)
              </label>
              <span className="font-semibold tabular-nums text-foreground">
                {Math.max(1, briPercent)}%
              </span>
            </div>
            <input
              id={scaleBriSliderId}
              type="range"
              min={1}
              max={255}
              value={st.brightness}
              aria-valuetext={`${Math.max(1, briPercent)} persen`}
              style={{ '--slider-progress': `${briPercent}%` } as CSSProperties}
              onChange={(e) =>
                onUpdateState(
                  {
                    brightness: Number(e.target.value),
                    activePresetId: null,
                  },
                  160,
                )
              }
              className="wled-range-slider"
            />
          </div>
        </div>

        {/* Warna Cepat + Color Picker OS */}
        <div className="space-y-2 rounded-2xl border border-border bg-muted/40 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Warna Cepat
            </span>
            <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground hover:border-primary/40">
              <input
                type="color"
                value={st.colorHex}
                onChange={(e) =>
                  onUpdateState(
                    {
                      isOn: true,
                      colorHex: sanitizeHexColor(e.target.value),
                      ...(st.effect === 'rainbow' || st.effect === 'fire'
                        ? { effect: 'solid' }
                        : {}),
                      activePresetId: null,
                    },
                    160,
                  )
                }
                aria-label={`Pilih warna bebas untuk ${device.name}`}
                className="h-4 w-4 cursor-pointer rounded-full border-0 bg-transparent p-0"
              />
              <span>{st.colorHex}</span>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            {WLED_QUICK_COLORS.map((swatch) => {
              const active = st.colorHex.toUpperCase() === swatch.hex.toUpperCase() && st.isOn;
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  aria-label={`${swatch.name} (${swatch.hex})`}
                  aria-pressed={active}
                  title={swatch.name}
                  onClick={() =>
                    onUpdateState({
                      isOn: true,
                      colorHex: swatch.hex,
                      ...(st.effect === 'rainbow' || st.effect === 'fire'
                        ? { effect: 'solid' }
                        : {}),
                      activePresetId: null,
                    })
                  }
                  className={`relative h-8 w-8 rounded-full border-2 transition-transform active:scale-95 ${
                    active
                      ? 'scale-110 border-foreground ring-2 ring-primary/40'
                      : 'border-border hover:scale-105'
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* PANEL 3: PRESETS */}
      <div
        role="tabpanel"
        aria-labelledby={`${baseUid}-${device.id}-tab-presets`}
        hidden={activeTab !== 'presets'}
        className="space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            Preset Tersimpan ({unitPresets.length})
          </span>
          <button
            type="button"
            onClick={onSavePresetFromDevice}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-violet-500/15 px-3 py-1 text-xs font-semibold [color:light-dark(#6d28d9,#ddd6fe)] ring-1 ring-violet-500/35 transition hover:bg-violet-500/25"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Simpan Kondisi Ini
          </button>
        </div>

        {unitPresets.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-muted/40 p-6 text-center">
            <Bookmark className="mx-auto h-7 w-7 text-muted-foreground" aria-hidden="true" />
            <p className="mt-2 text-xs text-muted-foreground">
              Belum ada preset untuk unit ini. Atur warna di tab Wheel lalu simpan preset.
            </p>
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {unitPresets.map((preset) => {
              const isActive = st.activePresetId === preset.id && st.isOn;
              const fxShort = EFFECT_META[preset.effect]?.shortLabel ?? preset.effect;
              const pBri = Math.max(
                1,
                Math.round(((clampWledByte(preset.brightness, 1, 255, 180) - 1) / 254) * 100),
              );
              return (
                <div
                  key={preset.id}
                  className={`flex items-center justify-between gap-2 rounded-2xl border p-2.5 transition ${
                    isActive
                      ? 'border-emerald-500/70 bg-emerald-500/15'
                      : 'border-border bg-muted/40 hover:border-primary/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onApplyPreset(preset)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span
                      className="h-7 w-7 shrink-0 rounded-full border border-border"
                      style={{
                        backgroundColor: preset.colorHex,
                        boxShadow: `0 0 10px ${preset.colorHex}66`,
                      }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-foreground">
                        {preset.name}
                      </p>
                      <p className="truncate text-[10px] text-muted-foreground">
                        {fxShort} • {pBri}%
                      </p>
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onEditPreset(preset)}
                      aria-label={`Edit preset ${preset.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePreset(preset)}
                      aria-label={`Hapus preset ${preset.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-rose-500/20 hover:text-destructive-fg"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Drawer Lipat Setup & Token NodeMCU (Agar Tampilan Utama Tetap Bersih) */}
      {setupOpen && (
        <div className="space-y-2 rounded-2xl border border-border bg-muted/50 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
              <ChevronDown className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              Kredensial Pairing NodeMCU
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onCopyToken}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium [color:light-dark(#047857,#6ee7b7)] hover:bg-emerald-500/25"
              >
                {isCopied ? (
                  <>
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Tersalin
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Salin Token
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onRegenerateToken}
                disabled={isRegeneratingToken}
                title="Buat ulang API Token"
                className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isRegeneratingToken ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Regenerate
              </button>
            </div>
          </div>
          <code className="block truncate rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] text-foreground">
            {device.apiToken}
          </code>
          <p className="truncate text-[10px] text-muted-foreground">
            URL Sync: <code>{syncEndpointUrl}</code>
          </p>
          {device.aliases && (
            <p className="truncate text-[10px] text-muted-foreground">
              Alias Suara AI: {device.aliases}
            </p>
          )}
          {isLocalhost && (
            <p className="text-[10px] leading-snug [color:light-dark(#b45309,#fcd34d)]">
              Catatan: NodeMCU tidak bisa memanggil <code>localhost</code>. Gunakan IP LAN PC (misal{' '}
              <code>http://192.168.0.x:3000/api/iot/led-sync</code>) atau URL produksi saat mengisi
              Captive Portal.
            </p>
          )}
        </div>
      )}
    </article>
  );
}
