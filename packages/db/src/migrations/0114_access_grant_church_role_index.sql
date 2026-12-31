-- rollback-compatible: adds an index only; the previous application reads and writes the table unchanged
CREATE INDEX "access_grant_church_role_idx" ON "access_grant" USING btree ("church_id","role");
