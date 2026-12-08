# Research: Where production Postgres should live

Issue: [#1491](https://github.com/tiagoluizpoli/church/issues/1491) (part of #1300). Feeds the fixed costs in [#1419](https://github.com/tiagoluizpoli/church/issues/1419).

Status: research only. All figures checked on **2026-12-08** against vendor pricing pages, vendor pricing APIs and vendor docs; the URL is next to each figure. "Unconfirmed" means a primary source could not be read or does not say; no price here is estimated.

Conversion: USD→BRL 5.69, EUR→BRL 6.18 (2026-12-07). Monthly = 730 h. Storage assumed 20 GB unless the plan bundles more.

**Recommendation in one line:** self-host Postgres on a second Hostinger VPS in São Paulo with pgBackRest archiving WAL to Backblaze B2 (object lock on), on Postgres 18 until pgBackRest ships 19.0 support. **Add R$ 80/month** to the cost sheet (R$ 77.99 KVM 2 renewal price + ~R$ 2 storage). Runner-up, if the owner wants a managed service: Akamai/Linode Managed PostgreSQL in São Paulo, R$ 182/month (2 GB plan) plus a nightly `pg_dump` to B2.

## 1. Requirements recap

- Postgres 19 today (`postgres:19-alpine`); 17/18 acceptable before launch.
- `btree_gist` (created in `packages/db/src/migrations/0001_planning-cycle-overlap-and-shift-bounds-guards.sql`), so the migration role needs `CREATE EXTENSION`.
- Long-lived `LISTEN/NOTIFY` sessions (ADR 0023): a direct or session-mode connection, never a transaction-mode pooler, and a database that never scales to zero.
- App VPS: Hostinger KVM 4, São Paulo, R$ 150/month. Users in Brazil.
- Goal: data survives losing the app VPS; automated backups; no lock-in; lowest price.
- Today's backups (Dokploy) are `pg_dump -Fc | gzip` on a cron with keep-latest-N; no WAL archiving, so no point-in-time recovery ([docs](https://docs.dokploy.com/docs/core/databases/backups), [source line 173](https://github.com/Dokploy/dokploy/blob/canary/packages/server/src/utils/backups/utils.ts)).

## 2. Comparison table

BRL/month for the smallest production-fit tier and the next tier up, with 20 GB storage and included backups. Egress is not added; this app's DB-to-app traffic is in-provider or within São Paulo, and every provider below includes at least 100 GB/month or does not meter DB traffic.

| # | Option | Region | PG max | Smallest fit tier | BRL/mo | Next tier | BRL/mo | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | **Self-hosted: Hostinger VPS + pgBackRest → Backblaze B2** | São Paulo | 19 (pgBackRest: 18, see §5) | KVM 1, 1 vCPU/4 GB + B2 | **~R$ 62** | KVM 2, 2 vCPU/8 GB + B2 | **~R$ 80** | Recommended |
| 2 | Akamai/Linode Managed PostgreSQL | São Paulo (br-gru) | 19 | Shared 1 vCPU/2 GB/30 GB, 1 node ($32) | R$ 182 | Shared 2 vCPU/4 GB/58 GB ($63) | R$ 358 | Best managed for price |
| 3 | Neon (Launch, always-on) | São Paulo (aws-sa-east-1) | 19 | 0.25 CU + 20 GB ($26.35 + history) | R$ 150 + PITR history | 0.5 CU ($45.69) | R$ 260 | Cheap, but no IP allowlist below Scale (Scale 0.25 CU: R$ 270) |
| 4 | DigitalOcean Managed PostgreSQL | **No Brazil**; nearest NYC/TOR | 18 | 1 vCPU/1 GB ($15.15) | R$ 86 | 1 vCPU/2 GB ($30.45) | R$ 173 | Out: ~118 ms away, backups die with cluster |
| 5 | Crunchy Bridge | São Paulo (AWS) | 19 | Standard-4, 4 GB ($112 + $2 storage) | R$ 649 | Standard-4 HA ($224 + storage) | R$ 1,286 | Safest managed; 8× the baseline |
| 6 | Aiven for PostgreSQL | São Paulo (GCP) | 19 | Startup-4, 2 vCPU/4 GB/80 GB ($115.34) | R$ 656 | Business-4, 2 nodes HA ($300.03) | R$ 1,707 | Good, but 2-day backups on Startup |
| 7 | AWS RDS for PostgreSQL | São Paulo (sa-east-1) | 18.7 (19 preview) | db.t4g.small burstable + 20 GB gp3 ($54.75) | R$ 312 | db.t4g.medium ($104.39) | R$ 594 | Pricey; burstable only at this price |
| 8 | AWS Aurora Serverless v2 | São Paulo | 19.0.1 (SP unconfirmed) | 0.5 ACU min, never pauses with LISTEN open ($91.25 + $3.80 + I/O) | R$ 541 + I/O | 1 ACU ($186.30 + I/O) | R$ 1,060 + I/O | Out: LISTEN keeps it at min ACU 24/7 |
| 9 | Google Cloud SQL Enterprise | São Paulo | 18 | 1 vCPU/3.75 GiB + 20 GB SSD + ~20 GB backup ($81.50) | R$ 464 | 2 vCPU/7.5 GiB ($155.51) | R$ 885 | Pricey |
| 10 | Azure PG Flexible Server | Brazil South | 18.6 (19 preview, not Brazil) | B1ms burstable, "for dev" ($29.92) | R$ 170 | D2ds_v5 general purpose ($179.57) | R$ 1,022 | Production-fit tier is R$ 1,022 |
| 11 | Supabase Pro | São Paulo | **17** | Small 2 GB + IPv4 + disk ($35.50), daily backups only | R$ 202 | + 7-day PITR add-on ($135.50) | R$ 771 | Out: PG 17 max, backups die with project |
| 12 | Vultr Managed PostgreSQL | São Paulo cloud region; DB availability there unconfirmed | unconfirmed | 1 vCPU/1 GB/25 GB "$0.02/h" (~$14.60) | unconfirmed (~R$ 83) | unconfirmed | unconfirmed | Not verifiable (site returns 403, plans API needs login) |
| 13 | Magalu Cloud DBaaS | São Paulo (br-se1) | **17** | BV 2 vCPU/4 GB/10 GB | R$ 100.00 | BV 4 vCPU/8 GB | R$ 188.49 | Out: no endpoint outside Magalu's network |
| 14 | Oracle OCI Database with PostgreSQL | São Paulo/Vinhedo (datasheet only) | 18 | 1 OCPU, 16 GB min + memory fee (unconfirmed) | ≥ R$ 415 | 2 OCPU | ≥ R$ 822 | Out: no internet endpoint |
| – | Hostinger managed Postgres | – | – | does not exist | – | – | – | Only a self-managed VPS template |
| – | Hetzner managed Postgres | – | – | does not exist; no South America location | – | – | – | – |

Sources for each row are in the sections below.

## 3. Candidates

### 3.1 Akamai / Linode Managed Databases (runner-up)

- **Price** ([databases/types API](https://api.linode.com/v4/databases/types), matches [pricing page](https://www.akamai.com/cloud/pricing/databases); no regional surcharge, `region_prices` empty): Shared 1 vCPU/1 GB/9 GB $16 (1 node) / $37 (3 nodes); 1 vCPU/2 GB/30 GB $32 / $74; 2 vCPU/4 GB/58 GB $63 / $147; Dedicated 4 GB $68 / $143 / $206 (1/2/3 nodes). Storage is fixed per plan; extra-storage price unconfirmed. DB traffic does not consume network transfer, except from a Linode in another region ([docs](https://techdocs.akamai.com/cloud-computing/docs/managed-databases)).
- **Region**: `br-gru` São Paulo lists "Managed Databases" ([regions API](https://api.linode.com/v4/regions)). Latency to the Hostinger São Paulo VPS: same metro, exact figure unconfirmed.
- **Fit**: PG 15–19 ([engines API](https://api.linode.com/v4/databases/engines)). Runs on Aiven; `btree_gist` 1.9 on PG19, "Trusted", so the admin can create it ([Aiven extension list](https://aiven.io/docs/products/postgresql/reference/list-of-extensions-for-each-version)). Admin user `akmadmin`, no superuser ([docs](https://techdocs.akamai.com/cloud-computing/docs/aiven-postgresql)). PgBouncer pools are opt-in with their own URI ([Akamai blog, 2026-04](https://www.akamai.com/blog/performance/2026/apr/pgbouncer-connection-pooling-managed-postgresql-databases)), so the direct connection serves `LISTEN`.
- **Safety**: daily backups with restore to a point in time, kept up to 14 days; backups kept 180 days after the cluster is deleted ([manage docs](https://techdocs.akamai.com/cloud-computing/docs/aiven-manage-database); older Akamai pages say 7 days). HA = 3-node plan (+$42/month at 2 GB). VPC or public hostname with IP allowlist; TLS required; "data encryption" listed, mechanism not described.
- **Lock-in**: plain Postgres, `pg_dump` works. Backup export to own storage and logical replication out: unconfirmed. Losing the Akamai account loses the backups, so pair it with a nightly `pg_dump` to B2.

### 3.2 Neon

- **Price** ([pricing](https://neon.com/pricing), [plans](https://neon.com/docs/introduction/plans)): Launch $0.106/CU-h (1 CU ≈ 4 GB RAM); always-on 0.25 CU $19.35, 0.5 CU $38.69, 1 CU $77.38. Scale $0.222/CU-h (0.25 CU $40.52). Storage $0.35/GB-month; PITR history $0.20/GB-month of changes (history size unknown until measured); egress 500 GB included. No standby; storage is multi-AZ.
- **Region**: `aws-sa-east-1` ([regions](https://neon.com/docs/introduction/regions)).
- **Fit**: PG 14–19 ([version policy](https://neon.com/docs/postgresql/postgres-version-policy)); `btree_gist` listed ([extensions](https://neon.com/docs/extensions/pg-extensions)); roles get `neon_superuser`, not superuser ([roles](https://neon.com/docs/manage/roles)); which role may `CREATE EXTENSION` is not stated (unconfirmed). LISTEN/NOTIFY needs the direct host, and scale-to-zero must be off or it closes the session ([pooling](https://neon.com/docs/connect/connection-pooling), [compute lifecycle](https://neon.com/docs/introduction/compute-lifecycle)).
- **Safety**: PITR up to 7 days (Launch) / 30 (Scale); deleted project recoverable for 7 days ([projects](https://neon.com/docs/manage/projects)); AES-256, TLS. **IP Allow only on Scale** ([security](https://neon.com/docs/security/security-overview)): on Launch the DB is open to the internet behind password + TLS.
- **Lock-in**: logical replication out supported ([guide](https://neon.com/docs/guides/logical-replication-neon)); no backup export, so `pg_dump`.

### 3.3 Crunchy Bridge

- **Price**: Standard-4 $70, Standard-8 $140, HA doubles ([pricing](https://www.crunchydata.com/pricing), [plans](https://docs.crunchybridge.com/concepts/plans-pricing)); São Paulo multiplier 1.6× (public `https://api.crunchybridge.com/providers`), so $112 / $224 / HA $224. Storage $0.10/GB-month (whether the multiplier applies: unconfirmed). Egress: unconfirmed. Hobby plans are "not intended for production usage".
- **Fit**: PG 19 announced 2026-12-02 in the [changelog](https://docs.crunchybridge.com/changelog) (the [versions page](https://docs.crunchybridge.com/concepts/postgres-versions) still says 15–18; confirm in the console). `btree_gist` listed ([extensions](https://docs.crunchybridge.com/extensions-and-languages)). Only candidate with a **real superuser** ([users](https://docs.crunchybridge.com/concepts/users)).
- **Safety**: 10 days PITR included; backups kept 5 days after deletion (support ticket to restore); **you can pull the pgBackRest backups yourself** ([backups](https://docs.crunchybridge.com/concepts/backups)). Firewall open to `0.0.0.0/0` by default, must be narrowed ([firewall](https://docs.crunchybridge.com/how-to/firewall)). Logical replication out supported ([guide](https://docs.crunchybridge.com/how-to/logical-replication)).

### 3.4 Aiven for PostgreSQL

- **Price** (public `https://api.aiven.io/v1/service_types`, hourly × 730): Startup-4 (1 node, 2 vCPU/4 GB/80 GB) $115.34 GCP São Paulo / $154.76 AWS São Paulo; Business-4 (2 nodes) $300.03 / $389.82. Hobbyist $35.04 has no PITR (not production-fit). Storage included. Whether the price includes networking per plan: unconfirmed.
- **Fit**: PG 15–19 ([EOL table](https://aiven.io/docs/platform/reference/eol-for-major-versions)); `btree_gist` ([list](https://aiven.io/docs/products/postgresql/reference/list-of-extensions)); `avnadmin` can `CREATE EXTENSION` ([DBA tasks](https://aiven.io/docs/products/postgresql/concepts/dba-tasks-pg)); direct connections by default, PgBouncer opt-in.
- **Safety**: PITR 2 days (Startup), 14 (Business), 30 (Premium) ([backups](https://aiven.io/docs/products/postgresql/concepts/pg-backups)); backups deleted 30 days after the service ([service backups](https://aiven.io/docs/platform/concepts/service_backups)); no backup download. LUKS at rest, TLS, IP filter, VPC peering ([security](https://aiven.io/docs/platform/concepts/cloud-security)).

### 3.5 AWS RDS and Aurora Serverless v2

- **Price** ([sa-east-1 RDS offer file, published 2026-12-07](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRDS/current/sa-east-1/index.json)): db.t4g.micro $24.82, t4g.small $50.37, t4g.medium $100.01 (burstable); smallest non-burstable db.m6g.large $151.84, m7g.large $161.33. gp3 $0.219/GB-month. Backups free up to provisioned storage, then $0.095/GB. Multi-AZ doubles compute and storage. Aurora Serverless v2 $0.25/ACU-h ($91.25 at 0.5 ACU), storage $0.19/GB, I/O $0.28/million. Egress $0.15/GB after 100 GB free ([data transfer offer](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/sa-east-1/index.json)).
- **Fit**: RDS PG 18.7, 19 only in preview ([versions](https://docs.aws.amazon.com/AmazonRDS/latest/PostgreSQLReleaseNotes/postgresql-versions.html)); Aurora 19.0.1 released 2026-12-07 ([Aurora updates](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraPostgreSQLReleaseNotes/AuroraPostgreSQL.Updates.html)), São Paulo availability unconfirmed. `btree_gist` listed ([RDS extensions](https://docs.aws.amazon.com/AmazonRDS/latest/PostgreSQLReleaseNotes/postgresql-extensions.html)); master user has `rds_superuser` ([docs](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Appendix.PostgreSQL.CommonDBATasks.Roles.rds_superuser.html)). Aurora does not pause while a user connection is open ([auto-pause](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2-auto-pause.html)).
- **Safety**: PITR 0–35 days ([retention](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_WorkingWithAutomatedBackups.BackupRetention.html)); "retain automated backups" on delete keeps them restorable until retention ends ([retaining](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_WorkingWithAutomatedBackups.Retaining.html)); KMS AES-256 at creation only; `rds.force_ssl` on by default. **Snapshot export to S3 is Parquet and cannot be restored as a database** ([export](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ExportSnapshot.html)). Logical replication out via `rds.logical_replication` ([docs](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Concepts.General.FeatureSupport.LogicalReplication.html)).

### 3.6 Google Cloud SQL, Enterprise edition

- **Price** ([pricing, São Paulo selected](https://cloud.google.com/sql/pricing)): $0.062/vCPU-h + $0.0105/GiB-h (HA $0.1239 / $0.021); 1 vCPU/3.75 GiB $74.00 (HA $147.93), 2 vCPU/7.5 GiB $148.01 (HA $295.87). Shared-core db-g1-small $38.33 is outside the SLA. SSD ~$0.255/GiB-month; backups $0.12/GiB-month; egress $0.19/GiB; idle IPv4 $0.015/h.
- **Fit**: PG 18 max ([versions](https://docs.cloud.google.com/sql/docs/postgres/db-versions)); `btree_gist`, `cloudsqlsuperuser` creates extensions ([extensions](https://docs.cloud.google.com/sql/docs/postgres/extensions)).
- **Safety**: backups 1–365 days, PITR logs 1–7 days; backups deleted with the instance unless retained or a final backup is taken (kept 30 days) ([backup options](https://docs.cloud.google.com/sql/docs/postgres/backup-recovery/backup-options)). Public IP + authorized networks ([configure IP](https://docs.cloud.google.com/sql/docs/postgres/configure-ip)). Logical decoding to an external subscriber supported ([guide](https://docs.cloud.google.com/sql/docs/postgres/replication/configure-logical-replication)).

### 3.7 Azure Database for PostgreSQL Flexible Server

- **Price** ([Retail Prices API](https://prices.azure.com/api/retail/prices), `brazilsouth`): B1ms $25.55, B2s $102.20 (as returned; looks inconsistent), D2ds_v5 $175.20; a 1-vCore Dsv6 meter at $87.60 exists, deployability unconfirmed. Premium SSD $0.2185/GB; backups free up to provisioned storage. Microsoft positions Burstable for dev ([quickstart](https://learn.microsoft.com/en-us/azure/postgresql/configure-maintain/quickstart-create-server)). HA standby price: unconfirmed. 12-month free B1ms: unconfirmed (page renders dynamically).
- **Fit**: PG 18.6; 19 preview not in Brazil South ([versions](https://learn.microsoft.com/en-us/azure/postgresql/configure-maintain/concepts-supported-versions)). `btree_gist` must be allow-listed in `azure.extensions` ([how-to](https://learn.microsoft.com/en-us/azure/postgresql/extensions/how-to-allow-extensions)); admin is `azure_pg_admin`.
- **Safety**: PITR 7–35 days ([backup](https://learn.microsoft.com/en-us/azure/postgresql/backup-restore/concepts-backup-restore)); deleted server revivable within 5 days, "not always guaranteed" ([restore deleted](https://learn.microsoft.com/en-us/azure/postgresql/backup-restore/how-to-restore-deleted-server)); backup files not exportable. Public+firewall or VNet, fixed at creation. Logical replication out supported ([logical](https://learn.microsoft.com/en-us/azure/postgresql/configure-maintain/concepts-logical)).

### 3.8 DigitalOcean Managed PostgreSQL

- **Price** ([pricing](https://www.digitalocean.com/pricing/managed-databases); [docs page](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/) says $15.00/$30.00): 1 GB $15.15, 2 GB $30.45, 4 GB $60.90; standby node from $30; storage $0.215/GiB.
- **Out because**: no Brazil region, nearest NYC/TOR/ATL ([regions](https://docs.digitalocean.com/platform/regional-availability/)), ~117–118 ms round trip (Azure's Brazil South ↔ East US figure as a proxy, [Azure latency table](https://learn.microsoft.com/en-us/azure/networking/azure-network-latency)); PG 18 max ([release notes](https://docs.digitalocean.com/release-notes/postgresql)); deleting a cluster destroys its backups ([destroy](https://docs.digitalocean.com/products/databases/postgresql/how-to/destroy/)).

### 3.9 Excluded early

- **Supabase**: PG 17 max ([upgrading](https://supabase.com/docs/guides/platform/upgrading)); PITR add-on $100/month for 7 days; deleting a project deletes its backups ([backups](https://supabase.com/docs/guides/platform/backups)); direct connection is IPv6-only without the $4 IPv4 add-on; no GA HA.
- **Magalu Cloud DBaaS**: PG 17 ([versions](https://docs.magalu.cloud/docs/dbaas/postgres/security-monitoring/versions)); reachable "only within the Magalu Cloud network" ([connect](https://docs.magalu.cloud/docs/dbaas/postgres/connect-configure/connect-to-postgres)), so the app would have to move; snapshots removed with the instance. Prices from [SKU API](https://api.magalu.cloud/sku/v0/skus?region=br-se1).
- **Oracle OCI**: endpoints "aren't directly accessible from the internet" ([overview](https://docs.oracle.com/en-us/iaas/Content/postgresql/overview.htm)); minimum 16 GB memory ([shapes](https://docs.oracle.com/en-us/iaas/Content/postgresql/supported-shapes.htm)); memory fee unconfirmed ([price list](https://www.oracle.com/cloud/price-list/), [cetools API](https://apexapps.oracle.com/pls/apex/cetools/api/v1/products/?currencyCode=USD), OCPU $0.098/h); `btree_gist` on 18 unconfirmed.
- **Vultr**: every figure unverifiable from primary sources ([pricing](https://www.vultr.com/pricing/) 403, plans API 401). Docs: "$0.02/hr" entry plan ([overview](https://docs.vultr.com/product-overviews/postgresql)); no superuser, every table must have a primary key ([FAQ](https://docs.vultr.com/products/storage/databases/postgresql/faq.md)); PITR 2/14/30 days by plan; direct port bypasses PgBouncer ([pgbouncer](https://docs.vultr.com/products/managed-database/postgresql/pgbouncer)).
- **Hostinger**: no managed Postgres, only a self-managed VPS template ([page](https://www.hostinger.com/applications/postgresql)).
- **Hetzner**: no managed Postgres in [Cloud](https://www.hetzner.com/cloud); no South America [location](https://docs.hetzner.com/cloud/general/locations/).

## 4. Self-hosted baseline

A second VPS running Postgres, with pgBackRest archiving WAL continuously and taking scheduled full/diff backups to off-site S3-compatible storage. PITR to any second within the retention window; recovery point is `archive_timeout` (e.g. 60 s).

**VPS for the database** (São Paulo preferred):

| Option | Spec | BRL/month | Source |
|---|---|---|---|
| Hostinger KVM 1 | 1 vCPU / 4 GB / 50 GB | R$ 59.99 renewal (R$ 29.99 promo, 24 months prepaid) | [hostinger.com/br/servidor-vps](https://www.hostinger.com/br/servidor-vps) |
| **Hostinger KVM 2** | 2 vCPU / 8 GB / 100 GB | **R$ 77.99 renewal** (R$ 42.99 promo, 24 months prepaid) | same |
| Vultr Regular, São Paulo | 2 vCPU / 4 GB / 80 GB | $20 → R$ 113.80 (SP surcharge unconfirmed) | [plans API](https://api.vultr.com/v2/plans?type=all) |
| Magalu BV, br-se1 | 2 vCPU / 4 GB / 40 GB | R$ 102.99 | [SKU API](https://api.magalu.cloud/sku/v0/skus?region=br-se1) |
| Linode 4 GB, br-gru | 2 vCPU / 4 GB / 80 GB | $33.60 → R$ 191.18 | [types API](https://api.linode.com/v4/linode/types) |
| Hetzner CPX21, Ashburn | 3 vCPU / 4 GB | €32.49 → R$ 200.79 (page rendered badly; recheck) | [hetzner.com](https://www.hetzner.com/cloud/regular-performance/) |

Hostinger has a São Paulo data centre ([blog](https://www.hostinger.com/blog/brazilian-vps-data-center/)), so the DB sits next to the app VPS.

**Off-site storage** for ~20–50 GB of backups and WAL:

| Provider | Price | Cost at 20 / 50 GB | Object lock | Source |
|---|---|---|---|---|
| **Backblaze B2** | $6.95/TB-month, first 10 GB free, no minimum, egress free up to 3× stored | ~$0.07 / $0.28 (R$ 0.40 / R$ 1.59) | Yes, governance + compliance | [pricing](https://www.backblaze.com/cloud-storage/pricing), [object lock](https://www.backblaze.com/docs/cloud-storage-object-lock) |
| Cloudflare R2 | $0.015/GB-month, 10 GB free, egress free | ~$0.15 / $0.60 | Bucket locks; S3 Object Lock API unconfirmed | [pricing](https://developers.cloudflare.com/r2/pricing/) |
| Magalu Object Storage | R$ 0.10/GiB-month, egress R$ 0.10/GiB | R$ 2.00 / R$ 5.00 | Exists; modes unconfirmed | [SKU API](https://api.magalu.cloud/sku/v0/skus?region=br-se1) |
| Hetzner Object Storage | €6.49 flat incl. 1 TB | R$ 40.11 | Yes | [pricing](https://www.hetzner.com/storage/object-storage/) |
| Wasabi | $7.99/TB, **1 TB minimum**, 90-day minimum | R$ 45.46 | Yes | [pricing](https://wasabi.com/pricing) |

**Tooling and the Postgres 19 catch:**

- pgBackRest latest is 2.60.1 (2026-11-16). PG 18 supported since 2.55.0; PG 19 only up to rc2. **No release accepts PG 19.0** (GA 2026-11-19): it carries the beta catalog number and fails at `stanza-create`. The fix is on `main` since 2026-11-20, unreleased ([release notes](https://pgbackrest.org/release.html), [commits](https://github.com/pgbackrest/pgbackrest/commits), seen in [WAL-G PR #2820](https://github.com/wal-g/wal-g/pull/2820)). S3 repos, `repo-cipher-type=aes-256-cbc`, count/time retention, multiple repos ([configuration](https://pgbackrest.org/configuration.html)).
- WAL-G latest stable 3.0.10 (2026-11-17); PG 19 added to its CI on 2026-11-24, no formal support statement ([releases](https://github.com/wal-g/wal-g/releases), [docs](https://github.com/wal-g/wal-g/blob/master/docs/PostgreSQL.md)).
- So: **run Postgres 18 with pgBackRest 2.60.1** until a pgBackRest release supports 19.0, then upgrade. Pre-production data is disposable, so moving to 18 now costs nothing.

**Safety by failure:**

| Failure | Covered by |
|---|---|
| App VPS dies | DB is on another host; point the app at it |
| DB VPS dies | Restore latest backup + WAL from B2 onto a new VPS (minutes to tens of minutes at a few GB) |
| Bad migration / deleted rows | PITR to just before it |
| Hostinger account lost or compromised | B2 is a different vendor; object lock stops deletion of backups by a stolen key |
| B2 account lost | Second pgBackRest repo (`repo2`) on the homelab, as today |

Encryption: pgBackRest AES-256 on the repo; TLS between app and DB (or a private network if Hostinger offers one between the two VPSes; unconfirmed). Lock-in: none; plain Postgres, pgBackRest format is open, `pg_dump` and logical replication work.

What it costs in work: patching the OS and Postgres, monitoring archive lag and backup age, and a restore drill (e.g. quarterly). There is no automatic failover; recovery is a manual restore.

**Price:** KVM 2 R$ 77.99 + B2 ~R$ 1.59 = **~R$ 80/month** at renewal prices (~R$ 45/month on the 24-month promo, R$ 1,031.76 up front). KVM 1 variant: ~R$ 62/month.

## 5. Ranked recommendation

1. **Self-hosted on a second Hostinger KVM 2 (São Paulo) + pgBackRest → Backblaze B2 with object lock, homelab as second repo. ~R$ 80/month.** Cheapest option that meets every safety goal, including account loss (which no single managed provider covers on its own). Same data centre as the app, so latency is sub-millisecond-class (exact figure unconfirmed). Full superuser, any extension, any version, no pooler in the way. Run PG 18 until pgBackRest supports 19.0. Cost: operational work you own.
2. **Akamai/Linode Managed PostgreSQL, São Paulo, 2 GB plan: R$ 182/month** (R$ 91 for the 1 GB plan, R$ 421 for 3-node HA at 2 GB). PG 19, `btree_gist`, direct connections, 14-day PITR, backups kept 180 days after deletion. Add a nightly `pg_dump` to B2 (~R$ 2) to cover account loss and lock-in. Choose this if the owner would rather pay ~R$ 100 more per month than run backups himself.
3. **Neon Launch, São Paulo, 0.25 CU always-on: ~R$ 150/month + PITR history.** PG 19, but no IP allowlist below Scale (Scale ~R$ 270), and scale-to-zero must stay off.
4. **Crunchy Bridge Standard-4, São Paulo: ~R$ 649/month.** The strongest managed product for this app (real superuser, downloadable pgBackRest backups, PG 19), at 8× the baseline. Revisit when revenue justifies HA (~R$ 1,286).
5. **Aiven Startup-4, GCP São Paulo: R$ 656/month.** Fine technically; only 2 days of PITR on Startup.

Hyperscalers (RDS R$ 312+ burstable, Cloud SQL R$ 464, Azure R$ 1,022 production-fit) cost more for less fit. DigitalOcean, Supabase, Magalu, OCI and Aurora are out for the reasons in §2/§3.

**Cheaper still, not recommended as the end state:** keep Postgres on the app VPS and only add pgBackRest → B2. That already makes data survive the app VPS dying (loss ≤ `archive_timeout`) for ~R$ 2/month, but restore means rebuilding the whole box, and app and DB keep competing for one machine. It is a reasonable first step before the second VPS is bought.

**For #1419:** add **R$ 80/month** (database VPS + off-site backup storage). If the owner prefers managed: R$ 184/month (Linode 2 GB + B2 dump storage).

## 6. Unconfirmed

- Vultr Managed Databases: price, São Paulo availability, max PG version, `btree_gist`, encryption at rest (site 403, API needs login).
- Latency Hostinger São Paulo ↔ Linode br-gru, and between two Hostinger VPSes; whether Hostinger offers private networking between VPSes.
- Linode: extra-storage price, backup export, logical replication out; backup retention 7 vs 14 days across Akamai pages.
- Neon: São Paulo-specific price (one global rate shown); which role may `CREATE EXTENSION`; PITR history volume for this app.
- Crunchy Bridge: PG 19 in São Paulo (versions page vs changelog), storage multiplier, egress, default encryption at rest, extended-retention price.
- Aiven: per-plan networking inclusion; whether deleted-service backups are restorable in the 30-day window.
- Azure: HA standby price, B2s price anomaly, Dsv6 1-vCore deployability, free tier details.
- OCI: memory fee, São Paulo region in console, `btree_gist` on PG 18, backup fate on delete.
- Aurora 19.0.1 in sa-east-1.
- Hetzner US prices (badly rendered page) and the mid-2026 price change for new orders.
- Magalu: VM egress (two price lines disagree), object lock modes, DBaaS storage price.
- Cloudflare R2: S3 Object Lock API compatibility.
