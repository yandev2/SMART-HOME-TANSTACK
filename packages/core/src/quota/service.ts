import { cacheService } from '../cache/redis-cache.js';
import type { DecryptedApiKeyEntry, StoredApiKeyEntry } from '../crypto/index.js';
import { countTodayAssistantMessages, insertQuotaEvent, listQuotaEventsSince } from './dal.js';

export const GEMINI_FREE_TIER_LIMITS = {
  RPD_LIMIT: 1500,
  RPM_LIMIT: 15,
  TPM_LIMIT: 1_000_000,
  DAILY_TOKEN_BUDGET: 1_500_000,
  ESTIMATED_TOKENS_PER_CHAT: 1900,
  ESTIMATED_TOKENS_PER_TTS_PREVIEW: 450,
} as const;

export type GeminiRequestKind = 'live-voice' | 'chat-text' | 'tts-preview';

export interface PerKeyCooldownState {
  readonly cooldownUntilMs: number;
  readonly dailyExhausted: boolean;
  readonly lastError: string | null;
}

export function getPacificQuotaWindow(nowMs = Date.now()) {
  const now = new Date(nowMs);
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = fmt.formatToParts(now);
  const getPart = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');

  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  const hour = getPart('hour') % 24;
  const minute = getPart('minute');
  const second = getPart('second');

  const elapsedTodayMs = ((hour * 60 + minute) * 60 + second) * 1000 + (nowMs % 1000);
  const dayStartMs = nowMs - elapsedTodayMs;
  const nextResetMs = dayStartMs + 24 * 60 * 60 * 1000;
  const dayKey = `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const wibFmt = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const resetWibLabel = `${wibFmt.format(new Date(nextResetMs)).replace('.', ':')} WIB`;

  return {
    dayKey,
    dayStartMs,
    dayStartIso: new Date(dayStartMs).toISOString(),
    nextResetMs,
    nextResetIso: new Date(nextResetMs).toISOString(),
    resetInSeconds: Math.max(0, Math.ceil((nextResetMs - nowMs) / 1000)),
    resetWibLabel,
  };
}

function cooldownCacheKey(userId: string, keyId: string): string {
  return `gemini:cooldown:${userId}:${keyId}`;
}

export async function getKeyCooldownState(
  userId: string,
  keyId: string,
): Promise<PerKeyCooldownState> {
  const cached = await cacheService.getJson<PerKeyCooldownState>(cooldownCacheKey(userId, keyId));
  if (!cached) {
    return { cooldownUntilMs: 0, dailyExhausted: false, lastError: null };
  }
  return cached;
}

export async function recordKeyRateLimit(
  userId: string,
  keyId: string,
  options: {
    isDailyExhausted: boolean;
    cooldownMs?: number;
    errorMessage?: string;
  },
): Promise<void> {
  const cooldownMs = options.cooldownMs ?? 60_000;
  const ttlSec = options.isDailyExhausted ? 3600 * 12 : Math.max(5, Math.ceil(cooldownMs / 1000));
  await cacheService.setJson(
    cooldownCacheKey(userId, keyId),
    {
      cooldownUntilMs: options.isDailyExhausted
        ? Date.now() + ttlSec * 1000
        : Date.now() + cooldownMs,
      dailyExhausted: options.isDailyExhausted,
      lastError: options.errorMessage ?? 'Rate limit / kuota terlampaui',
    },
    ttlSec,
  );
}

export async function clearGeminiCooldown(userId: string, keyId?: string): Promise<void> {
  if (keyId) {
    await cacheService.del(cooldownCacheKey(userId, keyId));
  }
}

export async function recordGeminiRequest(
  userId: string,
  kind: GeminiRequestKind,
  estimatedTokens: number,
  countedInDb: boolean,
  keyId = 'primary',
): Promise<void> {
  await insertQuotaEvent({
    userId,
    tokenId: keyId,
    source: kind,
    requestCount: 1,
    estimatedTokens,
    countedInDb,
  });
}

export async function archiveDeletedChatQuota(
  userId: string,
  deletedCount: number,
  estimatedTokens: number,
): Promise<void> {
  if (deletedCount <= 0) return;
  await insertQuotaEvent({
    userId,
    tokenId: 'archived',
    source: 'archived-delete',
    requestCount: deletedCount,
    estimatedTokens,
    countedInDb: false,
  });
}

export function classifyGeminiFailoverError(err: unknown): {
  shouldFailover: boolean;
  isDailyExhausted: boolean;
  reason: string;
} {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('429') ||
    msg.includes('rate limit')
  ) {
    const isDaily = msg.includes('daily') || msg.includes('per_day') || msg.includes('rpd');
    return {
      shouldFailover: true,
      isDailyExhausted: isDaily,
      reason: isDaily ? 'Kuota harian token habis' : 'Batas RPM terlampaui (429)',
    };
  }
  if (
    msg.includes('api key not valid') ||
    msg.includes('permission_denied') ||
    msg.includes('401') ||
    msg.includes('403')
  ) {
    return {
      shouldFailover: true,
      isDailyExhausted: true,
      reason: 'API Key tidak valid atau ditolak',
    };
  }
  return {
    shouldFailover: false,
    isDailyExhausted: false,
    reason: err instanceof Error ? err.message : 'Error eksternal Gemini',
  };
}

export async function selectOrderedCandidateKeys(
  userId: string,
  keys: readonly DecryptedApiKeyEntry[],
): Promise<DecryptedApiKeyEntry[]> {
  const nowMs = Date.now();
  const states = await Promise.all(keys.map((k) => getKeyCooldownState(userId, k.id)));

  const ready: DecryptedApiKeyEntry[] = [];
  const cooling: DecryptedApiKeyEntry[] = [];

  keys.forEach((k, idx) => {
    const st = states[idx];
    if (st && !st.dailyExhausted && st.cooldownUntilMs <= nowMs) {
      ready.push(k);
    } else {
      cooling.push(k);
    }
  });

  return [...ready, ...cooling];
}

export async function getUserQuotaSummary(
  userId: string,
  storedKeys: readonly StoredApiKeyEntry[],
) {
  const nowMs = Date.now();
  const windowInfo = getPacificQuotaWindow(nowMs);
  const oneMinuteAgoMs = nowMs - 60_000;

  // Bangun 7 bucket hari kalender WIB (Asia/Jakarta) dari 6 hari lalu s.d. hari ini
  const wibDateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const wibShortDayFmt = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
  });
  const wibShortDateFmt = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
  });
  const wibFullDateFmt = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });

  const dayBuckets: Array<{
    dateKey: string;
    dayLabel: string;
    dateLabel: string;
    fullDateLabel: string;
    chatText: number;
    liveVoice: number;
    ttsPreview: number;
    other: number;
    countedInDbEvents: number;
    dbMessages: number;
    estimatedTokens: number;
  }> = [];
  const dayBucketMap = new Map<string, (typeof dayBuckets)[number]>();

  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(nowMs - offset * 24 * 60 * 60 * 1000);
    const dateKey = wibDateFmt.format(d);
    if (!dayBucketMap.has(dateKey)) {
      const bucket = {
        dateKey,
        dayLabel: wibShortDayFmt.format(d),
        dateLabel: wibShortDateFmt.format(d),
        fullDateLabel: wibFullDateFmt.format(d),
        chatText: 0,
        liveVoice: 0,
        ttsPreview: 0,
        other: 0,
        countedInDbEvents: 0,
        dbMessages: 0,
        estimatedTokens: 0,
      };
      dayBuckets.push(bucket);
      dayBucketMap.set(dateKey, bucket);
    }
  }

  const querySinceMs = Math.min(windowInfo.dayStartMs, nowMs - 7 * 24 * 60 * 60 * 1000);
  const querySince = new Date(querySinceMs);

  const [recentDbMessages7d, allQuotaEvents7d] = await Promise.all([
    countTodayAssistantMessages(userId, querySince),
    listQuotaEventsSince(userId, querySince),
  ]);

  const todayDbMessages = recentDbMessages7d.filter(
    (m) => m.createdAt.getTime() >= windowInfo.dayStartMs,
  );
  const quotaEvents = allQuotaEvents7d.filter(
    (e) => e.createdAt.getTime() >= windowInfo.dayStartMs,
  );

  for (const msg of recentDbMessages7d) {
    const key = wibDateFmt.format(msg.createdAt);
    const bucket = dayBucketMap.get(key);
    if (bucket) {
      bucket.dbMessages += 1;
    }
  }

  const perToken7dMap = new Map<string, { requests: number; estimatedTokens: number }>();

  for (const ev of allQuotaEvents7d) {
    const key = wibDateFmt.format(ev.createdAt);
    const bucket = dayBucketMap.get(key);
    if (bucket) {
      if (ev.source === 'chat-text') bucket.chatText += ev.requestCount;
      else if (ev.source === 'live-voice') bucket.liveVoice += ev.requestCount;
      else if (ev.source === 'tts-preview') bucket.ttsPreview += ev.requestCount;
      else bucket.other += ev.requestCount;

      if (ev.countedInDb) bucket.countedInDbEvents += ev.requestCount;
      bucket.estimatedTokens += ev.estimatedTokens;
    }

    const tokenAgg = perToken7dMap.get(ev.tokenId) ?? { requests: 0, estimatedTokens: 0 };
    tokenAgg.requests += ev.requestCount;
    tokenAgg.estimatedTokens += ev.estimatedTokens;
    perToken7dMap.set(ev.tokenId, tokenAgg);
  }

  const weeklyUsage = dayBuckets.map((b) => {
    // Reconcile chatMessages yang belum tercatat di quota_events agar tidak double-count maupun undercount
    const missingDbChats = Math.max(0, b.dbMessages - b.countedInDbEvents);
    const chatText = b.chatText + missingDbChats;
    const requests = chatText + b.liveVoice + b.ttsPreview + b.other;
    const estimatedTokens =
      b.estimatedTokens + missingDbChats * GEMINI_FREE_TIER_LIMITS.ESTIMATED_TOKENS_PER_CHAT;
    return {
      dateKey: b.dateKey,
      dayLabel: b.dayLabel,
      dateLabel: b.dateLabel,
      fullDateLabel: b.fullDateLabel,
      requests,
      estimatedTokens,
      chatText,
      liveVoice: b.liveVoice,
      ttsPreview: b.ttsPreview,
    };
  });

  const weeklyTotalRequests = weeklyUsage.reduce((acc, d) => acc + d.requests, 0);
  const weeklyTotalTokens = weeklyUsage.reduce((acc, d) => acc + d.estimatedTokens, 0);
  const weeklySourceMix = weeklyUsage.reduce(
    (acc, d) => ({
      chatText: acc.chatText + d.chatText,
      liveVoice: acc.liveVoice + d.liveVoice,
      ttsPreview: acc.ttsPreview + d.ttsPreview,
    }),
    { chatText: 0, liveVoice: 0, ttsPreview: 0 },
  );
  const peakDay = weeklyUsage.reduce<(typeof weeklyUsage)[number] | null>((best, curr) => {
    if (!best || curr.requests > best.requests) return curr;
    return best;
  }, null);

  const recentDbMessages = todayDbMessages.filter((m) => m.createdAt.getTime() >= oneMinuteAgoMs);
  const nonDbEvents = quotaEvents.filter((e) => !e.countedInDb);
  const nonDbLastMinute = nonDbEvents.filter((e) => e.createdAt.getTime() >= oneMinuteAgoMs);

  const tokenCount = storedKeys.length;
  const hasApiKey = tokenCount > 0;
  const poolMultiplier = Math.max(1, tokenCount);

  const pooledRpdLimit = GEMINI_FREE_TIER_LIMITS.RPD_LIMIT * poolMultiplier;
  const pooledRpmLimit = GEMINI_FREE_TIER_LIMITS.RPM_LIMIT * poolMultiplier;
  const pooledTokenBudget = GEMINI_FREE_TIER_LIMITS.DAILY_TOKEN_BUDGET * poolMultiplier;

  const dbRequestsToday = todayDbMessages.length;
  const extraRequestsToday = nonDbEvents.reduce((acc, ev) => acc + ev.requestCount, 0);
  const usedRpd = dbRequestsToday + extraRequestsToday;
  const remainingRpd = Math.max(0, pooledRpdLimit - usedRpd);
  const percentRemainingRpd = Math.max(
    0,
    Math.min(100, Math.round((remainingRpd / pooledRpdLimit) * 1000) / 10),
  );

  const usedRpm =
    recentDbMessages.length + nonDbLastMinute.reduce((acc, ev) => acc + ev.requestCount, 0);
  const remainingRpm = Math.max(0, pooledRpmLimit - usedRpm);

  const dbTokensToday = todayDbMessages.reduce((acc, msg) => {
    const charTokens = Math.ceil((msg.content?.length ?? 0) / 4);
    return acc + 1800 + charTokens;
  }, 0);
  const extraTokensToday = nonDbEvents.reduce((acc, ev) => acc + ev.estimatedTokens, 0);
  const usedTokensToday = dbTokensToday + extraTokensToday;
  const remainingTokensToday = Math.max(0, pooledTokenBudget - usedTokensToday);

  const cooldownStates = await Promise.all(
    storedKeys.map((k) => getKeyCooldownState(userId, k.id)),
  );

  const tokens = storedKeys.map((k, idx) => {
    const st = cooldownStates[idx] ?? {
      cooldownUntilMs: 0,
      dailyExhausted: false,
      lastError: null,
    };
    const cooldownSec =
      st.cooldownUntilMs > nowMs ? Math.ceil((st.cooldownUntilMs - nowMs) / 1000) : 0;
    const status = st.dailyExhausted
      ? ('exhausted' as const)
      : cooldownSec > 0
        ? ('cooldown' as const)
        : ('ready' as const);

    const keyEvents = quotaEvents.filter((e) => e.tokenId === k.id);
    const usedTodayForKey = keyEvents.reduce((acc, e) => acc + e.requestCount, 0);
    const key7d = perToken7dMap.get(k.id) ?? { requests: 0, estimatedTokens: 0 };

    return {
      id: k.id,
      label: k.label,
      maskedKey: k.maskedKey,
      priority: idx + 1,
      isPrimary: idx === 0,
      isActiveNow: status === 'ready',
      status,
      cooldownRemainingSec: cooldownSec,
      usedToday: usedTodayForKey,
      used7d: key7d.requests,
      tokens7d: key7d.estimatedTokens,
      limitToday: GEMINI_FREE_TIER_LIMITS.RPD_LIMIT,
      lastError: st.lastError,
    };
  });

  const readyTokensCount = tokens.filter((t) => t.status === 'ready').length;
  const activeToken = tokens.find((t) => t.isActiveNow) ?? tokens[0] ?? null;
  const allTokensCooling =
    hasApiKey && readyTokensCount === 0 && tokens.some((t) => t.cooldownRemainingSec > 0);
  const minCooldownSec = allTokensCooling
    ? Math.min(
        ...tokens.filter((t) => t.cooldownRemainingSec > 0).map((t) => t.cooldownRemainingSec),
      )
    : 0;

  return {
    hasApiKey,
    tokenCount,
    readyTokensCount,
    activeToken: activeToken
      ? {
          id: activeToken.id,
          label: activeToken.label,
          maskedKey: activeToken.maskedKey,
          priority: activeToken.priority,
        }
      : null,
    status: !hasApiKey
      ? ('no-key' as const)
      : allTokensCooling
        ? ('cooldown' as const)
        : ('ready' as const),
    cooldownRemainingSec: minCooldownSec,
    rpd: {
      used: usedRpd,
      remaining: remainingRpd,
      limit: pooledRpdLimit,
      perTokenLimit: GEMINI_FREE_TIER_LIMITS.RPD_LIMIT,
      percentRemaining: percentRemainingRpd,
      breakdown: {
        chatAndVoice: dbRequestsToday,
        voiceTestPreview: extraRequestsToday,
      },
    },
    rpm: {
      used: usedRpm,
      remaining: remainingRpm,
      limit: pooledRpmLimit,
      perTokenLimit: GEMINI_FREE_TIER_LIMITS.RPM_LIMIT,
    },
    tokensToday: {
      used: usedTokensToday,
      remaining: remainingTokensToday,
      limit: pooledTokenBudget,
    },
    tokens,
    weeklyUsage,
    weeklySummary: {
      totalRequests: weeklyTotalRequests,
      totalEstimatedTokens: weeklyTotalTokens,
      avgRequestsPerDay:
        Math.round((weeklyTotalRequests / Math.max(1, weeklyUsage.length)) * 10) / 10,
      avgTokensPerDay: Math.round(weeklyTotalTokens / Math.max(1, weeklyUsage.length)),
      peakDay: peakDay
        ? {
            dateKey: peakDay.dateKey,
            label: peakDay.fullDateLabel,
            requests: peakDay.requests,
            estimatedTokens: peakDay.estimatedTokens,
          }
        : null,
      sourceMix: weeklySourceMix,
    },
    reset: {
      dayStartIso: windowInfo.dayStartIso,
      nextResetIso: windowInfo.nextResetIso,
      resetInSeconds: windowInfo.resetInSeconds,
      resetWibLabel: windowInfo.resetWibLabel,
    },
  };
}
