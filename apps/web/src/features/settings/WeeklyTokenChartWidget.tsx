import { Activity, BarChart3, Flame, MessageSquare, Mic, Volume2, Zap } from 'lucide-react';
import { useState } from 'react';
import { Badge, Card } from '@/components/ui';

export interface WeeklyUsageDayDto {
  readonly dateKey: string;
  readonly dayLabel: string;
  readonly dateLabel: string;
  readonly fullDateLabel: string;
  readonly requests: number;
  readonly estimatedTokens: number;
  readonly chatText: number;
  readonly liveVoice: number;
  readonly ttsPreview: number;
}

export interface WeeklySummaryDto {
  readonly totalRequests: number;
  readonly totalEstimatedTokens: number;
  readonly avgRequestsPerDay: number;
  readonly avgTokensPerDay: number;
  readonly peakDay: {
    readonly dateKey: string;
    readonly label: string;
    readonly requests: number;
    readonly estimatedTokens: number;
  } | null;
  readonly sourceMix: {
    readonly chatText: number;
    readonly liveVoice: number;
    readonly ttsPreview: number;
  };
}

interface WeeklyTokenChartWidgetProps {
  weeklyUsage: readonly WeeklyUsageDayDto[];
  weeklySummary: WeeklySummaryDto;
  tokensToday: {
    readonly used: number;
    readonly remaining: number;
    readonly limit: number;
  };
  rpdBreakdown: {
    readonly chatAndVoice: number;
    readonly voiceTestPreview: number;
  };
  resetWibLabel: string;
}

type ChartMetric = 'requests' | 'tokens';

function formatCompactNumber(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

export function WeeklyTokenChartWidget({
  weeklyUsage,
  weeklySummary,
  tokensToday,
  rpdBreakdown,
  resetWibLabel,
}: WeeklyTokenChartWidgetProps) {
  const [metric, setMetric] = useState<ChartMetric>('requests');
  const [focusedDateKey, setFocusedDateKey] = useState<string | null>(
    weeklyUsage[weeklyUsage.length - 1]?.dateKey ?? null,
  );

  const maxVal = Math.max(
    metric === 'requests' ? 4 : 4000,
    ...weeklyUsage.map((d) => (metric === 'requests' ? d.requests : d.estimatedTokens)),
  );
  const midVal = Math.round(maxVal / 2);

  const activeDay =
    weeklyUsage.find((d) => d.dateKey === focusedDateKey) ??
    weeklyUsage[weeklyUsage.length - 1] ??
    null;

  const mixTotal = Math.max(
    1,
    weeklySummary.sourceMix.chatText +
      weeklySummary.sourceMix.liveVoice +
      weeklySummary.sourceMix.ttsPreview,
  );

  const tokenBudgetPercentUsed = Math.min(
    100,
    Math.round((tokensToday.used / Math.max(1, tokensToday.limit)) * 1000) / 10,
  );

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Kiri: Chart Pemakaian 7 Hari */}
      <Card className="flex flex-col justify-between gap-4 p-4 lg:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="text-xs font-semibold text-foreground">
                Pemakaian Token &amp; Request (7 Hari Terakhir)
              </h2>
              <Badge tone="neutral">WIB</Badge>
            </div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Sorot atau ketuk batang hari untuk melihat rincian penggunaan Chat, Live Voice, dan
              TTS.
            </p>
          </div>

          <div
            role="group"
            aria-label="Metrik grafik mingguan"
            className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5"
          >
            <button
              type="button"
              onClick={() => setMetric('requests')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                metric === 'requests'
                  ? 'bg-primary text-primary-fg shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Request
            </button>
            <button
              type="button"
              onClick={() => setMetric('tokens')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                metric === 'tokens'
                  ? 'bg-primary text-primary-fg shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Est. Token
            </button>
          </div>
        </div>

        {/* Highlight Bar Detail Hari Terpilih */}
        {activeDay ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/35 px-3 py-2 text-[11px]">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-foreground">{activeDay.fullDateLabel}</span>
              <span className="text-muted-foreground">•</span>
              <span className="font-semibold text-primary">
                {String(activeDay.requests)} req (~{formatCompactNumber(activeDay.estimatedTokens)}{' '}
                token)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-sky-500" />
                Chat: <strong className="text-foreground">{activeDay.chatText}</strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Live: <strong className="text-foreground">{activeDay.liveVoice}</strong>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-violet-500" />
                TTS: <strong className="text-foreground">{activeDay.ttsPreview}</strong>
              </span>
            </div>
          </div>
        ) : null}

        {/* Grafik Batang Vertikal 7 Hari */}
        <div className="relative pt-2">
          <div className="flex gap-2">
            {/* Y-Axis Scale Labels */}
            <div className="flex h-44 flex-col justify-between pb-6 text-right font-mono text-[10px] text-muted-foreground">
              <span>{metric === 'requests' ? maxVal : formatCompactNumber(maxVal)}</span>
              <span>{metric === 'requests' ? midVal : formatCompactNumber(midVal)}</span>
              <span>0</span>
            </div>

            {/* Plot Area */}
            <div className="relative flex-1">
              {/* Gridlines */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between"
              >
                <div className="border-t border-dashed border-border/70" />
                <div className="border-t border-dashed border-border/70" />
                <div className="border-t border-border" />
              </div>

              <div className="relative grid h-44 grid-cols-7 items-end gap-2">
                {weeklyUsage.map((day, idx) => {
                  const rawVal = metric === 'requests' ? day.requests : day.estimatedTokens;
                  const heightPct =
                    rawVal > 0 ? Math.max(6, Math.round((rawVal / maxVal) * 100)) : 0;
                  const selected = activeDay?.dateKey === day.dateKey;
                  const isToday = idx === weeklyUsage.length - 1;

                  const totalReq = Math.max(1, day.requests);
                  const chatPct = (day.chatText / totalReq) * 100;
                  const livePct = (day.liveVoice / totalReq) * 100;
                  const ttsPct = (day.ttsPreview / totalReq) * 100;

                  return (
                    <button
                      key={day.dateKey}
                      type="button"
                      onMouseEnter={() => setFocusedDateKey(day.dateKey)}
                      onFocus={() => setFocusedDateKey(day.dateKey)}
                      onClick={() => setFocusedDateKey(day.dateKey)}
                      className="group flex h-full flex-col items-center justify-end focus:outline-none"
                    >
                      <div className="flex h-[calc(100%-1.5rem)] w-full items-end justify-center px-1">
                        <div
                          className={`relative flex w-full max-w-[34px] flex-col-reverse overflow-hidden rounded-t-md transition-all duration-200 ${
                            selected
                              ? 'ring-2 ring-primary/70 ring-offset-1 ring-offset-card'
                              : 'opacity-90 group-hover:opacity-100'
                          }`}
                          style={{ height: `${String(heightPct)}%` }}
                        >
                          {rawVal === 0 ? null : metric === 'requests' ? (
                            <>
                              {day.chatText > 0 ? (
                                <div
                                  className="w-full bg-sky-500"
                                  style={{ height: `${String(chatPct)}%` }}
                                />
                              ) : null}
                              {day.liveVoice > 0 ? (
                                <div
                                  className="w-full bg-emerald-500"
                                  style={{ height: `${String(livePct)}%` }}
                                />
                              ) : null}
                              {day.ttsPreview > 0 ? (
                                <div
                                  className="w-full bg-violet-500"
                                  style={{ height: `${String(ttsPct)}%` }}
                                />
                              ) : null}
                            </>
                          ) : (
                            <div className="h-full w-full bg-gradient-to-t from-sky-500 via-emerald-400 to-violet-400" />
                          )}
                          {rawVal === 0 ? (
                            <div className="h-[2px] w-full rounded-full bg-border" />
                          ) : null}
                        </div>
                      </div>

                      <div className="mt-1.5 flex h-5 flex-col items-center justify-center leading-none">
                        <span
                          className={`text-[10px] font-medium ${
                            selected
                              ? 'font-semibold text-primary'
                              : isToday
                                ? 'text-foreground'
                                : 'text-muted-foreground'
                          }`}
                        >
                          {isToday ? 'Hari Ini' : day.dayLabel}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Legenda */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-500" />
              Chat Teks
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
              Gemini Live Voice
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-violet-500" />
              Gemini TTS
            </span>
          </div>
          <span className="text-[10px]">Reset RPD harian pukul {resetWibLabel}</span>
        </div>
      </Card>

      {/* Kanan: Data Informatif Mingguan & Anggaran Token */}
      <Card className="flex flex-col justify-between gap-4 p-4 lg:col-span-5">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-xs font-semibold text-foreground">Ringkasan &amp; Wawasan Kuota</h2>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-border bg-muted/35 p-2.5">
              <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Total 7 Hari
              </span>
              <p className="mt-1 text-sm font-bold text-foreground">
                {String(weeklySummary.totalRequests)} req
              </p>
              <p className="text-[10px] text-muted-foreground">
                ~{formatCompactNumber(weeklySummary.totalEstimatedTokens)} token LLM
              </p>
            </div>

            <div className="rounded-xl border border-border bg-muted/35 p-2.5">
              <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Rata-rata / Hari
              </span>
              <p className="mt-1 text-sm font-bold text-foreground">
                {String(weeklySummary.avgRequestsPerDay)} req
              </p>
              <p className="text-[10px] text-muted-foreground">
                ~{formatCompactNumber(weeklySummary.avgTokensPerDay)} token/hari
              </p>
            </div>
          </div>

          {/* Hari Terpadat */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/35 px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <Flame className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Hari Terpadat (7H)
            </span>
            <span className="font-semibold text-foreground">
              {weeklySummary.peakDay && weeklySummary.peakDay.requests > 0
                ? `${weeklySummary.peakDay.label} (${String(weeklySummary.peakDay.requests)} req)`
                : 'Belum ada aktivitas'}
            </span>
          </div>

          {/* Budget Token Hari Ini */}
          <div className="space-y-1.5 rounded-xl border border-border bg-muted/35 p-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <Zap className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                Estimasi Budget Token Hari Ini
              </span>
              <span className="font-mono font-semibold text-primary">
                {formatCompactNumber(tokensToday.used)} / {formatCompactNumber(tokensToday.limit)}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-sky-500 transition-all"
                style={{ width: `${String(tokenBudgetPercentUsed)}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] text-muted-foreground">
              <span>
                Hari ini: Chat/Live {String(rpdBreakdown.chatAndVoice)} • TTS{' '}
                {String(rpdBreakdown.voiceTestPreview)}
              </span>
              <span>{String(tokenBudgetPercentUsed)}% terpakai</span>
            </div>
          </div>
        </div>

        {/* Distribusi Pemakaian Fitur 7 Hari */}
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-[11px] font-semibold text-foreground">Proporsi Fitur (7 Hari)</p>
          {[
            {
              label: 'Chat Teks & Kontrol',
              count: weeklySummary.sourceMix.chatText,
              icon: MessageSquare,
              barClass: 'bg-sky-500',
            },
            {
              label: 'Suara Gemini Live',
              count: weeklySummary.sourceMix.liveVoice,
              icon: Mic,
              barClass: 'bg-emerald-500',
            },
            {
              label: 'Gemini TTS Audio',
              count: weeklySummary.sourceMix.ttsPreview,
              icon: Volume2,
              barClass: 'bg-violet-500',
            },
          ].map((item) => {
            const Icon = item.icon;
            const pct = Math.round((item.count / mixTotal) * 100);
            return (
              <div key={item.label} className="space-y-1 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Icon className="h-3 w-3" aria-hidden="true" />
                    {item.label}
                  </span>
                  <span className="font-mono text-foreground">
                    {String(item.count)} ({String(pct)}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full ${item.barClass}`}
                    style={{ width: `${String(item.count > 0 ? Math.max(4, pct) : 0)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
