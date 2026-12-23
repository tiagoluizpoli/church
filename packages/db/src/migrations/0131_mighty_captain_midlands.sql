-- rollback-compatible: it adds four new tables, and a column to payment_history, which the previous application never reads or writes, so that table is empty.
CREATE TABLE "charge" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"reference" text NOT NULL,
	"kind" text NOT NULL,
	"state" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"cancelled_at" timestamp with time zone,
	CONSTRAINT "charge_reference_unique" UNIQUE("provider","reference"),
	CONSTRAINT "charge_provider_check" CHECK ("charge"."provider" in ('fake', 'asaas')),
	CONSTRAINT "charge_kind_check" CHECK ("charge"."kind" in ('ordinary', 'pix-automatic')),
	CONSTRAINT "charge_state_check" CHECK ("charge"."state" in ('payable', 'paid', 'refunded', 'chargeback-requested', 'chargeback-lost', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "payment_hint" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"event_id" text NOT NULL,
	"type" text NOT NULL,
	"charge_reference" text,
	"authorization_reference" text,
	"church_id" uuid,
	"received_at" timestamp with time zone NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "payment_hint_event_unique" UNIQUE("provider","event_id"),
	CONSTRAINT "payment_hint_provider_check" CHECK ("payment_hint"."provider" in ('fake', 'asaas')),
	CONSTRAINT "payment_hint_target_check" CHECK (num_nonnulls("payment_hint"."charge_reference", "payment_hint"."authorization_reference") = 1)
);
--> statement-breakpoint
CREATE TABLE "provider_clean_up" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"kind" text NOT NULL,
	"reference" text NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	CONSTRAINT "provider_clean_up_unique" UNIQUE("provider","kind","reference"),
	CONSTRAINT "provider_clean_up_provider_check" CHECK ("provider_clean_up"."provider" in ('fake', 'asaas')),
	CONSTRAINT "provider_clean_up_kind_check" CHECK ("provider_clean_up"."kind" in ('delete-customer'))
);
--> statement-breakpoint
CREATE TABLE "provider_customer" (
	"church_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"reference" text NOT NULL,
	"notices_checked_at" timestamp with time zone NOT NULL,
	CONSTRAINT "provider_customer_church_id_provider_pk" PRIMARY KEY("church_id","provider"),
	CONSTRAINT "provider_customer_reference_unique" UNIQUE("provider","reference"),
	CONSTRAINT "provider_customer_provider_check" CHECK ("provider_customer"."provider" in ('fake', 'asaas'))
);
--> statement-breakpoint
ALTER TABLE "payment_history" ADD COLUMN "charge_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "charge" ADD CONSTRAINT "charge_bill_id_bill_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bill"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_hint" ADD CONSTRAINT "payment_hint_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_customer" ADD CONSTRAINT "provider_customer_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "charge_one_payable_per_bill_idx" ON "charge" USING btree ("bill_id") WHERE "charge"."state" = 'payable';--> statement-breakpoint
CREATE INDEX "payment_hint_unprocessed_idx" ON "payment_hint" USING btree ("received_at","id") WHERE "payment_hint"."processed_at" is null;--> statement-breakpoint
ALTER TABLE "payment_history" ADD CONSTRAINT "payment_history_charge_id_charge_id_fk" FOREIGN KEY ("charge_id") REFERENCES "public"."charge"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_history_charge_kind_idx" ON "payment_history" USING btree ("charge_id","kind") WHERE "payment_history"."kind" <> 'partial-refund';