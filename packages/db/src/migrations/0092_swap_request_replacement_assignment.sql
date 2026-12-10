-- rollback-compatible: adds a nullable column the previous application never reads
ALTER TABLE "swap_request" ADD COLUMN "replacement_assignment_id" uuid;--> statement-breakpoint
ALTER TABLE "swap_request" ADD CONSTRAINT "swap_request_replacement_assignment_id_assignment_id_fk" FOREIGN KEY ("replacement_assignment_id") REFERENCES "public"."assignment"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "swap_request_replacement_assignment_idx" ON "swap_request" USING btree ("replacement_assignment_id");