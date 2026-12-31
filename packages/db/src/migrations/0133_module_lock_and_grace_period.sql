-- rollback-incompatible: two tightened checks the previous application can violate: cancelling an automatic turn-off breaks church_module_off_waiting_check, and turning a locked Module off breaks church_module_lock_check.
CREATE TYPE "public"."module_turn_off_kind" AS ENUM('requested', 'automatic');--> statement-breakpoint
CREATE TABLE "debt_reminder" (
	"church_id" uuid NOT NULL,
	"month" date NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "debt_reminder_church_id_month_pk" PRIMARY KEY("church_id","month"),
	CONSTRAINT "debt_reminder_month_check" CHECK (extract(day from "debt_reminder"."month") = 1)
);
--> statement-breakpoint
CREATE TABLE "grace_timeline" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"starts_on" date NOT NULL,
	"first_notice_sent_at" timestamp with time zone,
	"reminder_sent_at" timestamp with time zone,
	"last_notice_sent_at" timestamp with time zone,
	"named_lock_on" date,
	"lock_asked_at" timestamp with time zone,
	CONSTRAINT "grace_timeline_bill_start_unique" UNIQUE("bill_id","starts_on"),
	CONSTRAINT "grace_timeline_named_lock_check" CHECK (("grace_timeline"."last_notice_sent_at" is null) = ("grace_timeline"."named_lock_on" is null))
);
--> statement-breakpoint
ALTER TABLE "church_module" DROP CONSTRAINT "church_module_off_waiting_check";--> statement-breakpoint
ALTER TABLE "bill" ADD COLUMN "payer_attached_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "church_module" ADD COLUMN "off_kind" "module_turn_off_kind" DEFAULT 'requested' NOT NULL;--> statement-breakpoint
ALTER TABLE "church_module" ADD COLUMN "locked_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "church_module" ADD COLUMN "lock_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "church_module" ADD COLUMN "lock_latest_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "debt_reminder" ADD CONSTRAINT "debt_reminder_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grace_timeline" ADD CONSTRAINT "grace_timeline_bill_id_bill_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bill"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bill_unpaid_due_on_idx" ON "bill" USING btree ("due_on") WHERE "bill"."status" = 'unpaid';--> statement-breakpoint
CREATE INDEX "church_module_lock_waiting_idx" ON "church_module" USING btree ("lock_latest_at","church_id","module") WHERE "church_module"."lock_requested_at" is not null;--> statement-breakpoint
ALTER TABLE "church_module" ADD CONSTRAINT "church_module_lock_check" CHECK (("church_module"."lock_requested_at" is null) = ("church_module"."lock_latest_at" is null) and (("church_module"."locked_since" is null and "church_module"."lock_requested_at" is null) or ("church_module"."is_on" and ("church_module"."locked_since" is null or "church_module"."lock_requested_at" is null))));--> statement-breakpoint
ALTER TABLE "church_module" ADD CONSTRAINT "church_module_off_waiting_check" CHECK (("church_module"."off_kind" <> 'automatic' or "church_module"."off_requested_at" is not null) and ("church_module"."off_latest_at" is null or "church_module"."off_requested_at" is not null) and ("church_module"."off_requested_at" is null or "church_module"."is_on") and ("church_module"."off_applies_not_before" is null or "church_module"."off_latest_at" is null or "church_module"."off_applies_not_before" <= "church_module"."off_latest_at"));