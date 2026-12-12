import type { AvatarEmotion } from '@repo/contracts';

const EMOTION_RULES: readonly {
  readonly emotion: Exclude<AvatarEmotion, 'neutral'>;
  readonly weight: number;
  readonly patterns: readonly RegExp[];
}[] = [
  {
    emotion: 'tease',
    weight: 3.2,
    patterns: [
      /\b(mesum|nakal|(?:meng|di)?goda(?:in|nya)?|(?:meng|di|nge|ber)?gombal(?:in|nya)?|(?:nge|me|di)?rayu(?:in|nya)?|genit|jahil|jail|ssst+|blee+|cie+|hayoloh|sayang|manja|cium|peluk|seksi|kepo)\b/i,
      /\b(wkwk+|hihi+|hehe+)\b/i,
      /(?:😉|😜|😏|😈|💋|😘)/u,
    ],
  },
  {
    emotion: 'shy',
    weight: 3.2,
    patterns: [
      /\b(malu(?:-malu)?|salting|salah tingkah|grogi|kikuk|deg-degan|(?:ter)?sipu(?:-sipu)?|merona|ih+ bos|jangan gitu|aduh+ bos|blush)\b/i,
      /(?:😳|🙈|🥺👉👈|💕)/u,
    ],
  },
  {
    emotion: 'angry',
    weight: 3,
    patterns: [
      /\b(marah|kesel|kesal|sebel|sebal|bandel|bawel|nyebelin|galak|awas ya|jangan macam|hmph+|hmp+|grr+|diem|parah lu|males ah|bodo amat|ngeselin|bete|jutek|garang)\b/i,
      /(?:😠|😡|💢|😤)/u,
    ],
  },
  {
    emotion: 'sad',
    weight: 2.6,
    patterns: [
      /\b(sedih|maaf|sorry|sory|yah+|kasihan|nangis|galau|kangen|sepi|kecewa|ngambek|sendu|murung|cemberut|gagal|offline|keselek|belum nyambung|tidak tersedia|error)\b/i,
      /(?:😢|😭|😔|😞|🥺)/u,
    ],
  },
  {
    emotion: 'shock',
    weight: 3,
    patterns: [
      /\b(kaget|terkejut|syok|shock|astaga|waduh|buset|serius|hah\??|masa sih|woah+|omg|ya ampun|gila|anjir|anjay|eh+\?!)\b/i,
      /(?:😲|😱|🤯|❗)/u,
    ],
  },
  {
    emotion: 'happy',
    weight: 2.2,
    patterns: [
      /\b(senang|seneng|bahagia|ceria|semangat|senyum(?:an)?|manis|lucu|imut|unyu|gemes|gemas|menggemaskan|siap|beres|mantap|mantul|asi+k|yey+|yeay+|hore+|keren|cakep|sip+|berhasil|nyala|sukses|selamat pagi|selamat malam|gaskeun|gas)\b/i,
      /(?:😄|😁|🥳|✨|🔥)/u,
    ],
  },
];

const EXPLICIT_EMOTION_REQUEST_RULES: readonly {
  readonly pattern: RegExp;
  readonly emotion: AvatarEmotion;
}[] = [
  {
    pattern:
      /mesum|nakal|genit|jahil|jail|(?:meng|di)?goda(?:in|nya)?|(?:meng|di|nge|ber)?gombal(?:in|nya)?|(?:nge|me|di)?rayu(?:in|nya)?/,
    emotion: 'tease',
  },
  { pattern: /marah|galak|kesel|kesal|sebel|sebal|bete|jutek|garang/, emotion: 'angry' },
  { pattern: /sedih|ngambek|galau|nangis|sendu|murung|cemberut|kecewa/, emotion: 'sad' },
  { pattern: /malu(?:-malu)?|salting|(?:ter)?sipu(?:-sipu)?|merona|grogi|kikuk/, emotion: 'shy' },
  { pattern: /kaget|terkejut|syok|shock/, emotion: 'shock' },
  {
    pattern:
      /senang|seneng|ceria|bahagia|lucu|imut|unyu|gemes|gemas|menggemaskan|manis|senyum(?:an)?|semangat/,
    emotion: 'happy',
  },
  { pattern: /santai|biasa|normal|datar|kalem|netral/, emotion: 'neutral' },
];

const EXPLICIT_EMOTION_REGEX =
  /\b(?:ekspresi|muka|wajah|mimik|coba|pasang|pakai|pake|tampilin|tunjukin|tunjukkan|kasih|bikin|buat|ubah|ganti)\b[^.!?\n]{0,40}?\b(mesum|nakal|genit|jahil|jail|(?:meng|di)?goda(?:in|nya)?|(?:meng|di|nge|ber)?gombal(?:in|nya)?|(?:nge|me|di)?rayu(?:in|nya)?|marah|galak|kesel|kesal|sebel|sebal|bete|jutek|garang|sedih|ngambek|galau|nangis|sendu|murung|cemberut|kecewa|malu(?:-malu)?|salting|(?:ter)?sipu(?:-sipu)?|merona|grogi|kikuk|kaget|terkejut|syok|shock|senang|seneng|ceria|bahagia|lucu|imut|unyu|gemes|gemas|menggemaskan|manis|senyum(?:an)?|semangat|santai|biasa|normal|datar|kalem|netral)\b/i;

export function detectEmotionFromStreamText(
  assistantText: string,
  userMessage = '',
): AvatarEmotion {
  const combinedAsst = assistantText.trim();
  const explicitMatch = userMessage.toLowerCase().match(EXPLICIT_EMOTION_REGEX);
  if (explicitMatch?.[1]) {
    const keyword = explicitMatch[1];
    for (const rule of EXPLICIT_EMOTION_REQUEST_RULES) {
      if (rule.pattern.test(keyword)) {
        return rule.emotion;
      }
    }
  }

  const targetText = combinedAsst || userMessage;
  let bestEmotion: AvatarEmotion = 'neutral';
  let bestScore = 0;

  for (const rule of EMOTION_RULES) {
    let score = 0;
    for (const pattern of rule.patterns) {
      if (pattern.test(targetText)) {
        score += rule.weight;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestEmotion = rule.emotion;
    }
  }

  return bestScore > 0 ? bestEmotion : 'neutral';
}
