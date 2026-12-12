import { randomBytes, scryptSync } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { logger } from '@repo/logger';
import { createDbClient } from './client.js';
import { controllers, devices, rooms, userSettings, users, wledDevices } from './schema/tables.js';

function hashDemoPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

async function seed() {
  const { db, sqlClient } = createDbClient(2);
  try {
    const demoEmail = 'owner@smarthome.test';
    const existing = await db.select().from(users).where(eq(users.email, demoEmail)).limit(1);

    let userId: string;
    if (existing[0]) {
      userId = existing[0].id;
      await db
        .update(users)
        .set({
          role: 'superadmin',
          isActive: true,
          subscriptionExpiresAt: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));
      logger.info({ email: demoEmail }, 'Superadmin seed user ensured');
    } else {
      const [insertedUser] = await db
        .insert(users)
        .values({
          email: demoEmail,
          passwordHash: hashDemoPassword('SmartHome123!'),
          fullName: 'Owner Smart Home',
          role: 'superadmin',
          isActive: true,
          subscriptionExpiresAt: null,
          monthlyPriceIdr: 0,
        })
        .returning({ id: users.id });
      if (!insertedUser) throw new Error('Failed to seed demo user');
      userId = insertedUser.id;

      await db.insert(userSettings).values({
        userId,
        assistantName: 'Surya',
        assistantGender: 'laki-laki',
        assistantStyles: ['santai', 'ceria', 'suka bercanda'],
        assistantDescription: 'Asisten rumah pintar pribadi.',
      });

      const [room] = await db
        .insert(rooms)
        .values({ userId, name: 'Ruang Tamu' })
        .returning({ id: rooms.id });

      const [ctrl] = await db
        .insert(controllers)
        .values({
          userId,
          name: 'NodeMCU Ruang Tamu',
          apiToken: randomBytes(24).toString('hex'),
        })
        .returning({ id: controllers.id });

      if (room && ctrl) {
        await db.insert(devices).values([
          {
            userId,
            roomId: room.id,
            controllerId: ctrl.id,
            name: 'Lampu Utama',
            aliases: 'lampu ruang tamu, lampu depan',
            gpioPin: 5,
            activeLow: true,
            isOn: false,
          },
          {
            userId,
            roomId: room.id,
            controllerId: ctrl.id,
            name: 'Kipas Angin',
            aliases: 'kipas, fan',
            gpioPin: 4,
            activeLow: true,
            isOn: false,
          },
        ]);

        await db.insert(wledDevices).values({
          userId,
          roomId: room.id,
          name: 'LED Strip TV',
          aliases: 'lampu rgb, ambient tv',
          apiToken: randomBytes(24).toString('hex'),
          gpioPin: 2,
          ledCount: 60,
          isOn: false,
          brightness: 180,
          colorHex: '#38BDF8',
          effect: 'solid',
          speed: 128,
          smoothness: 160,
        });
      }

      logger.info({ email: demoEmail, userId }, 'Seeded demo user and sample smart home devices');
    }
  } finally {
    await sqlClient.end({ timeout: 5 });
  }
}

seed().catch((err) => {
  logger.error({ err }, 'Seed failed');
  process.exit(1);
});
