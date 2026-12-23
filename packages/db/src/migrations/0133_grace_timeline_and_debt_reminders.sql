-- rollback-compatible: only adds two tables, a nullable bill column and an index; the previous application never reads or writes them.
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
ALTER TABLE "bill" ADD COLUMN "payer_attached_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "debt_reminder" ADD CONSTRAINT "debt_reminder_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grace_timeline" ADD CONSTRAINT "grace_timeline_bill_id_bill_id_fk" FOREIGN KEY ("bill_id") REFERENCES "public"."bill"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bill_unpaid_due_on_idx" ON "bill" USING btree ("due_on") WHERE "bill"."status" = 'unpaid';