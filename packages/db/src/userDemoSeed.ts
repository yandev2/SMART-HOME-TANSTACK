import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { logger } from '@repo/logger';
import { createDbClient } from './client.js';
import { controllers, devices, rooms, userSettings, users, wledDevices } from './schema/tables.js';
import { hashScryptPassword } from './seed-helpers.js';

const DEMO_EMAIL = 'demo@smarthome.test';

async function seedDemoTenant() {
  const { db, sqlClient } = createDbClient(2);
  try {
    const existingUsers = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.email, DEMO_EMAIL))
      .limit(1);

    let demoUserId: string;

    if (existingUsers[0]) {
      demoUserId = existingUsers[0].id;
      logger.info(
        { email: DEMO_EMAIL, userId: demoUserId },
        'Demo tenant user already exists; preserving user profile and checking demo assets',
      );
    } else {
      const expiresAt = new Date();
      expiresAt.setFullYear(expiresAt.getFullYear() + 1);

      const [created] = await db
        .insert(users)
        .values({
          email: DEMO_EMAIL,
          passwordHash: hashScryptPassword('SmartHome123!'),
          fullName: 'Budi Santoso (Demo)',
          role: 'tenant',
          isActive: true,
          subscriptionExpiresAt: expiresAt,
          monthlyPriceIdr: 100_000,
        })
        .returning({ id: users.id });

      if (!created) {
        throw new Error('Gagal membuat akun user demo');
      }
      demoUserId = created.id;

      await db
        .insert(userSettings)
        .values({
          userId: demoUserId,
          assistantName: 'Surya',
          assistantGender: 'laki-laki',
          assistantStyles: ['santai', 'ceria', 'suka bercanda'],
          assistantDescription: 'Asisten rumah pintar untuk akun pelanggan demo.',
          uiThemeStyle: 'solid',
        })
        .onConflictDoNothing();

      logger.info(
        { email: DEMO_EMAIL, userId: demoUserId, subscriptionExpiresAt: expiresAt.toISOString() },
        'Created demo tenant user with 1-year active subscription',
      );
    }

    // 1. Ensure 4 demo rooms exist for this demo tenant only
    const existingRooms = await db
      .select({ id: rooms.id, name: rooms.name })
      .from(rooms)
      .where(eq(rooms.userId, demoUserId));

    const roomMap = new Map(existingRooms.map((r) => [r.name, r.id]));
    const targetRoomNames = ['Ruang Tamu', 'Kamar Utama', 'Ruang Kerja', 'Teras & Taman'] as const;

    for (const roomName of targetRoomNames) {
      if (!roomMap.has(roomName)) {
        const [insertedRoom] = await db
          .insert(rooms)
          .values({ userId: demoUserId, name: roomName })
          .returning({ id: rooms.id, name: rooms.name });
        if (insertedRoom) {
          roomMap.set(insertedRoom.name, insertedRoom.id);
        }
      }
    }

    // 2. Ensure 3 NodeMCU Relay controllers exist (as standalone demo units)
    const existingControllers = await db
      .select({ id: controllers.id, name: controllers.name })
      .from(controllers)
      .where(eq(controllers.userId, demoUserId));

    if (existingControllers.length === 0) {
      await db.insert(controllers).values([
        {
          userId: demoUserId,
          name: 'NodeMCU Ruang Tamu',
          apiToken: randomBytes(24).toString('hex'),
        },
        {
          userId: demoUserId,
          name: 'NodeMCU Kamar & Kerja',
          apiToken: randomBytes(24).toString('hex'),
        },
        {
          userId: demoUserId,
          name: 'NodeMCU Teras & Taman',
          apiToken: randomBytes(24).toString('hex'),
        },
      ]);
    }

    // 3. Ensure 10 simulation-mode devices exist (controllerId: null)
    const existingDevices = await db
      .select({ id: devices.id })
      .from(devices)
      .where(eq(devices.userId, demoUserId));

    if (existingDevices.length === 0) {
      const ruangTamuId = roomMap.get('Ruang Tamu') ?? null;
      const kamarUtamaId = roomMap.get('Kamar Utama') ?? null;
      const ruangKerjaId = roomMap.get('Ruang Kerja') ?? null;
      const terasTamanId = roomMap.get('Teras & Taman') ?? null;

      await db.insert(devices).values([
        {
          userId: demoUserId,
          roomId: ruangTamuId,
          controllerId: null, // Mode Simulasi
          name: 'Lampu Utama Tamu',
          aliases: 'lampu ruang tamu, lampu depan',
          gpioPin: 5,
          activeLow: true,
          isOn: true,
        },
        {
          userId: demoUserId,
          roomId: ruangTamuId,
          controllerId: null, // Mode Simulasi
          name: 'Kipas Angin Tamu',
          aliases: 'kipas ruang tamu, kipas tamu',
          gpioPin: 4,
          activeLow: true,
          isOn: false,
        },
        {
          userId: demoUserId,
          roomId: ruangTamuId,
          controllerId: null, // Mode Simulasi
          name: 'Stopkontak TV',
          aliases: 'tv ruang tamu, colokan tv',
          gpioPin: 14,
          activeLow: true,
          isOn: true,
        },
        {
          userId: demoUserId,
          roomId: kamarUtamaId,
          controllerId: null, // Mode Simulasi
          name: 'Lampu Tidur Hangat',
          aliases: 'lampu kamar, lampu tidur',
          gpioPin: 5,
          activeLow: true,
          isOn: false,
        },
        {
          userId: demoUserId,
          roomId: kamarUtamaId,
          controllerId: null, // Mode Simulasi
          name: 'AC Kamar Utama',
          aliases: 'ac kamar, pendingin kamar',
          gpioPin: 12,
          activeLow: true,
          isOn: false,
        },
        {
          userId: demoUserId,
          roomId: kamarUtamaId,
          controllerId: null, // Mode Simulasi
          name: 'Diffuser Aromaterapi',
          aliases: 'diffuser, pengharum kamar',
          gpioPin: 13,
          activeLow: true,
          isOn: false,
        },
        {
          userId: demoUserId,
          roomId: ruangKerjaId,
          controllerId: null, // Mode Simulasi
          name: 'Lampu Meja Kerja',
          aliases: 'lampu kerja, desk lamp',
          gpioPin: 5,
          activeLow: true,
          isOn: true,
        },
        {
          userId: demoUserId,
          roomId: ruangKerjaId,
          controllerId: null, // Mode Simulasi
          name: 'Monitor & Dock PC',
          aliases: 'monitor kerja, komputer',
          gpioPin: 4,
          activeLow: true,
          isOn: true,
        },
        {
          userId: demoUserId,
          roomId: terasTamanId,
          controllerId: null, // Mode Simulasi
          name: 'Lampu Teras Depan',
          aliases: 'lampu teras, lampu luar',
          gpioPin: 5,
          activeLow: true,
          isOn: false,
        },
        {
          userId: demoUserId,
          roomId: terasTamanId,
          controllerId: null, // Mode Simulasi
          name: 'Pompa Siram Taman',
          aliases: 'pompa taman, penyiram tanaman',
          gpioPin: 14,
          activeLow: true,
          isOn: false,
        },
      ]);
    }

    // 4. Ensure 5 WLED devices exist across the demo rooms
    const existingWleds = await db
      .select({ id: wledDevices.id })
      .from(wledDevices)
      .where(eq(wledDevices.userId, demoUserId));

    if (existingWleds.length === 0) {
      const ruangTamuId = roomMap.get('Ruang Tamu') ?? null;
      const kamarUtamaId = roomMap.get('Kamar Utama') ?? null;
      const ruangKerjaId = roomMap.get('Ruang Kerja') ?? null;
      const terasTamanId = roomMap.get('Teras & Taman') ?? null;

      await db.insert(wledDevices).values([
        {
          userId: demoUserId,
          roomId: ruangTamuId,
          name: 'LED Ambient TV',
          aliases: 'lampu tv, ambient tv',
          apiToken: randomBytes(24).toString('hex'),
          gpioPin: 2,
          ledCount: 60,
          isOn: true,
          brightness: 190,
          colorHex: '#38BDF8',
          effect: 'rainbow',
          speed: 120,
          smoothness: 180,
        },
        {
          userId: demoUserId,
          roomId: ruangTamuId,
          name: 'LED Plafon Ruang Tamu',
          aliases: 'lampu plafon tamu, led ceiling',
          apiToken: randomBytes(24).toString('hex'),
          gpioPin: 2,
          ledCount: 120,
          isOn: false,
          brightness: 160,
          colorHex: '#A855F7',
          effect: 'breath',
          speed: 100,
          smoothness: 190,
        },
        {
          userId: demoUserId,
          roomId: kamarUtamaId,
          name: 'LED Headboard Kasur',
          aliases: 'lampu belakang kasur, led kamar',
          apiToken: randomBytes(24).toString('hex'),
          gpioPin: 2,
          ledCount: 45,
          isOn: false,
          brightness: 140,
          colorHex: '#F59E0B',
          effect: 'solid',
          speed: 110,
          smoothness: 160,
        },
        {
          userId: demoUserId,
          roomId: ruangKerjaId,
          name: 'LED Desk Setup',
          aliases: 'lampu meja rgb, led gaming',
          apiToken: randomBytes(24).toString('hex'),
          gpioPin: 2,
          ledCount: 60,
          isOn: true,
          brightness: 210,
          colorHex: '#22C55E',
          effect: 'chase',
          speed: 145,
          smoothness: 170,
        },
        {
          userId: demoUserId,
          roomId: terasTamanId,
          name: 'LED Kanopi Teras',
          aliases: 'led kanopi, lampu hias teras',
          apiToken: randomBytes(24).toString('hex'),
          gpioPin: 2,
          ledCount: 90,
          isOn: false,
          brightness: 175,
          colorHex: '#EF4444',
          effect: 'fire',
          speed: 135,
          smoothness: 160,
        },
      ]);
    }

    logger.info(
      {
        email: DEMO_EMAIL,
        rooms: targetRoomNames.length,
        controllers: 3,
        simulationDevices: 10,
        wledDevices: 5,
      },
      'Demo tenant seed completed safely',
    );
  } finally {
    await sqlClient.end({ timeout: 5 });
  }
}

seedDemoTenant().catch((err) => {
  logger.error({ err }, 'Demo tenant seed failed');
  process.exit(1);
});
