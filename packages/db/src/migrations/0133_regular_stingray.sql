-- rollback-compatible: it adds two tables, nullable or defaulted columns and checks the previous application's rows already meet, and widens a clean-up kind it never reads.
CREATE TABLE "pix_automatic_authorization" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"church_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"reference" text NOT NULL,
	"state" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"activated_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	CONSTRAINT "pix_automatic_authorization_reference_unique" UNIQUE("provider","reference"),
	CONSTRAINT "pix_automatic_authorization_provider_check" CHECK ("pix_automatic_authorization"."provider" in ('fake', 'asaas')),
	CONSTRAINT "pix_automatic_authorization_state_check" CHECK ("pix_automatic_authorization"."state" in ('pending', 'active', 'cancelled', 'expired', 'refused')),
	CONSTRAINT "pix_automatic_authorization_ended_check" CHECK (("pix_automatic_authorization"."ended_at" is null) = ("pix_automatic_authorization"."state" in ('pending', 'active')))
);
--> statement-breakpoint
CREATE TABLE "fake_provider_authorization" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"contract_id" text NOT NULL,
	"status" text NOT NULL,
	"first_charge_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "provider_clean_up" DROP CONSTRAINT "provider_clean_up_kind_check";--> statement-breakpoint
ALTER TABLE "fake_provider_event" ALTER COLUMN "charge_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "charge" ADD COLUMN "authorization_id" uuid;--> statement-breakpoint
ALTER TABLE "charge" ADD COLUMN "failed_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "fake_provider_charge" ADD COLUMN "authorization_id" uuid;--> statement-breakpoint
ALTER TABLE "fake_provider_charge" ADD COLUMN "instruction_status" text;--> statement-breakpoint
ALTER TABLE "fake_provider_charge" ADD COLUMN "instruction_attempt" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "fake_provider_charge" ADD COLUMN "instruction_due_day" date;--> statement-breakpoint
ALTER TABLE "fake_provider_event" ADD COLUMN "authorization_id" uuid;--> statement-breakpoint
ALTER TABLE "pix_automatic_authorization" ADD CONSTRAINT "pix_automatic_authorization_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fake_provider_authorization" ADD CONSTRAINT "fake_provider_authorization_customer_id_fake_provider_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."fake_provider_customer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pix_automatic_authorization_one_live_per_church_idx" ON "pix_automatic_authorization" USING btree ("church_id") WHERE "pix_automatic_authorization"."state" in ('pending', 'active');--> statement-breakpoint
CREATE UNIQUE INDEX "fake_provider_authorization_live_contract_idx" ON "fake_provider_authorization" USING btree ("contract_id") WHERE "fake_provider_authorization"."status" in ('created', 'active');--> statement-breakpoint
ALTER TABLE "charge" ADD CONSTRAINT "charge_authorization_id_pix_automatic_authorization_id_fk" FOREIGN KEY ("authorization_id") REFERENCES "public"."pix_automatic_authorization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fake_provider_charge" ADD CONSTRAINT "fake_provider_charge_authorization_id_fake_provider_authorization_id_fk" FOREIGN KEY ("authorization_id") REFERENCES "public"."fake_provider_authorization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fake_provider_event" ADD CONSTRAINT "fake_provider_event_authorization_id_fake_provider_authorization_id_fk" FOREIGN KEY ("authorization_id") REFERENCES "public"."fake_provider_authorization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fake_provider_event_authorization_idx" ON "fake_provider_event" USING btree ("authorization_id");--> statement-breakpoint
ALTER TABLE "charge" ADD CONSTRAINT "charge_authorization_kind_check" CHECK ("charge"."authorization_id" is null or "charge"."kind" = 'pix-automatic');--> statement-breakpoint
ALTER TABLE "charge" ADD CONSTRAINT "charge_failed_attempts_check" CHECK ("charge"."failed_attempts" >= 0);--> statement-breakpoint
ALTER TABLE "fake_provider_charge" ADD CONSTRAINT "fake_provider_charge_instruction_check" CHECK (("fake_provider_charge"."authorization_id" is null) = ("fake_provider_charge"."instruction_status" is null));--> statement-breakpoint
ALTER TABLE "fake_provider_event" ADD CONSTRAINT "fake_provider_event_target_check" CHECK (num_nonnulls("fake_provider_event"."charge_id", "fake_provider_event"."authorization_id") = 1);--> statement-breakpoint
ALTER TABLE "provider_clean_up" ADD CONSTRAINT "provider_clean_up_kind_check" CHECK ("provider_clean_up"."kind" in ('delete-customer', 'cancel-authorization'));