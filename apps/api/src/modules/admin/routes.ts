import { Hono } from 'hono';
import {
  adminCreateTenantSchema,
  adminReviewInvoiceSchema,
  adminUpdateTenantSchema,
  updateBillingConfigSchema,
} from '@repo/contracts';
import {
  createTenantByAdmin,
  deleteTenantByAdmin,
  getAdminInvoiceProof,
  getBillingConfig,
  listInvoicesForAdmin,
  listTenantsForAdmin,
  reviewInvoiceByAdmin,
  updateBillingConfig,
  updateTenantByAdmin,
} from '@repo/core';
import { requireAuth, requireSuperadmin, type AppEnv } from '../../middleware/auth.js';
import { requireUuidParam } from '../../middleware/security.js';

export const adminRoutes = new Hono<AppEnv>();
adminRoutes.use('*', requireAuth, requireSuperadmin);

adminRoutes.get('/tenants', async (c) => {
  const [items, invoices, billingConfig] = await Promise.all([
    listTenantsForAdmin(),
    listInvoicesForAdmin(),
    getBillingConfig(),
  ]);
  return c.json({ items, invoices, billingConfig });
});

adminRoutes.post('/tenants', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = adminCreateTenantSchema.parse(body);
  const item = await createTenantByAdmin(input);
  return c.json({ item }, 201);
});

adminRoutes.patch('/tenants/:id', async (c) => {
  const tenantId = requireUuidParam(c, 'id');
  const body = await c.req.json().catch(() => null);
  const input = adminUpdateTenantSchema.parse(body);
  const item = await updateTenantByAdmin(tenantId, input);
  return c.json({ item });
});

adminRoutes.delete('/tenants/:id', async (c) => {
  const tenantId = requireUuidParam(c, 'id');
  await deleteTenantByAdmin(tenantId);
  return c.json({ ok: true });
});

adminRoutes.put('/billing-config', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = updateBillingConfigSchema.parse(body);
  const billingConfig = await updateBillingConfig(input);
  return c.json({ billingConfig });
});

adminRoutes.post('/invoices/:id/review', async (c) => {
  const invoiceId = requireUuidParam(c, 'id');
  const body = await c.req.json().catch(() => null);
  const input = adminReviewInvoiceSchema.parse(body);
  const item = await reviewInvoiceByAdmin(c.get('user').id, invoiceId, input);
  return c.json({ item });
});

adminRoutes.get('/invoices/:id/proof', async (c) => {
  const invoiceId = requireUuidParam(c, 'id');
  const { buffer, mimeType } = await getAdminInvoiceProof(invoiceId);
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
