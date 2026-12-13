import { clampWledByte, hexToRgb, isValidWledEffect } from '@repo/contracts';
import { and, asc, controllers, devices, eq, getDb, wledDevices } from '@repo/db';
import { UnauthorizedError } from '../common/errors.js';
import { realtimeBus } from '../realtime/event-bus.js';

export interface PinUpdateInput {
  readonly pin: number;
  readonly on: boolean;
}

export function parsePinUpdates(rawBody: string): PinUpdateInput[] {
  const trimmed = rawBody.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed) as { updates?: unknown };
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.updates)) {
      return [];
    }
    const deduped = new Map<number, boolean>();
    for (const item of parsed.updates.slice(0, 16)) {
      if (!item || typeof item !== 'object') continue;
      const candidate = item as { pin?: unknown; on?: unknown };
      if (
        typeof candidate.pin === 'number' &&
        Number.isInteger(candidate.pin) &&
        candidate.pin >= 0 &&
        candidate.pin <= 16 &&
        typeof candidate.on === 'boolean'
      ) {
        deduped.set(candidate.pin, candidate.on);
      }
    }
    return Array.from(deduped.entries()).map(([pin, on]) => ({ pin, on }));
  } catch {
    return [];
  }
}

export function parseOfflinePowerUpdate(rawBody: string): boolean | null {
  const trimmed = rawBody.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed) as { on?: unknown };
    if (parsed && typeof parsed === 'object' && typeof parsed.on === 'boolean') {
      return parsed.on;
    }
    return null;
  } catch {
    return null;
  }
}

export async function syncRelayController(token: string, updates: readonly PinUpdateInput[]) {
  if (!token || token.length < 16 || token.length > 128) {
    throw new UnauthorizedError('Invalid device token');
  }
  const db = getDb();
  const rows = await db
    .select({
      id: controllers.id,
      userId: controllers.userId,
      lastSeen: controllers.lastSeen,
    })
    .from(controllers)
    .where(eq(controllers.apiToken, token))
    .limit(1);

  const controller = rows[0];
  if (!controller) {
    throw new UnauthorizedError('Invalid device token');
  }

  if (updates.length > 0) {
    await Promise.all(
      updates.map((item) =>
        db
          .update(devices)
          .set({ isOn: item.on, updatedAt: new Date() })
          .where(
            and(
              eq(devices.userId, controller.userId),
              eq(devices.controllerId, controller.id),
              eq(devices.gpioPin, item.pin),
            ),
          ),
      ),
    );
    realtimeBus.emitChange(controller.userId, 'devices');
  }

  const nowMs = Date.now();
  const lastSeenMs = controller.lastSeen ? controller.lastSeen.getTime() : 0;
  const shouldRefreshLastSeen = !Number.isFinite(lastSeenMs) || nowMs - lastSeenMs >= 10_000;

  const [, deviceList] = await Promise.all([
    shouldRefreshLastSeen
      ? db
          .update(controllers)
          .set({ lastSeen: new Date(nowMs) })
          .where(eq(controllers.id, controller.id))
      : Promise.resolve(),
    db
      .select({
        gpioPin: devices.gpioPin,
        isOn: devices.isOn,
        activeLow: devices.activeLow,
      })
      .from(devices)
      .where(and(eq(devices.userId, controller.userId), eq(devices.controllerId, controller.id)))
      .orderBy(asc(devices.gpioPin)),
  ]);

  if (shouldRefreshLastSeen) {
    realtimeBus.emitChange(controller.userId, 'controllers');
  }

  return {
    ok: true as const,
    pins: deviceList.map((d) => ({
      pin: d.gpioPin,
      on: d.isOn,
      al: d.activeLow,
    })),
  };
}

export async function syncWledController(token: string, offlineOn: boolean | null) {
  if (!token || token.length < 16 || token.length > 128) {
    throw new UnauthorizedError('Invalid WLED device token');
  }
  const db = getDb();
  const rows = await db.select().from(wledDevices).where(eq(wledDevices.apiToken, token)).limit(1);

  const wled = rows[0];
  if (!wled) {
    throw new UnauthorizedError('Invalid WLED device token');
  }

  const nextOn = offlineOn !== null ? offlineOn : Boolean(wled.isOn);
  const nowMs = Date.now();
  const lastSeenMs = wled.lastSeen ? wled.lastSeen.getTime() : 0;
  const shouldRefreshLastSeen = !Number.isFinite(lastSeenMs) || nowMs - lastSeenMs >= 10_000;
  const powerChanged = offlineOn !== null && offlineOn !== wled.isOn;

  if (powerChanged || shouldRefreshLastSeen) {
    const patch: { lastSeen: Date; isOn?: boolean } = { lastSeen: new Date(nowMs) };
    if (powerChanged && offlineOn !== null) {
      patch.isOn = offlineOn;
    }
    await db.update(wledDevices).set(patch).where(eq(wledDevices.id, wled.id));
    realtimeBus.emitChange(wled.userId, 'wled_devices');
  }

  const { r, g, b } = hexToRgb(wled.colorHex);
  const fx = isValidWledEffect(wled.effect) ? wled.effect : 'solid';

  return {
    ok: true as const,
    on: nextOn,
    bri: clampWledByte(wled.brightness, 1, 255, 180),
    r,
    g,
    b,
    fx,
    spd: clampWledByte(wled.speed, 0, 255, 128),
    sm: clampWledByte(wled.smoothness, 0, 255, 160),
    n: clampWledByte(wled.ledCount, 1, 300, 60),
    pin: Math.round(wled.gpioPin),
  };
}
