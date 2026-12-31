-- rollback-compatible: only adds a nullable bill column and its check; the previous application never reads or writes it.
ALTER TABLE "bill" ADD COLUMN "paid_with" text;--> statement-breakpoint
ALTER TABLE "bill" ADD CONSTRAINT "bill_paid_with_check" CHECK ("bill"."paid_with" is null OR "bill"."paid_with" in ('pix', 'boleto', 'card'));