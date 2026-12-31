-- rollback-compatible: only adds two tables and a nullable bill column; the previous application never reads or writes them.
CREATE TABLE "fake_provider_invoice" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"customer_reference" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"issued_on" date NOT NULL,
	"state" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "fake_provider_invoice_amount_check" CHECK ("fake_provider_invoice"."amount_cents" > 0),
	CONSTRAINT "fake_provider_invoice_state_check" CHECK ("fake_provider_invoice"."state" in ('issuing', 'authorised', 'refused', 'cancelling', 'cancelled', 'cancel-denied'))
);
--> statement-breakpoint
CREATE TABLE "service_invoice" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"state" text NOT NULL,
	"origin" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"tried_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"state_read_at" timestamp with time zone,
	"provider_invoice_id" text,
	"provider_customer_id" text,
	"cancel_requested_at" timestamp with time zone,
	"cancel_denied_at" timestamp with time zone,
	"unpaid_reported_at" timestamp with time zone,
	CONSTRAINT "service_invoice_provider_invoice_unique" UNIQUE("provider","provider_invoice_id"),
	CONSTRAINT "service_invoice_provider_check" CHECK ("service_invoice"."provider" in ('fake', 'asaas')),
	CONSTRAINT "service_invoice_state_check" CHECK ("service_invoice"."state" in ('waiting', 'sent', 'authorised', 'refused', 'cancelled')),
	CONSTRAINT "service_invoice_origin_check" CHECK ("service_invoice"."origin" in ('job', 'operator')),
	CONSTRAINT "service_invoice_sent_check" CHECK ("service_invoice"."state" not in ('sent', 'authorised') or ("service_invoice"."sent_at" is not null and "service_invoice"."provider_invoice_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "bill" ADD COLUMN "payment_confirmed_waits_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "service_invoice" ADD CONSTRAINT "service_invoice_bill_id_bill_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bill"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fake_provider_invoice_reference_idx" ON "fake_provider_invoice" USING btree ("reference");--> statement-breakpoint
CREATE UNIQUE INDEX "service_invoice_one_live_per_bill_idx" ON "service_invoice" USING btree ("bill_id") WHERE "service_invoice"."state" in ('waiting', 'sent', 'authorised');--> statement-breakpoint
CREATE INDEX "service_invoice_bill_idx" ON "service_invoice" USING btree ("bill_id");