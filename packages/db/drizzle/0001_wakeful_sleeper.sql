CREATE TABLE "device_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"target_type" text NOT NULL,
	"device_id" uuid,
	"wled_device_id" uuid,
	"room_id" uuid,
	"schedule_kind" text DEFAULT 'on_off_window' NOT NULL,
	"single_action" text DEFAULT 'on' NOT NULL,
	"turn_on_time" text NOT NULL,
	"turn_off_time" text,
	"days_of_week" integer[] DEFAULT ARRAY[0,1,2,3,4,5,6]::integer[] NOT NULL,
	"run_once" boolean DEFAULT false NOT NULL,
	"timezone" text DEFAULT 'Asia/Jakarta' NOT NULL,
	"wled_payload" jsonb,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"last_triggered_on_key" text,
	"last_triggered_off_key" text,
	"last_executed_at" timestamp with time zone,
	"last_status" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "schedule_execution_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"schedule_id" uuid NOT NULL,
	"schedule_name" text NOT NULL,
	"action" text NOT NULL,
	"status" text NOT NULL,
	"source" text DEFAULT 'worker' NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"executed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "device_schedules" ADD CONSTRAINT "device_schedules_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_schedules" ADD CONSTRAINT "device_schedules_device_id_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_schedules" ADD CONSTRAINT "device_schedules_wled_device_id_wled_devices_id_fk" FOREIGN KEY ("wled_device_id") REFERENCES "public"."wled_devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_schedules" ADD CONSTRAINT "device_schedules_room_id_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_execution_logs" ADD CONSTRAINT "schedule_execution_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_execution_logs" ADD CONSTRAINT "schedule_execution_logs_schedule_id_device_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."device_schedules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_device_schedules_user_id" ON "device_schedules" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_device_schedules_enabled" ON "device_schedules" USING btree ("is_enabled");--> statement-breakpoint
CREATE INDEX "idx_schedule_logs_user_executed" ON "schedule_execution_logs" USING btree ("user_id","executed_at");--> statement-breakpoint
CREATE INDEX "idx_schedule_logs_schedule_id" ON "schedule_execution_logs" USING btree ("schedule_id");