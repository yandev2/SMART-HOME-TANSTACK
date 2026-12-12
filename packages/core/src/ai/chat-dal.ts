import type { ActionLogDto, ChatMessageDto } from '@repo/contracts';
import { chatMessages, desc, eq, getDb } from '@repo/db';

function toDto(row: typeof chatMessages.$inferSelect): ChatMessageDto {
  return {
    id: row.id,
    userId: row.userId,
    role: row.role === 'assistant' ? 'assistant' : 'user',
    content: row.content,
    actions: Array.isArray(row.actions) ? (row.actions as ActionLogDto[]) : [],
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listChatMessages(userId: string, limit = 100): Promise<ChatMessageDto[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.userId, userId))
    .orderBy(desc(chatMessages.createdAt))
    .limit(limit);
  return rows.reverse().map(toDto);
}

export async function insertChatMessage(input: {
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  actions: readonly ActionLogDto[];
}): Promise<ChatMessageDto> {
  const db = getDb();
  const [created] = await db
    .insert(chatMessages)
    .values({
      userId: input.userId,
      role: input.role,
      content: input.content,
      actions: [...input.actions],
    })
    .returning();
  if (!created) throw new Error('Gagal menyimpan pesan chat.');
  return toDto(created);
}

export async function deleteAllChatMessages(userId: string): Promise<void> {
  const db = getDb();
  await db.delete(chatMessages).where(eq(chatMessages.userId, userId));
}
