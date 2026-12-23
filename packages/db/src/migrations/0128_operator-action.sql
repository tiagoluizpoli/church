-- rollback-compatible: it adds the operator_action table and its enum, which the previous application never reads or writes.
CREATE TYPE "public"."operator_action_kind" AS ENUM('church_provisioned', 'price_set', 'terms_announced', 'bill_waived', 'courtesy_granted', 'courtesy_ended');--> statement-breakpoint
CREATE TABLE "operator_action" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"operator_id" text NOT NULL,
	"church_id" uuid,
	"church_name" text,
	"kind" "operator_action_kind" NOT NULL,
	"reason" text NOT NULL,
	"before" jsonb NOT NULL,
	"after" jsonb NOT NULL,
	CONSTRAINT "operator_action_reason_check" CHECK (btrim("operator_action"."reason") <> '' and char_length("operator_action"."reason") <= 500),
	CONSTRAINT "operator_action_church_check" CHECK (("operator_action"."church_id" is null) = ("operator_action"."church_name" is null))
);
--> statement-breakpoint
ALTER TABLE "operator_action" ADD CONSTRAINT "operator_action_operator_id_user_id_fk" FOREIGN KEY ("operator_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;