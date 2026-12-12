import { and, chatMessages, eq, geminiQuotaEvents, getDb, gte, sql } from '@repo/db';

export async function insertQuotaEvent(input: {
  userId: string;
  tokenId: string;
  source: 'chat-text' | 'live-voice' | 'tts-preview' | 'archived-delete';
  requestCount: number;
  estimatedTokens: number;
  countedInDb: boolean;
}) {
  const db = getDb();
  await db.insert(geminiQuotaEvents).values(input);
}

export async function listQuotaEventsSince(userId: string, since: Date) {
  const db = getDb();
  return db
    .select()
    .from(geminiQuotaEvents)
    .where(and(eq(geminiQuotaEvents.userId, userId), gte(geminiQuotaEvents.createdAt, since)));
}

export async function countTodayAssistantMessages(userId: string, since: Date) {
  const db = getDb();
  return db
    .select({
      id: chatMessages.id,
      content: chatMessages.content,
      createdAt: chatMessages.createdAt,
    })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.userId, userId),
        eq(chatMessages.role, 'assistant'),
        gte(chatMessages.createdAt, since),
      ),
    );
}

export async function countTodayAssistantCount(userId: string, since: Date): Promise<number> {
  const db = getDb();
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.userId, userId),
        eq(chatMessages.role, 'assistant'),
        gte(chatMessages.createdAt, since),
      ),
    );
  return rows[0]?.count ?? 0;
}
