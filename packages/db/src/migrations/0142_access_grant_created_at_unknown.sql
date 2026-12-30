-- rollback-compatible: the previous application never reads this column and still fills it by its default
ALTER TABLE "access_grant" ALTER COLUMN "created_at" DROP NOT NULL;
