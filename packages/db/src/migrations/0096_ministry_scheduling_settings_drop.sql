-- rollback-incompatible: drops the Ministry columns the previous application reads and writes; 0095 copied their values
ALTER TABLE "ministry" DROP COLUMN "default_direction";--> statement-breakpoint
ALTER TABLE "ministry" DROP COLUMN "event_group_catch_all_name";