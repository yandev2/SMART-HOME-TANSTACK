import { Hono } from 'hono';
import { billingRenewSchema } from '@repo/contracts';
import { getTenantBillingSummary, submitRenewalInvoice } from '@repo/core';
import { requireAuth, requireTenantOnly, type AppEnv } from '../../middleware/auth.js';

export const billingRoutes = new Hono<AppEnv>();
billingRoutes.use('*', requireAuth, requireTenantOnly);

billingRoutes.get('/summary', async (c) => {
  const summary = await getTenantBillingSummary(c.get('user').id);
  return c.json(summary);
});

billingRoutes.post('/renew', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = billingRenewSchema.parse(body);
  const invoice = await submitRenewalInvoice(c.get('user').id, input);
  return c.json({ invoice }, 201);
});
