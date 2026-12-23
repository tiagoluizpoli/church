-- rollback-compatible: it adds the billing_profile table and an audit action value, which the previous application neither reads nor writes.
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'billing_profile_saved';--> statement-breakpoint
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
ALTER TABLE "billing_profile" ADD CONSTRAINT "billing_profile_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;