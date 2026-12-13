import { Hono } from 'hono';
import { billingRenewSchema } from '@repo/contracts';
import { getBillingInvoiceProof, getTenantBillingSummary, submitRenewalInvoice } from '@repo/core';
import { requireAuth, requireTenantOnly, type AppEnv } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rate-limit.js';
import { extractTrustedClientIp, requireUuidParam } from '../../middleware/security.js';

export const billingRoutes = new Hono<AppEnv>();
billingRoutes.use('*', requireAuth, requireTenantOnly);

billingRoutes.get('/summary', async (c) => {
  const summary = await getTenantBillingSummary(c.get('user').id);
  return c.json(summary);
});

billingRoutes.post(
  '/renew',
  rateLimit({
    max: 10,
    windowMs: 300_000,
    prefix: 'rl-billing-renew',
    keyGenerator: (c) =>
      (c.get('user') as { id: string } | undefined)?.id ?? extractTrustedClientIp(c),
  }),
  async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = billingRenewSchema.parse(body);
    const invoice = await submitRenewalInvoice(c.get('user').id, input);
    return c.json({ invoice }, 201);
  },
);

billingRoutes.get('/invoices/:id/proof', async (c) => {
  const invoiceId = requireUuidParam(c, 'id');
  const { buffer, mimeType } = await getBillingInvoiceProof(c.get('user').id, invoiceId);
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(buffer.length),
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=300',
    },
  });
});
