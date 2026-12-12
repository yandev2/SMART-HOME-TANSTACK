export interface SpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence?: number;
}

export interface SpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternative | undefined;
}

export interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: ArrayLike<SpeechRecognitionResult>;
}

export interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string;
}

export interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const SMART_HOME_STT_KEYWORDS = [
  'nyalakan',
  'nyalain',
  'nyala',
  'hidupkan',
  'hidupin',
  'matikan',
  'matiin',
  'mati',
  'padamkan',
  'lampu',
  'kipas',
  'saklar',
  'perangkat',
  'ruangan',
  'kamar',
  'teras',
  'semua',
  'status',
  'cek',
];

export function getSpeechRecognitionConstructor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function pickBestSmartHomeTranscript(
  result: SpeechRecognitionResult,
  domainHints: readonly string[] = [],
): string {
  const count = typeof result.length === 'number' && result.length > 0 ? result.length : 1;
  const fallback = result[0]?.transcript ?? '';
  if (count === 1) return fallback;

  const keywords = new Set<string>(SMART_HOME_STT_KEYWORDS);
  for (const hint of domainHints) {
    for (const token of hint.toLowerCase().split(/\s+/)) {
      const cleaned = token.replace(/[^a-z0-9]/g, '');
      if (cleaned.length >= 2) {
        keywords.add(cleaned);
      }
    }
  }

  let bestTranscript = fallback;
  let bestScore = -1;

  for (let i = 0; i < count; i++) {
    const item = result[i];
    const candidate = item?.transcript ?? '';
    if (!candidate.trim()) continue;

    const words = candidate
      .toLowerCase()
      .split(/\s+/)
      .map((w) => w.replace(/[^a-z0-9]/g, ''))
      .filter(Boolean);

    let score = (count - i) * 0.25;
    if (typeof item?.confidence === 'number') {
      score += item.confidence * 0.5;
    }

    for (const word of words) {
      if (keywords.has(word)) {
        score += 2;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestTranscript = candidate;
    }
  }

  return bestTranscript;
}
