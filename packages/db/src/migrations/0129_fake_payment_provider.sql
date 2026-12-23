-- rollback-compatible: it adds three new tables only, which the previous application never reads or writes.
CREATE TABLE "fake_provider_charge" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"due_day" date NOT NULL,
	"boleto_valid_until" date NOT NULL,
	"status" text NOT NULL,
	"paid_on" date,
	"refunded_cents" integer DEFAULT 0 NOT NULL,
	"refunded_on" date,
	"chargeback_lost_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "fake_provider_charge_amount_check" CHECK ("fake_provider_charge"."amount_cents" > 0),
	CONSTRAINT "fake_provider_charge_refunded_check" CHECK ("fake_provider_charge"."refunded_cents" between 0 and "fake_provider_charge"."amount_cents")
);
--> statement-breakpoint
CREATE TABLE "fake_provider_customer" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"church_id" uuid NOT NULL,
	"enabled_notices" text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "fake_provider_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"position" integer GENERATED ALWAYS AS IDENTITY (sequence name "fake_provider_event_position_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"charge_id" uuid NOT NULL,
	"type" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fake_provider_charge" ADD CONSTRAINT "fake_provider_charge_customer_id_fake_provider_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."fake_provider_customer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fake_provider_event" ADD CONSTRAINT "fake_provider_event_charge_id_fake_provider_charge_id_fk" FOREIGN KEY ("charge_id") REFERENCES "public"."fake_provider_charge"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fake_provider_charge_live_reference_idx" ON "fake_provider_charge" USING btree ("reference") WHERE "fake_provider_charge"."status" in ('payable', 'paid', 'chargeback-requested') or ("fake_provider_charge"."status" = 'refunded' and "fake_provider_charge"."refunded_cents" < "fake_provider_charge"."amount_cents");--> statement-breakpoint
CREATE INDEX "fake_provider_charge_customer_idx" ON "fake_provider_charge" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fake_provider_event_position_idx" ON "fake_provider_event" USING btree ("position");--> statement-breakpoint
CREATE INDEX "fake_provider_event_charge_idx" ON "fake_provider_event" USING btree ("charge_id");