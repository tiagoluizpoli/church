-- rollback-compatible: the previous application never reads this column
-- 0105 and 0107 copied the access people already had, so those grants carry the day of the copy instead of the day
-- they were given. Nothing tells them apart from grants given since, so every grant that exists now loses its date.
UPDATE "access_grant" SET "created_at" = NULL;
