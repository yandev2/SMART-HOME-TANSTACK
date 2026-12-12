import { describe, expect, it } from 'vitest';
import { users, rooms, devices, wledDevices, geminiQuotaEvents } from './schema/tables.js';

describe('@repo/db schema', () => {
  it('defines multi-tenant userId columns on tenant tables', () => {
    expect(users.id).toBeDefined();
    expect(rooms.userId).toBeDefined();
    expect(devices.userId).toBeDefined();
    expect(wledDevices.userId).toBeDefined();
    expect(geminiQuotaEvents.userId).toBeDefined();
  });
});
