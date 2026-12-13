import { eq, getDb, userSettings, type DbTransaction } from '@repo/db';

export async function findUserSettings(userId: string, tx?: DbTransaction) {
  const db = tx ?? getDb();
  const rows = await db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  return rows[0] ?? null;
}

export async function upsertUserSettings(
  userId: string,
  patch: Partial<{
    encryptedGeminiApiKey: string | null;
    keyHint: string | null;
    assistantName: string;
    assistantGender: string;
    assistantStyles: string[];
    assistantDescription: string;
    avatarMode: string;
    customAvatarData: unknown | null;
    voiceSettings: unknown | null;
    uiThemeStyle: string;
  }>,
  tx?: DbTransaction,
) {
  const db = tx ?? getDb();
  const [saved] = await db
    .insert(userSettings)
    .values({ userId, ...patch, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { ...patch, updatedAt: new Date() },
    })
    .returning();
  if (!saved) throw new Error('Gagal menyimpan pengaturan.');
  return saved;
}
