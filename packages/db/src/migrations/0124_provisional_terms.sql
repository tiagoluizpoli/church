-- rollback-compatible: it only writes rows of the terms_version table, which the previous application never reads.
-- The provisional Terms of Use, version 1, effective at once (spec #1550). Churches with a Module on need no
-- acceptance for it: the Terms apply to their next turn-on. Running it again changes nothing.
INSERT INTO "terms_version" ("version", "announced_at", "effective_from")
VALUES ('1', now(), now())
ON CONFLICT ("version") DO NOTHING;
