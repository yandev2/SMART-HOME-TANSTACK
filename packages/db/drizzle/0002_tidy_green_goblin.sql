CREATE TABLE "billing_configs" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"bank_name" text DEFAULT 'BCA' NOT NULL,
	"account_number" text DEFAULT '1234567890' NOT NULL,
	"account_holder" text DEFAULT 'Smart Home Vendor' NOT NULL,
	"payment_instructions" text DEFAULT 'Transfer sesuai nominal tagihan lalu unggah/isi catatan bukti transfer.' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscription_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"months" integer DEFAULT 1 NOT NULL,
	"unit_price_idr" integer NOT NULL,
	"total_amount_idr" integer NOT NULL,
	"payment_note" text DEFAULT '' NOT NULL,
	"proof_image_data" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"reviewed_by_user_id" uuid,
	"reviewed_note" text,
	"period_start_at" timestamp with time zone,
	"period_end_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "role" text DEFAULT 'tenant' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "subscription_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "monthly_price_idr" integer DEFAULT 100000 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_subscription_invoices_user_id" ON "subscription_invoices" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_subscription_invoices_status" ON "subscription_invoices" USING btree ("status","created_at");