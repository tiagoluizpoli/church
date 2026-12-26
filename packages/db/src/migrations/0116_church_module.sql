-- rollback-compatible: it adds a table and four audit actions that the previous application neither reads nor writes; a Church that application creates has no row, so Volunteer Scheduling reads as off there, which spec #1549 accepts because nothing is in production.
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'module_turned_on' BEFORE 'ministry_access_changed';--> statement-breakpoint
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'module_turn_off_requested' BEFORE 'ministry_access_changed';--> statement-breakpoint
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'module_turn_off_cancelled' BEFORE 'ministry_access_changed';--> statement-breakpoint
ALTER TYPE "public"."identity_audit_action" ADD VALUE 'module_turned_off' BEFORE 'ministry_access_changed';--> statement-breakpoint
CREATE TABLE "church_module" (
	"church_id" uuid NOT NULL,
	"module" text NOT NULL,
	"is_on" boolean NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	"off_requested_at" timestamp with time zone,
	"off_latest_at" timestamp with time zone,
	"off_requested_by_id" text,
	CONSTRAINT "church_module_church_id_module_pk" PRIMARY KEY("church_id","module"),
	CONSTRAINT "church_module_off_waiting_check" CHECK (("church_module"."off_requested_at" is null) = ("church_module"."off_latest_at" is null) and ("church_module"."off_requested_at" is null or "church_module"."is_on"))
);
--> statement-breakpoint
ALTER TABLE "church_module" ADD CONSTRAINT "church_module_church_id_church_id_fk" FOREIGN KEY ("church_id") REFERENCES "public"."church"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "church_module" ADD CONSTRAINT "church_module_off_requested_by_id_user_id_fk" FOREIGN KEY ("off_requested_by_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "church_module_off_waiting_idx" ON "church_module" USING btree ("off_latest_at","church_id","module") WHERE "church_module"."off_requested_at" is not null;