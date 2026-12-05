-- rollback-compatible: adds nullable columns the previous application never reads
ALTER TABLE "swap_request" ADD COLUMN "shift_id" uuid;--> statement-breakpoint
ALTER TABLE "swap_request" ADD COLUMN "role_id" uuid;--> statement-breakpoint
ALTER TABLE "swap_request" ADD COLUMN "sector_id" uuid;--> statement-breakpoint
ALTER TABLE "swap_request" ADD CONSTRAINT "swap_request_shift_id_shift_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shift"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swap_request" ADD CONSTRAINT "swap_request_role_id_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "swap_request" ADD CONSTRAINT "swap_request_sector_id_sector_id_fk" FOREIGN KEY ("sector_id") REFERENCES "public"."sector"("id") ON DELETE set null ON UPDATE no action;