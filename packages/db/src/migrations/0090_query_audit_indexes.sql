CREATE INDEX "assignment_participation_idx" ON "assignment" USING btree ("participation_id");--> statement-breakpoint
CREATE INDEX "unavailable_shift_shift_idx" ON "unavailable_shift" USING btree ("shift_id");--> statement-breakpoint
CREATE INDEX "availability_check_membership_idx" ON "availability_check" USING btree ("ministry_membership_id");--> statement-breakpoint
CREATE INDEX "ministry_membership_volunteer_status_idx" ON "ministry_membership" USING btree ("volunteer_id","status");--> statement-breakpoint
CREATE INDEX "ministry_membership_ministry_status_idx" ON "ministry_membership" USING btree ("ministry_id","status");--> statement-breakpoint
CREATE INDEX "outbox_message_processing_claimed_idx" ON "outbox_message" USING btree ("claimed_at") WHERE "outbox_message"."status" = 'processing';