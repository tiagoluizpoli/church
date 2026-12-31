-- rollback-incompatible: drops usual_setup.serves, which the previous application reads and writes; 0098 copied it
ALTER TABLE "usual_setup" DROP COLUMN "serves";