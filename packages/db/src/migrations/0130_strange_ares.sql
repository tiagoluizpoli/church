-- rollback-compatible: it adds four new tables only, which the previous application never reads or writes.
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
CREATE TABLE "payment_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bill_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount_centavos" integer NOT NULL,
	"happened_on" date NOT NULL,
	"learnt_at" timestamp with time zone NOT NULL,
	CONSTRAINT "payment_history_kind_check" CHECK ("payment_history"."kind" in ('paid', 'refunded', 'partial-refund', 'chargeback-requested', 'chargeback-lost', 'paid-twice')),
	CONSTRAINT "payment_history_amount_check" CHECK ("payment_history"."amount_centavos" >= 0)
);
--> statement-breakpoint
ALTER TABLE "bill" ADD CONSTRAINT "bill_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_line" ADD CONSTRAINT "bill_line_bill_id_bill_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bill"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billed_month" ADD CONSTRAINT "billed_month_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billed_month" ADD CONSTRAINT "billed_month_bill_id_bill_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bill"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_history" ADD CONSTRAINT "payment_history_bill_id_bill_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bill"("id") ON DELETE cascade ON UPDATE no action;