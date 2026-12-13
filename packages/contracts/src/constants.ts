export const WLED_EFFECTS = [
  'solid',
  'breathe',
  'rainbow',
  'chase',
  'sparkle',
  'fire',
  'meteor',
  'gradient',
] as const;

export type WledEffect = (typeof WLED_EFFECTS)[number];

export const ASSISTANT_GENDERS = ['laki-laki', 'perempuan'] as const;
export type AssistantGender = (typeof ASSISTANT_GENDERS)[number];

export const AVATAR_MODES = ['default', 'custom'] as const;
export type AvatarMode = (typeof AVATAR_MODES)[number];

export const AVATAR_EMOTIONS = [
  'neutral',
  'happy',
  'tease',
  'angry',
  'sad',
  'shy',
  'shock',
] as const;
export type AvatarEmotion = (typeof AVATAR_EMOTIONS)[number];

export const AVATAR_EMOTION_OPTIONS: readonly {
  readonly id: AvatarEmotion;
  readonly label: string;
  readonly emoji: string;
  readonly hint: string;
}[] = [
  { id: 'neutral', label: 'Santai', emoji: '🙂', hint: 'Tenang & ramah' },
  { id: 'happy', label: 'Senang', emoji: '😄', hint: 'Ceria, bangga & bersemangat' },
  { id: 'tease', label: 'Mesum / Goda', emoji: '😜', hint: 'Mata sayu menggoda + julur lidah' },
  { id: 'angry', label: 'Marah / Galak', emoji: '😠', hint: 'Alis tajam & cemberut kesal' },
  { id: 'sad', label: 'Sedih / Ngambek', emoji: '🥺', hint: 'Alis sendu & sedikit menunduk' },
  { id: 'shy', label: 'Malu / Salting', emoji: '😳', hint: 'Rona pipi merah muda & salting' },
  { id: 'shock', label: 'Kaget', emoji: '😲', hint: 'Mulut terperangah kaget' },
];

export const MAX_API_KEYS_PER_USER = 10;
export const CONTROLLER_ONLINE_THRESHOLD_MS = 30_000;

export interface GpioOption {
  readonly pin: number;
  readonly label: string;
  readonly note: string;
}

export const NODEMCU_GPIO_OPTIONS: readonly GpioOption[] = [
  { pin: 5, label: 'D1 (GPIO 5)', note: 'Relay CH1 PCB (direkomendasikan)' },
  { pin: 4, label: 'D2 (GPIO 4)', note: 'Relay CH2 PCB (direkomendasikan)' },
  { pin: 14, label: 'D5 (GPIO 14)', note: 'Relay CH3 PCB (direkomendasikan)' },
  { pin: 12, label: 'D6 (GPIO 12)', note: 'Relay CH4 PCB (direkomendasikan)' },
  { pin: 13, label: 'D7 (GPIO 13)', note: 'Input Push Button CH1 pada PCB 4CH' },
  { pin: 0, label: 'D3 (GPIO 0)', note: 'Input Push Button CH3 pada PCB 4CH (HIGH saat boot)' },
  { pin: 2, label: 'D4 (GPIO 2)', note: 'Input Push Button CH2 pada PCB 4CH / LED internal' },
  { pin: 15, label: 'D8 (GPIO 15)', note: 'Harus LOW saat boot' },
  { pin: 16, label: 'D0 (GPIO 16)', note: 'Input Push Button CH4 (wajib pull-up 4.7k)' },
];

export const WLED_GPIO_OPTIONS: readonly GpioOption[] = [
  { pin: 2, label: 'D4 (GPIO 2)', note: 'Direkomendasikan untuk WS2812 Data' },
  { pin: 4, label: 'D2 (GPIO 4)', note: 'Alternatif pin Data WS2812' },
  { pin: 5, label: 'D1 (GPIO 5)', note: 'Alternatif pin Data WS2812' },
  { pin: 14, label: 'D5 (GPIO 14)', note: 'Alternatif pin Data WS2812' },
  { pin: 12, label: 'D6 (GPIO 12)', note: 'Alternatif pin Data WS2812' },
  { pin: 13, label: 'D7 (GPIO 13)', note: 'Alternatif pin Data WS2812' },
];

export function formatGpioLabel(pin: number): string {
  const found = NODEMCU_GPIO_OPTIONS.find((item) => item.pin === pin);
  return found ? found.label : `GPIO ${String(pin)}`;
}

export function formatWledGpioLabel(pin: number): string {
  const found = WLED_GPIO_OPTIONS.find((item) => item.pin === pin);
  return found ? found.label : formatGpioLabel(pin);
}

export function isControllerOnline(lastSeen: string | null): boolean {
  if (!lastSeen) return false;
  const diff = Date.now() - new Date(lastSeen).getTime();
  return diff >= 0 && diff <= CONTROLLER_ONLINE_THRESHOLD_MS;
}

export interface StyleOption {
  readonly id: string;
  readonly label: string;
}

export const ASSISTANT_STYLE_OPTIONS: readonly StyleOption[] = [
  { id: 'santai', label: 'Santai' },
  { id: 'ceria', label: 'Ceria' },
  { id: 'perhatian', label: 'Perhatian' },
  { id: 'suka bercanda', label: 'Suka Bercanda' },
  { id: 'sopan', label: 'Sopan & Ramah' },
  { id: 'gaul', label: 'Gaul & Akrab' },
  { id: 'ringkas', label: 'Ringkas & To-the-point' },
  { id: 'tenang', label: 'Tenang & Elegan' },
];

export interface EyeRigPoint {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
}

export interface MouthRigPoint {
  readonly x: number;
  readonly y: number;
  readonly rx: number;
  readonly ry: number;
  readonly curve?: number;
}

export interface AvatarRig {
  readonly leftEye: EyeRigPoint;
  readonly rightEye: EyeRigPoint;
  readonly mouth: MouthRigPoint;
  readonly neckY: number;
  readonly motionIntensity: number;
}

export interface ModularAvatarRig {
  readonly eyeX: number;
  readonly eyeY: number;
  readonly eyeScale: number;
  readonly mouthX: number;
  readonly mouthY: number;
  readonly mouthScale: number;
  readonly neckY: number;
  readonly blushIntensity: number;
  readonly motionIntensity: number;
}

export interface ModularAvatarConfig {
  readonly baseImageUrl: string;
  readonly eyesSheetUrl: string;
  readonly mouthsSheetUrl: string;
  readonly rig: ModularAvatarRig;
}

export interface CustomAvatarConfig {
  readonly variant?: 'single' | 'modular';
  readonly imageDataUrl: string;
  readonly rig: AvatarRig;
  readonly modular?: ModularAvatarConfig;
}

export interface AssistantProfile {
  readonly name: string;
  readonly gender: AssistantGender;
  readonly styles: readonly string[];
  readonly description: string;
  readonly avatarMode?: AvatarMode;
  readonly customAvatar?: CustomAvatarConfig | null;
}

export const DEFAULT_AVATAR_RIG: AvatarRig = {
  leftEye: { x: 0.405, y: 0.415, rx: 0.065, ry: 0.045 },
  rightEye: { x: 0.595, y: 0.415, rx: 0.065, ry: 0.045 },
  mouth: { x: 0.5, y: 0.555, rx: 0.085, ry: 0.055, curve: -0.25 },
  neckY: 0.67,
  motionIntensity: 1.0,
};

export const DEFAULT_MODULAR_RIG: ModularAvatarRig = {
  eyeX: 0.51,
  eyeY: 0.383,
  eyeScale: 0.235,
  mouthX: 0.51,
  mouthY: 0.503,
  mouthScale: 0.095,
  neckY: 0.649,
  blushIntensity: 0.85,
  motionIntensity: 1.0,
};

export const DEFAULT_MODULAR_AVATAR: ModularAvatarConfig = {
  baseImageUrl: '/avatars/seren-hd/base.png',
  eyesSheetUrl: '/avatars/seren-hd/eyes.png',
  mouthsSheetUrl: '/avatars/seren-hd/mouths.png',
  rig: DEFAULT_MODULAR_RIG,
};

export const DEFAULT_ASSISTANT_PROFILE: AssistantProfile = {
  name: 'Surya',
  gender: 'laki-laki',
  styles: ['santai', 'ceria', 'suka bercanda'],
  description: '',
  avatarMode: 'default',
  customAvatar: null,
};

export interface VoiceOption {
  readonly id: string;
  readonly label: string;
  readonly gender: AssistantGender;
  readonly note: string;
}

export const GEMINI_VOICE_OPTIONS: readonly VoiceOption[] = [
  {
    id: 'Leda',
    label: 'Leda — Youthful (Muda & Segar)',
    gender: 'perempuan',
    note: 'Suara perempuan terdengar muda, ringan, dan ekspresif',
  },
  {
    id: 'Aoede',
    label: 'Aoede — Breezy (Santai & Natural)',
    gender: 'perempuan',
    note: 'Suara perempuan santai dan mengalir seperti teman ngobrol',
  },
  {
    id: 'Sulafat',
    label: 'Sulafat — Warm (Hangat & Lembut)',
    gender: 'perempuan',
    note: 'Suara perempuan hangat, lembut, dan intim',
  },
  {
    id: 'Zephyr',
    label: 'Zephyr — Bright (Cerah & Jelas)',
    gender: 'perempuan',
    note: 'Suara perempuan cerah dan artikulatif ala asisten',
  },
  {
    id: 'Achernar',
    label: 'Achernar — Soft (Halus & Kalem)',
    gender: 'perempuan',
    note: 'Suara perempuan halus dan menenangkan',
  },
  {
    id: 'Puck',
    label: 'Puck — Upbeat (Ceria & Ramah)',
    gender: 'laki-laki',
    note: 'Suara laki-laki bersemangat dan ramah',
  },
  {
    id: 'Achird',
    label: 'Achird — Friendly (Akrab & Hangat)',
    gender: 'laki-laki',
    note: 'Suara laki-laki akrab dan natural',
  },
  {
    id: 'Zubenelgenubi',
    label: 'Zubenelgenubi — Casual (Santai)',
    gender: 'laki-laki',
    note: 'Suara laki-laki kasual untuk obrolan sehari-hari',
  },
  {
    id: 'Charon',
    label: 'Charon — Informative (Jelas)',
    gender: 'laki-laki',
    note: 'Suara laki-laki informatif dan tenang',
  },
  {
    id: 'Orus',
    label: 'Orus — Firm (Tegas & Berwibawa)',
    gender: 'laki-laki',
    note: 'Suara laki-laki tegas dan mantap',
  },
];

export const ALLOWED_GEMINI_VOICE_SET = new Set(GEMINI_VOICE_OPTIONS.map((v) => v.id));

export interface VoiceSettings {
  readonly geminiVoice: string;
  readonly pitch: number;
  readonly rate: number;
  readonly warmEq: boolean;
}

export interface VoicePreset {
  readonly id: string;
  readonly label: string;
  readonly pitch: number;
  readonly rate: number;
  readonly warmEq: boolean;
}

export const VOICE_PRESETS: readonly VoicePreset[] = [
  { id: 'muda-ceria', label: 'Muda & Ceria', pitch: 14, rate: 6, warmEq: true },
  { id: 'muda-manis', label: 'Muda & Manis', pitch: 10, rate: -2, warmEq: true },
  { id: 'hangat-lembut', label: 'Hangat & Lembut', pitch: -2, rate: -6, warmEq: true },
  { id: 'natural', label: 'Natural Seimbang', pitch: 6, rate: 4, warmEq: true },
];

export function getDefaultVoiceSettings(gender: AssistantGender): VoiceSettings {
  return gender === 'perempuan'
    ? { geminiVoice: 'Aoede', pitch: 10, rate: 4, warmEq: true }
    : { geminiVoice: 'Puck', pitch: 4, rate: 4, warmEq: true };
}

export const UI_THEME_STYLES = ['solid', 'glassmorph'] as const;
export type UiThemeStyle = (typeof UI_THEME_STYLES)[number];

export interface UiThemeSettings {
  readonly style: UiThemeStyle;
}

export interface WledEffectOption {
  readonly id: WledEffect;
  readonly label: string;
  readonly note: string;
}

export const WLED_EFFECT_OPTIONS: readonly WledEffectOption[] = [
  { id: 'solid', label: 'Solid (Diam)', note: 'Warna stabil merata' },
  { id: 'breathe', label: 'Breathe (Bernapas)', note: 'Redup-terang lembut & tenang' },
  { id: 'rainbow', label: 'Rainbow (Pelangi)', note: 'Spektrum warna mengalir' },
  { id: 'gradient', label: 'Gradient (Gradasi)', note: 'Perpaduan warna harmonis' },
  { id: 'sparkle', label: 'Sparkle (Kerlip)', note: 'Kilau bintang di atas warna' },
  { id: 'chase', label: 'Chase (Berjalan)', note: 'Titik cahaya berlari' },
  { id: 'meteor', label: 'Meteor (Komet)', note: 'Ekor cahaya melintas' },
  { id: 'fire', label: 'Fire (Api Hangat)', note: 'Simulasi cahaya api hangat' },
];

export const WLED_QUICK_COLORS: readonly { readonly name: string; readonly hex: string }[] = [
  { name: 'Biru', hex: '#2563EB' },
  { name: 'Merah', hex: '#EF4444' },
  { name: 'Hijau', hex: '#22C55E' },
  { name: 'Kuning', hex: '#FACC15' },
  { name: 'Pink', hex: '#EC4899' },
  { name: 'Ungu', hex: '#9333EA' },
  { name: 'Cyan', hex: '#06B6D4' },
  { name: 'Oranye', hex: '#F97316' },
  { name: 'Warm White', hex: '#FDBA74' },
  { name: 'Cool White', hex: '#E0F2FE' },
];

export function sanitizeHexColor(raw: unknown, fallback = '#38BDF8'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().toUpperCase();
  if (/^#[0-9A-F]{6}$/.test(cleaned)) return cleaned;
  if (/^[0-9A-F]{6}$/.test(cleaned)) return `#${cleaned}`;
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const safe = sanitizeHexColor(hex);
  const num = Number.parseInt(safe.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function isValidWledEffect(val: unknown): val is WledEffect {
  return typeof val === 'string' && WLED_EFFECTS.includes(val as WledEffect);
}

export function clampWledByte(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, Math.round(val)));
}

export function sanitizeAvatarRig(raw: unknown): AvatarRig {
  const clampRange = (val: unknown, min: number, max: number, fallback: number): number => {
    if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
    return Math.min(max, Math.max(min, val));
  };
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const le = (r.leftEye && typeof r.leftEye === 'object' ? r.leftEye : {}) as Record<
    string,
    unknown
  >;
  const re = (r.rightEye && typeof r.rightEye === 'object' ? r.rightEye : {}) as Record<
    string,
    unknown
  >;
  const mo = (r.mouth && typeof r.mouth === 'object' ? r.mouth : {}) as Record<string, unknown>;

  return {
    leftEye: {
      x: clampRange(le.x, 0.08, 0.92, DEFAULT_AVATAR_RIG.leftEye.x),
      y: clampRange(le.y, 0.08, 0.92, DEFAULT_AVATAR_RIG.leftEye.y),
      rx: clampRange(le.rx, 0.025, 0.16, DEFAULT_AVATAR_RIG.leftEye.rx),
      ry: clampRange(le.ry, 0.02, 0.14, DEFAULT_AVATAR_RIG.leftEye.ry),
    },
    rightEye: {
      x: clampRange(re.x, 0.08, 0.92, DEFAULT_AVATAR_RIG.rightEye.x),
      y: clampRange(re.y, 0.08, 0.92, DEFAULT_AVATAR_RIG.rightEye.y),
      rx: clampRange(re.rx, 0.025, 0.16, DEFAULT_AVATAR_RIG.rightEye.rx),
      ry: clampRange(re.ry, 0.02, 0.14, DEFAULT_AVATAR_RIG.rightEye.ry),
    },
    mouth: {
      x: clampRange(mo.x, 0.1, 0.9, DEFAULT_AVATAR_RIG.mouth.x),
      y: clampRange(mo.y, 0.15, 0.92, DEFAULT_AVATAR_RIG.mouth.y),
      rx: clampRange(mo.rx, 0.03, 0.22, DEFAULT_AVATAR_RIG.mouth.rx),
      ry: clampRange(mo.ry, 0.02, 0.15, DEFAULT_AVATAR_RIG.mouth.ry),
      curve: clampRange(mo.curve, -0.6, 0.45, DEFAULT_AVATAR_RIG.mouth.curve ?? -0.25),
    },
    neckY: clampRange(r.neckY, 0.35, 0.95, DEFAULT_AVATAR_RIG.neckY),
    motionIntensity: clampRange(r.motionIntensity, 0.2, 1.6, DEFAULT_AVATAR_RIG.motionIntensity),
  };
}

export function sanitizeModularRig(raw: unknown): ModularAvatarRig {
  const clampRange = (val: unknown, min: number, max: number, fallback: number): number => {
    if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
    return Math.min(max, Math.max(min, val));
  };
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    eyeX: clampRange(r.eyeX, 0.25, 0.75, DEFAULT_MODULAR_RIG.eyeX),
    eyeY: clampRange(r.eyeY, 0.18, 0.65, DEFAULT_MODULAR_RIG.eyeY),
    eyeScale: clampRange(r.eyeScale, 0.1, 0.48, DEFAULT_MODULAR_RIG.eyeScale),
    mouthX: clampRange(r.mouthX, 0.25, 0.75, DEFAULT_MODULAR_RIG.mouthX),
    mouthY: clampRange(r.mouthY, 0.3, 0.78, DEFAULT_MODULAR_RIG.mouthY),
    mouthScale: clampRange(r.mouthScale, 0.04, 0.25, DEFAULT_MODULAR_RIG.mouthScale),
    neckY: clampRange(r.neckY, 0.4, 0.9, DEFAULT_MODULAR_RIG.neckY),
    blushIntensity: clampRange(r.blushIntensity, 0, 1.6, DEFAULT_MODULAR_RIG.blushIntensity),
    motionIntensity: clampRange(r.motionIntensity, 0.2, 1.6, DEFAULT_MODULAR_RIG.motionIntensity),
  };
}

function isValidAvatarImageSource(src: string, maxLen = 850_000): boolean {
  if (!src || src.length > maxLen) return false;
  return (
    src.startsWith('/avatars/') ||
    src.startsWith('data:image/webp;base64,') ||
    src.startsWith('data:image/png;base64,') ||
    src.startsWith('data:image/jpeg;base64,')
  );
}

export function sanitizeCustomAvatar(raw: unknown): CustomAvatarConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (obj.variant === 'modular' && obj.modular && typeof obj.modular === 'object') {
    const mod = obj.modular as Record<string, unknown>;
    const baseImageUrl = typeof mod.baseImageUrl === 'string' ? mod.baseImageUrl.trim() : '';
    const eyesSheetUrl = typeof mod.eyesSheetUrl === 'string' ? mod.eyesSheetUrl.trim() : '';
    const mouthsSheetUrl = typeof mod.mouthsSheetUrl === 'string' ? mod.mouthsSheetUrl.trim() : '';

    if (
      !isValidAvatarImageSource(baseImageUrl) ||
      !isValidAvatarImageSource(eyesSheetUrl) ||
      !isValidAvatarImageSource(mouthsSheetUrl)
    ) {
      return null;
    }

    return {
      variant: 'modular',
      imageDataUrl: baseImageUrl,
      rig: sanitizeAvatarRig(obj.rig),
      modular: {
        baseImageUrl,
        eyesSheetUrl,
        mouthsSheetUrl,
        rig: sanitizeModularRig(mod.rig),
      },
    };
  }

  const dataUrl = typeof obj.imageDataUrl === 'string' ? obj.imageDataUrl.trim() : '';
  if (!isValidAvatarImageSource(dataUrl, 850_000)) {
    return null;
  }

  return {
    variant: 'single',
    imageDataUrl: dataUrl,
    rig: sanitizeAvatarRig(obj.rig),
  };
}

export const SCHEDULE_TARGET_TYPES = ['device', 'wled', 'room'] as const;
export type ScheduleTargetType = (typeof SCHEDULE_TARGET_TYPES)[number];

export const SCHEDULE_KINDS = ['on_off_window', 'single'] as const;
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];

export const SCHEDULE_ACTIONS = ['on', 'off'] as const;
export type ScheduleAction = (typeof SCHEDULE_ACTIONS)[number];

export const SCHEDULE_DAYS_OPTIONS: readonly {
  readonly value: number;
  readonly shortLabel: string;
  readonly label: string;
}[] = [
  { value: 1, shortLabel: 'Sen', label: 'Senin' },
  { value: 2, shortLabel: 'Sel', label: 'Selasa' },
  { value: 3, shortLabel: 'Rab', label: 'Rabu' },
  { value: 4, shortLabel: 'Kam', label: 'Kamis' },
  { value: 5, shortLabel: 'Jum', label: 'Jumat' },
  { value: 6, shortLabel: 'Sab', label: 'Sabtu' },
  { value: 0, shortLabel: 'Min', label: 'Minggu' },
];

export const SCHEDULE_TIMEZONE_OPTIONS: readonly {
  readonly id: string;
  readonly label: string;
}[] = [
  { id: 'Asia/Jakarta', label: 'WIB (Asia/Jakarta)' },
  { id: 'Asia/Makassar', label: 'WITA (Asia/Makassar)' },
  { id: 'Asia/Jayapura', label: 'WIT (Asia/Jayapura)' },
];
