-- rollback-compatible: it only adds a nullable column the previous application never reads or writes; a row it claims gets a token on its next claim here.
ALTER TABLE "outbox_message" ADD COLUMN "claim_token" uuid;
