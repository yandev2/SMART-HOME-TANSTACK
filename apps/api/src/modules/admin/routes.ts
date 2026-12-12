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
  getBillingConfig,
  listInvoicesForAdmin,
  listTenantsForAdmin,
  reviewInvoiceByAdmin,
  updateBillingConfig,
  updateTenantByAdmin,
} from '@repo/core';
import { requireAuth, requireSuperadmin, type AppEnv } from '../../middleware/auth.js';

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
  const body = await c.req.json().catch(() => null);
  const input = adminUpdateTenantSchema.parse(body);
  const item = await updateTenantByAdmin(c.req.param('id'), input);
  return c.json({ item });
});

adminRoutes.delete('/tenants/:id', async (c) => {
  await deleteTenantByAdmin(c.req.param('id'));
  return c.json({ ok: true });
});

adminRoutes.put('/billing-config', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = updateBillingConfigSchema.parse(body);
  const billingConfig = await updateBillingConfig(input);
  return c.json({ billingConfig });
});

adminRoutes.post('/invoices/:id/review', async (c) => {
  const body = await c.req.json().catch(() => null);
  const input = adminReviewInvoiceSchema.parse(body);
  const item = await reviewInvoiceByAdmin(c.get('user').id, c.req.param('id'), input);
  return c.json({ item });
});
