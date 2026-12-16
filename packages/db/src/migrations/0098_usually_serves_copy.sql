-- rollback-incompatible: deletes the not-served usual_setup rows the previous application reads as "no"; they now live in usually_serves
-- Every saved answer moves, yes and no; a block with no row stays never set up.
INSERT INTO "usually_serves" ("ministry_id", "template_time_block_id", "church_id", "serves")
SELECT "ministry_id", "source_template_time_block_id", "church_id", "serves"
FROM "usual_setup";
--> statement-breakpoint
-- Removes rows of blocks not served. Any headcounts left on ones saved before 2026-11-02 go with them, on purpose (#1541).
DELETE FROM "usual_setup" WHERE "serves" = false;
