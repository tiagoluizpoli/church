-- rollback-incompatible: it adds Billing, whose rows the previous application cannot handle: it cannot read the billing.transactional outbox kind, and it would delete a Church whole without queuing the clean-up of its customer and Pix Automático authorization at the payment provider, leaving the payer's name and document there.
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'billing_profile_saved';--> statement-breakpoint
ALTER TYPE "public"."outbox_message_kind" ADD VALUE 'billing.transactional';--> statement-breakpoint
CREATE TABLE "billing_profile" (
	"church_id" uuid PRIMARY KEY NOT NULL,
	"legal_name" text NOT NULL,
	"document_type" text NOT NULL,
	"document" text NOT NULL,
	"email" text NOT NULL,
	"street" text NOT NULL,
	"number" text NOT NULL,
	"complement" text,
	"bairro" text NOT NULL,
	"city" text NOT NULL,
	"uf" text NOT NULL,
	"cep" text NOT NULL,
	"saved_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billing_profile_document_check" CHECK (("billing_profile"."document_type" = 'cpf' AND "billing_profile"."document" ~ '^[0-9]{11}$') OR ("billing_profile"."document_type" = 'cnpj' AND "billing_profile"."document" ~ '^[0-9A-Z]{12}[0-9]{2}$')),
	CONSTRAINT "billing_profile_cep_check" CHECK ("billing_profile"."cep" ~ '^[0-9]{8}$')
);
--> statement-breakpoint
CREATE TABLE "bill" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"church_id" uuid,
	"month" date NOT NULL,
	"issued_at" timestamp with time zone NOT NULL,
	"due_on" date NOT NULL,
	"member_count" integer NOT NULL,
	"member_range" smallint NOT NULL,
	"member_range_from" integer NOT NULL,
	"member_range_up_to" integer,
	"total_centavos" integer NOT NULL,
	"church_name" text NOT NULL,
	"payer_legal_name" text,
	"payer_document_type" text,
	"payer_document" text,
	"payer_email" text,
	"payer_street" text,
	"payer_number" text,
	"payer_complement" text,
	"payer_bairro" text,
	"payer_city" text,
	"payer_uf" text,
	"payer_cep" text,
	"status" text NOT NULL,
	"paid_on" date,
	"paid_learnt_at" timestamp with time zone,
	"back_to_unpaid_at" timestamp with time zone,
	"forgiven_reason" text,
	"issued_told_at" timestamp with time zone,
	"issued_emailed_at" timestamp with time zone,
	CONSTRAINT "bill_church_month_unique" UNIQUE("church_id","month"),
	CONSTRAINT "bill_month_check" CHECK (extract(day from "bill"."month") = 1),
	CONSTRAINT "bill_total_check" CHECK ("bill"."total_centavos" >= 0),
	CONSTRAINT "bill_status_check" CHECK ("bill"."status" in ('unpaid', 'paid', 'nothing-to-pay', 'forgiven')),
	CONSTRAINT "bill_forgiven_reason_check" CHECK (("bill"."status" = 'forgiven') = ("bill"."forgiven_reason" is not null) AND ("bill"."forgiven_reason" is null OR "bill"."forgiven_reason" in ('below_minimum', 'waived'))),
	CONSTRAINT "bill_payer_check" CHECK (num_nonnulls("bill"."payer_legal_name", "bill"."payer_document_type", "bill"."payer_document", "bill"."payer_email", "bill"."payer_street", "bill"."payer_number", "bill"."payer_bairro", "bill"."payer_city", "bill"."payer_uf", "bill"."payer_cep") in (0, 10) AND ("bill"."payer_complement" is null OR "bill"."payer_legal_name" is not null))
);
--> statement-breakpoint
CREATE TABLE "bill_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"module" text NOT NULL,
	"kind" text NOT NULL,
	"first_day" date NOT NULL,
	"last_day" date NOT NULL,
	"days" smallint NOT NULL,
	"unit_price_reais" integer NOT NULL,
	"amount_centavos" integer NOT NULL,
	CONSTRAINT "bill_line_bill_module_kind_unique" UNIQUE("bill_id","module","kind"),
	CONSTRAINT "bill_line_kind_check" CHECK ("bill_line"."kind" in ('full', 'pro-rated')),
	CONSTRAINT "bill_line_days_check" CHECK ("bill_line"."last_day" >= "bill_line"."first_day"),
	CONSTRAINT "bill_line_amount_check" CHECK ("bill_line"."amount_centavos" >= 0)
);
--> statement-breakpoint
CREATE TABLE "billed_month" (
	"church_id" uuid NOT NULL,
	"month" date NOT NULL,
	"bill_id" uuid,
	"settled_at" timestamp with time zone NOT NULL,
	CONSTRAINT "billed_month_church_id_month_pk" PRIMARY KEY("church_id","month"),
	CONSTRAINT "billed_month_bill_unique" UNIQUE("bill_id"),
	CONSTRAINT "billed_month_month_check" CHECK (extract(day from "billed_month"."month") = 1)
);
--> statement-breakpoint
CREATE TABLE "charge" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"reference" text NOT NULL,
	"kind" text NOT NULL,
	"authorization_id" uuid,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"state" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"cancelled_at" timestamp with time zone,
	"state_read_at" timestamp with time zone NOT NULL,
	CONSTRAINT "charge_reference_unique" UNIQUE("provider","reference"),
	CONSTRAINT "charge_provider_check" CHECK ("charge"."provider" in ('fake', 'asaas')),
	CONSTRAINT "charge_kind_check" CHECK ("charge"."kind" in ('ordinary', 'pix-automatic')),
	CONSTRAINT "charge_authorization_kind_check" CHECK ("charge"."authorization_id" is null or "charge"."kind" = 'pix-automatic'),
	CONSTRAINT "charge_failed_attempts_check" CHECK ("charge"."failed_attempts" >= 0),
	CONSTRAINT "charge_state_check" CHECK ("charge"."state" in ('payable', 'paid', 'refunded', 'chargeback-requested', 'chargeback-lost', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "payment_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"charge_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount_centavos" integer NOT NULL,
	"happened_on" date NOT NULL,
	"learnt_at" timestamp with time zone NOT NULL,
	CONSTRAINT "payment_history_kind_check" CHECK ("payment_history"."kind" in ('paid', 'refunded', 'partial-refund', 'chargeback-requested', 'chargeback-lost', 'paid-twice')),
	CONSTRAINT "payment_history_amount_check" CHECK ("payment_history"."amount_centavos" >= 0)
);
--> statement-breakpoint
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
	CONSTRAINT "pix_automatic_authorization_state_check" CHECK ("pix_automatic_authorization"."state" in ('pending', 'active', 'cancelled', 'expired', 'refused', 'revoked')),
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
	"authorization_id" uuid,
	"instruction_status" text,
	"instruction_attempt" integer DEFAULT 0 NOT NULL,
	"instruction_due_day" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "fake_provider_charge_amount_check" CHECK ("fake_provider_charge"."amount_cents" > 0),
	CONSTRAINT "fake_provider_charge_refunded_check" CHECK ("fake_provider_charge"."refunded_cents" between 0 and "fake_provider_charge"."amount_cents"),
	CONSTRAINT "fake_provider_charge_instruction_check" CHECK (("fake_provider_charge"."authorization_id" is null) = ("fake_provider_charge"."instruction_status" is null))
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
	"charge_id" uuid,
	"authorization_id" uuid,
	"type" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "fake_provider_event_target_check" CHECK (num_nonnulls("fake_provider_event"."charge_id", "fake_provider_event"."authorization_id") = 1)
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
	CONSTRAINT "provider_clean_up_kind_check" CHECK ("provider_clean_up"."kind" in ('delete-church-customers', 'cancel-authorization', 'cancel-charge'))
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
ALTER TABLE "billing_profile" ADD CONSTRAINT "billing_profile_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill" ADD CONSTRAINT "bill_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_line" ADD CONSTRAINT "bill_line_bill_id_bill_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bill"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billed_month" ADD CONSTRAINT "billed_month_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billed_month" ADD CONSTRAINT "billed_month_bill_id_bill_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bill"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charge" ADD CONSTRAINT "charge_bill_id_bill_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bill"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charge" ADD CONSTRAINT "charge_authorization_id_pix_automatic_authorization_id_fk" FOREIGN KEY ("authorization_id") REFERENCES "public"."pix_automatic_authorization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_history" ADD CONSTRAINT "payment_history_bill_id_bill_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bill"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_history" ADD CONSTRAINT "payment_history_charge_id_charge_id_fk" FOREIGN KEY ("charge_id") REFERENCES "public"."charge"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pix_automatic_authorization" ADD CONSTRAINT "pix_automatic_authorization_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fake_provider_authorization" ADD CONSTRAINT "fake_provider_authorization_customer_id_fake_provider_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."fake_provider_customer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fake_provider_charge" ADD CONSTRAINT "fake_provider_charge_customer_id_fake_provider_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."fake_provider_customer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fake_provider_charge" ADD CONSTRAINT "fake_provider_charge_authorization_id_fake_provider_authorization_id_fk" FOREIGN KEY ("authorization_id") REFERENCES "public"."fake_provider_authorization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fake_provider_event" ADD CONSTRAINT "fake_provider_event_charge_id_fake_provider_charge_id_fk" FOREIGN KEY ("charge_id") REFERENCES "public"."fake_provider_charge"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fake_provider_event" ADD CONSTRAINT "fake_provider_event_authorization_id_fake_provider_authorization_id_fk" FOREIGN KEY ("authorization_id") REFERENCES "public"."fake_provider_authorization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_hint" ADD CONSTRAINT "payment_hint_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider_customer" ADD CONSTRAINT "provider_customer_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "charge_one_payable_per_bill_idx" ON "charge" USING btree ("bill_id") WHERE "charge"."state" = 'payable';--> statement-breakpoint
CREATE UNIQUE INDEX "payment_history_charge_kind_idx" ON "payment_history" USING btree ("charge_id","kind") WHERE "payment_history"."kind" <> 'partial-refund';--> statement-breakpoint
CREATE UNIQUE INDEX "pix_automatic_authorization_one_live_per_church_idx" ON "pix_automatic_authorization" USING btree ("church_id") WHERE "pix_automatic_authorization"."state" in ('pending', 'active');--> statement-breakpoint
CREATE UNIQUE INDEX "fake_provider_authorization_live_contract_idx" ON "fake_provider_authorization" USING btree ("contract_id") WHERE "fake_provider_authorization"."status" in ('created', 'active');--> statement-breakpoint
CREATE UNIQUE INDEX "fake_provider_charge_live_reference_idx" ON "fake_provider_charge" USING btree ("reference") WHERE "fake_provider_charge"."status" in ('payable', 'paid', 'chargeback-requested') or ("fake_provider_charge"."status" = 'refunded' and "fake_provider_charge"."refunded_cents" < "fake_provider_charge"."amount_cents");--> statement-breakpoint
CREATE INDEX "fake_provider_charge_customer_idx" ON "fake_provider_charge" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fake_provider_event_position_idx" ON "fake_provider_event" USING btree ("position");--> statement-breakpoint
CREATE INDEX "fake_provider_event_charge_idx" ON "fake_provider_event" USING btree ("charge_id");--> statement-breakpoint
CREATE INDEX "fake_provider_event_authorization_idx" ON "fake_provider_event" USING btree ("authorization_id");--> statement-breakpoint
CREATE INDEX "payment_hint_unprocessed_idx" ON "payment_hint" USING btree ("received_at","id") WHERE "payment_hint"."processed_at" is null;