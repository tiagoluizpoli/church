-- rollback-incompatible: drops participation_event_time_block_inclusion, which the previous application reads and writes; 0101 copied it
DROP TABLE "participation_event_time_block_inclusion" CASCADE;