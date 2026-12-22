-- rollback-compatible: it adds the price_table table, which the previous application never reads.
CREATE TABLE "price_table" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"module" text NOT NULL,
	"member_range" smallint NOT NULL,
	"price_reais" integer NOT NULL,
	"effective_from" timestamp with time zone NOT NULL,
	"announced_at" timestamp with time zone NOT NULL,
	CONSTRAINT "price_table_price_check" CHECK ("price_table"."price_reais" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "price_table_module_range_effective_idx" ON "price_table" USING btree ("module","member_range","effective_from");