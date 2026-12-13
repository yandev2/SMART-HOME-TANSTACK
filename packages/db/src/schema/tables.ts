import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('tenant'), // 'superadmin' | 'tenant'
  isActive: boolean('is_active').notNull().default(true),
  subscriptionExpiresAt: timestamp('subscription_expires_at', { withTimezone: true }),
  monthlyPriceIdr: integer('monthly_price_idr').notNull().default(100000),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    userAgent: text('user_agent'),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_sessions_user_id').on(t.userId)],
);

export const rooms = pgTable(
  'rooms',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_rooms_user_id').on(t.userId)],
);

export const controllers = pgTable(
  'controllers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    apiToken: text('api_token').notNull().unique(),
    lastSeen: timestamp('last_seen', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_controllers_user_id').on(t.userId),
    index('idx_controllers_api_token').on(t.apiToken),
  ],
);

export const devices = pgTable(
  'devices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id').references(() => rooms.id, { onDelete: 'set null' }),
    controllerId: uuid('controller_id').references(() => controllers.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    aliases: text('aliases').notNull().default(''),
    gpioPin: integer('gpio_pin').notNull().default(5),
    activeLow: boolean('active_low').notNull().default(true),
    isOn: boolean('is_on').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_devices_user_id').on(t.userId),
    index('idx_devices_controller_id').on(t.controllerId),
  ],
);

export const presets = pgTable(
  'presets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id').references(() => rooms.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    keywords: text('keywords').notNull().default(''),
    deviceIds: uuid('device_ids')
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    turnOffOthers: boolean('turn_off_others').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_presets_user_id').on(t.userId)],
);

export const wledDevices = pgTable(
  'wled_devices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id').references(() => rooms.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    aliases: text('aliases').notNull().default(''),
    apiToken: text('api_token').notNull().unique(),
    gpioPin: integer('gpio_pin').notNull().default(2),
    ledCount: integer('led_count').notNull().default(60),
    isOn: boolean('is_on').notNull().default(false),
    brightness: integer('brightness').notNull().default(180),
    colorHex: text('color_hex').notNull().default('#38BDF8'),
    effect: text('effect').notNull().default('solid'),
    speed: integer('speed').notNull().default(128),
    smoothness: integer('smoothness').notNull().default(160),
    activePresetId: uuid('active_preset_id'),
    lastSeen: timestamp('last_seen', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_wled_devices_user_id').on(t.userId),
    index('idx_wled_devices_api_token').on(t.apiToken),
  ],
);

export const wledPresets = pgTable(
  'wled_presets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    wledDeviceId: uuid('wled_device_id').references(() => wledDevices.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    keywords: text('keywords').notNull().default(''),
    isOn: boolean('is_on').notNull().default(true),
    colorHex: text('color_hex').notNull().default('#A855F7'),
    brightness: integer('brightness').notNull().default(180),
    effect: text('effect').notNull().default('solid'),
    speed: integer('speed').notNull().default(128),
    smoothness: integer('smoothness').notNull().default(160),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_wled_presets_user_id').on(t.userId)],
);

export const chatSessions = pgTable('chat_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  lastInteractionId: text('last_interaction_id'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    content: text('content').notNull(),
    actions: jsonb('actions')
      .$type<unknown[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_chat_messages_user_created').on(t.userId, t.createdAt)],
);

export const userSettings = pgTable('user_settings', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  encryptedGeminiApiKey: text('encrypted_gemini_api_key'),
  keyHint: text('key_hint'),
  assistantName: text('assistant_name').notNull().default('Surya'),
  assistantGender: text('assistant_gender').notNull().default('laki-laki'),
  assistantStyles: text('assistant_styles')
    .array()
    .notNull()
    .default(sql`ARRAY['santai', 'ceria', 'suka bercanda']::text[]`),
  assistantDescription: text('assistant_description').notNull().default(''),
  avatarMode: text('avatar_mode').notNull().default('default'),
  customAvatarData: jsonb('custom_avatar_data').$type<unknown | null>(),
  voiceSettings: jsonb('voice_settings').$type<unknown | null>(),
  uiThemeStyle: text('ui_theme_style').notNull().default('solid'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const geminiQuotaEvents = pgTable(
  'gemini_quota_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenId: text('token_id').notNull(),
    source: text('source').notNull(),
    requestCount: integer('request_count').notNull().default(1),
    estimatedTokens: integer('estimated_tokens').notNull().default(0),
    countedInDb: boolean('counted_in_db').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_quota_events_user_created').on(t.userId, t.createdAt)],
);

export const deviceSchedules = pgTable(
  'device_schedules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    targetType: text('target_type').notNull(), // 'device' | 'wled' | 'room'
    deviceId: uuid('device_id').references(() => devices.id, { onDelete: 'cascade' }),
    wledDeviceId: uuid('wled_device_id').references(() => wledDevices.id, { onDelete: 'cascade' }),
    roomId: uuid('room_id').references(() => rooms.id, { onDelete: 'cascade' }),
    scheduleKind: text('schedule_kind').notNull().default('on_off_window'), // 'on_off_window' | 'single'
    singleAction: text('single_action').notNull().default('on'), // 'on' | 'off'
    turnOnTime: text('turn_on_time').notNull(), // 'HH:mm'
    turnOffTime: text('turn_off_time'), // 'HH:mm' | null
    daysOfWeek: integer('days_of_week')
      .array()
      .notNull()
      .default(sql`ARRAY[0,1,2,3,4,5,6]::integer[]`),
    runOnce: boolean('run_once').notNull().default(false),
    timezone: text('timezone').notNull().default('Asia/Jakarta'),
    wledPayload: jsonb('wled_payload').$type<unknown | null>(),
    isEnabled: boolean('is_enabled').notNull().default(true),
    lastTriggeredOnKey: text('last_triggered_on_key'),
    lastTriggeredOffKey: text('last_triggered_off_key'),
    lastExecutedAt: timestamp('last_executed_at', { withTimezone: true }),
    lastStatus: text('last_status'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_device_schedules_user_id').on(t.userId),
    index('idx_device_schedules_enabled').on(t.isEnabled),
  ],
);

export const scheduleExecutionLogs = pgTable(
  'schedule_execution_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    scheduleId: uuid('schedule_id')
      .notNull()
      .references(() => deviceSchedules.id, { onDelete: 'cascade' }),
    scheduleName: text('schedule_name').notNull(),
    action: text('action').notNull(), // 'on' | 'off'
    status: text('status').notNull(), // 'success' | 'error'
    source: text('source').notNull().default('worker'), // 'worker-bullmq' | 'worker-local' | 'manual_test'
    message: text('message').notNull().default(''),
    executedAt: timestamp('executed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_schedule_logs_user_executed').on(t.userId, t.executedAt),
    index('idx_schedule_logs_schedule_id').on(t.scheduleId),
  ],
);

export const billingConfigs = pgTable('billing_configs', {
  id: text('id').primaryKey().default('default'),
  bankName: text('bank_name').notNull().default('BCA'),
  accountNumber: text('account_number').notNull().default('1234567890'),
  accountHolder: text('account_holder').notNull().default('Smart Home Vendor'),
  paymentInstructions: text('payment_instructions')
    .notNull()
    .default('Transfer sesuai nominal tagihan lalu unggah/isi catatan bukti transfer.'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const subscriptionInvoices = pgTable(
  'subscription_invoices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    months: integer('months').notNull().default(1),
    unitPriceIdr: integer('unit_price_idr').notNull(),
    totalAmountIdr: integer('total_amount_idr').notNull(),
    paymentNote: text('payment_note').notNull().default(''),
    proofImageData: text('proof_image_data'),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
    reviewedByUserId: uuid('reviewed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedNote: text('reviewed_note'),
    periodStartAt: timestamp('period_start_at', { withTimezone: true }),
    periodEndAt: timestamp('period_end_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('idx_subscription_invoices_user_id').on(t.userId, t.createdAt),
    index('idx_subscription_invoices_status').on(t.status, t.createdAt),
  ],
);
