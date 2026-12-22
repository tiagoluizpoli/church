-- rollback-incompatible: ten links to a User or Volunteer refuse a delete instead of cascading; the previous application's undo of a direct add deletes a fresh Volunteer profile even when an Assignment points at it, which these links now refuse.
ALTER TABLE "identity_audit" DROP CONSTRAINT "identity_audit_actor_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "identity_audit" DROP CONSTRAINT "identity_audit_subject_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "ministry_invitation" DROP CONSTRAINT "ministry_invitation_invitee_user_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "ministry_invitation" DROP CONSTRAINT "ministry_invitation_inviter_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "security_log" DROP CONSTRAINT "security_log_actor_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "invitation" DROP CONSTRAINT "invitation_inviter_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "ownership_transfer" DROP CONSTRAINT "ownership_transfer_requested_by_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "ownership_transfer" DROP CONSTRAINT "ownership_transfer_receiver_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "assignment" DROP CONSTRAINT "assignment_volunteer_id_volunteer_id_fk";
--> statement-breakpoint
ALTER TABLE "assignment_audit" DROP CONSTRAINT "assignment_audit_actor_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "identity_audit" ADD CONSTRAINT "identity_audit_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity_audit" ADD CONSTRAINT "identity_audit_subject_id_user_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ministry_invitation" ADD CONSTRAINT "ministry_invitation_invitee_user_id_user_id_fk" FOREIGN KEY ("invitee_user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ministry_invitation" ADD CONSTRAINT "ministry_invitation_inviter_id_user_id_fk" FOREIGN KEY ("inviter_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "security_log" ADD CONSTRAINT "security_log_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_inviter_id_user_id_fk" FOREIGN KEY ("inviter_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ownership_transfer" ADD CONSTRAINT "ownership_transfer_requested_by_id_user_id_fk" FOREIGN KEY ("requested_by_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ownership_transfer" ADD CONSTRAINT "ownership_transfer_receiver_id_user_id_fk" FOREIGN KEY ("receiver_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment" ADD CONSTRAINT "assignment_volunteer_id_volunteer_id_fk" FOREIGN KEY ("volunteer_id") REFERENCES "public"."volunteer"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_audit" ADD CONSTRAINT "assignment_audit_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;