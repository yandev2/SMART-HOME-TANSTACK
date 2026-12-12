import { describe, expect, it } from 'vitest';
import { computeSubscriptionMeta } from '../auth/service.js';

describe('Subscription status & role computation', () => {
  it('treats superadmin as unlimited regardless of expiry', () => {
    const res = computeSubscriptionMeta({
      role: 'superadmin',
      isActive: true,
      subscriptionExpiresAt: null,
    });
    expect(res.role).toBe('superadmin');
    expect(res.subscriptionStatus).toBe('unlimited');
    expect(res.daysRemaining).toBeNull();
  });

  it('marks expired tenant when subscriptionExpiresAt is in the past', () => {
    const past = new Date(Date.now() - 86_400_000);
    const res = computeSubscriptionMeta({
      role: 'tenant',
      isActive: true,
      subscriptionExpiresAt: past,
    });
    expect(res.role).toBe('tenant');
    expect(res.subscriptionStatus).toBe('expired');
    expect(res.daysRemaining).toBe(0);
  });

  it('marks expiring_soon within 5 days and active beyond 5 days', () => {
    const threeDays = new Date(Date.now() + 3 * 86_400_000);
    const twentyDays = new Date(Date.now() + 20 * 86_400_000);
    expect(
      computeSubscriptionMeta({
        role: 'tenant',
        isActive: true,
        subscriptionExpiresAt: threeDays,
      }).subscriptionStatus,
    ).toBe('expiring_soon');
    expect(
      computeSubscriptionMeta({
        role: 'tenant',
        isActive: true,
        subscriptionExpiresAt: twentyDays,
      }).subscriptionStatus,
    ).toBe('active');
  });
});
