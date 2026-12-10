-- rollback-compatible: adds a column with a default the previous application never reads
ALTER TABLE "swap_request" ADD COLUMN "looking_shared" boolean DEFAULT false NOT NULL;