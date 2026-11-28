# Research: church software pricing and our cost to serve

Status: research only, for [#1302](https://github.com/tiagoluizpoli/church/issues/1302)
(part of map [#1300](https://github.com/tiagoluizpoli/church/issues/1300)).
It gives the inputs for a fair price table. It does not choose prices; that is
a later HITL decision.

- Collected: 2026-11-28.
- Currency: Banco Central do Brasil PTAX closing selling rate of 2026-11-27
  ([BCB PTAX API](https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/)):
  **USD 5.5430, GBP 7.2647, EUR 6.0646, AUD 3.6822**. BRL figures are rounded to
  the real and exclude IOF and card spread, so a Brazilian church paying a USD
  product by card pays roughly 4–7% more than shown.
- Sources are the vendors' own pricing pages unless marked **(secondary)**.

## 1. Summary

- **Two market shapes.** International products charge per product/module and
  scale by a size metric (Planning Center, ChurchSuite, Elvanto, ChurchTrac), or
  sell one flat bundle (Breeze, Tithe.ly). Brazilian products sell feature-tier
  bundles (Básico/Profissional/Enterprise) with member caps, or hide prices
  behind a demo (InChurch, Prover, InPeace's larger plans).
- **Only ChurchSuite matches our model closely**: price per module count ×
  contact tier, no base fee, tier re-read monthly, change applied on the next
  invoice. Planning Center is per module but each module scales by its own
  usage metric (team members, daily check-ins), not by members.
- **Brazilian anchors are low.** Public Brazilian prices run from R$ 35 to
  R$ 400 per month for a whole bundle; the dearest public plan stops at 500
  members. International per-module prices for a 500–1,000 member church run
  R$ 150–640 per module.
- **Large churches pay about 1.5–4× what small ones pay, never 10×+**, once
  the free/tiny tiers are excluded. The curve flattens with size everywhere.
- **Our infrastructure cost is small**: about R$ 5–15 per month for a church
  under 500 members and R$ 55–105 for 4,000 members, with both Modules on,
  including a payment fee. Fixed platform costs (about R$ 270/month) and the
  maker's time dominate, not per-church infrastructure.

## 2. What churches pay today

### 2.1 International

| Product | Shape | Size metric | Paid tiers (USD/month unless noted) | BRL | Trial | Setup fee |
| --- | --- | --- | --- | --- | --- | --- |
| [Planning Center](https://www.planningcenter.com/pricing) | per product, each priced alone; People free | per product: Services = team members; Check-Ins = people checked in on the busiest day; Groups = group members | one shared ladder: **$15, $32, $69, $115, $179, $239** (see 2.1.1) | R$ 83, 177, 382, 637, 992, 1,325 | 30 days per product | none; no contract |
| [ChurchSuite](https://churchsuite.com/pricing) | per number of modules (Address Book always included) × contact tier | active adult contacts; children in the Children module not counted | Solo (1 module) £9 → £66; Suite (6+) £32.50 → £244 (see 2.1.2) | Solo R$ 65 → 479 | not stated on the page | none; self-import, support helps free |
| [Elvanto](https://www.elvanto.com/pricing/) | one bundle, "no add-on modules" | active adults (attend, volunteer or give); children not charged | 50: $19, 100: $39, 200: $78, 300: $122, 400: $162, 500: $203, 1,000: $234, 1,500: $273, 2,000: $300, 2,500: $338, 3,000: $375, unlimited: $413 | R$ 105 → 2,289 | not stated | **$149** (R$ 826) data-migration help |
| [ChurchTrac](https://www.churchtrac.com/pricing) | one bundle | names (adults and children) | 75: $29, 125: $39, 250: $59, 500: $79, 1,000: $99, unlimited: $119 | R$ 161 → 660 | 30 days, no card | optional: website/app build from $477, accounting setup from $399 |
| [Breeze](https://www.breezechms.com/pricing) | one flat plan; Worship Tools add-on $29 | none: "no pricing tiers or limits based on your church's growth" | $72; bundle with Tithe.ly app and site $119 | R$ 399; R$ 660 | 30 days | none |
| [Tithe.ly](https://get.tithe.ly/pricing) | per product or All-Access bundle | none ("no scaling fees") | Church Management $72, App $89, Website $19, All-Access $119; giving free + 2.9% + $0.30 per card gift | R$ 399; R$ 493; R$ 105; R$ 660 | 30 days | none; All-Access includes data move-in and onboarding |
| [KidCheck](https://kidcheck.com/pricing) (children's check-in only) | feature tiers | check-in devices, not people | Starter $25, Plus $45, Premier $60 (one device); unlimited devices +$15/+30/+60 | R$ 139 → 665 | none; 90-day money back | none |

Discounts seen: annual prepay 20% (Elvanto), about 25% (Tithe.ly), 10%
(ChurchTrac), 5% (KidCheck). Church-plant offers: Planning Center 1 year free
by application; ChurchSuite a special package for plants under two years old;
ChurchTrac custom quotes. Our map puts discounts and annual plans out of
scope at launch.

#### 2.1.1 Planning Center ladder per product

Read from the price data embedded in the pricing page (`selectable_packages`),
2026-11-28. Every product uses the same six prices; only the boundaries move.

| Price (USD) | Services: team members | Check-Ins: busiest-day check-ins | Groups: group members |
| --- | --- | --- | --- |
| free | 5 | 10 | 15 |
| $15 | 20 | 30 | 75 |
| $32 | 50 | 75 | 200 |
| $69 | 150 | 200 | 500 |
| $115 | 400 | 500 | 1,000 |
| $179 | 1,000 | 1,000 | 1,500 |
| $239 | unlimited | unlimited | unlimited |

Step ratios: 2.13×, 2.16×, 1.67×, 1.56×, 1.34×. Services and Check-Ins are the
two products that match our Volunteer Scheduling and Kids check-in Modules.

#### 2.1.2 ChurchSuite (GBP, VAT included)

| Contacts | 1 module (Solo) | 2 | 3 (Starter) | 4 | 5 | 6+ (Suite) |
| --- | --- | --- | --- | --- | --- | --- |
| 0–99 | £9.00 | £15.00 | £19.00 | £25.00 | £31.00 | £32.50 |
| 100–199 | £12.50 | £20.50 | £26.50 | £34.50 | £42.50 | £45.50 |
| 200–499 | £16.50 | £27.50 | £35.00 | £46.00 | £57.00 | £60.50 |
| 500–999 | £21.00 | £35.00 | £45.00 | £59.00 | £73.00 | £77.50 |
| 1,000–1,499 | £25.50 | £42.50 | £55.00 | £72.00 | £89.00 | £94.50 |
| 1,500–2,499 | £33.00 | £55.00 | £71.00 | £93.00 | £115.00 | £122.00 |
| 2,500–3,499 | £49.50 | £82.50 | £106.00 | £139.00 | £172.00 | £183.00 |
| 3,500–4,499 | £66.00 | £110.00 | £141.50 | £185.50 | £229.50 | £244.00 |

USD table: Solo $15.50 → $114, Suite $56 → $421. Billing reads the active
contact count on the billing day; a tier change shows on the next invoice.
The page sits behind a Cloudflare challenge; it was read through the
r.jina.ai reader of the official URL, and the tables match the GBP figures
that a third party quotes for 200–499 contacts
([infoodle, secondary](https://www.infoodle.com/blog/church-management-software-uk/)).

Two things to note for our model: each module after the first costs less than
the first (2 modules = 1.67× Solo, 6+ = 3.6×), which is a volume discount our
"no discounts at launch" rule does not have; and the contact count is adults
only.

### 2.2 Brazil

| Product | Shape | Size limit per plan | Price (BRL/month) | Trial | Setup fee |
| --- | --- | --- | --- | --- | --- |
| [ChurchOffice](https://churchoffice.com.br/) | feature tiers with user and member caps | Básico ≤50 members, 2 users; Profissional ≤200, 5 users; Enterprise ≤500, 10 users | R$ 49.90; R$ 189.90; R$ 399.90 | not stated | not stated |
| [SIGE Igrejas](https://sigeigrejas.com.br/) | feature tiers with member caps; branches (filiais) extra | Essencial ≤100, 3 users; Controle ≤300, 5 users; Completo unlimited | R$ 35; R$ 59; R$ 89; branch +R$ 15; HQ plans R$ 169 (10 branches) and R$ 399; extra branch R$ 7/R$ 25 | 15 days free | not stated |
| [Eklesia](https://eklesia.com.br/) | modules listed (Gestão with Membership, Finance, Cells, Kids; Convenção; App) but one price shown | none shown | "a partir de R$ 49,90" and "a partir de R$ 45" on the same page | free presentation only | not stated |
| [InPeace](https://inpeaceapp.com/inpeace/planos/) | feature tiers (Grace, Life, One) | "depends on church size", no member cap | Grace from R$ 125; Life and One by quote; **12-month minimum term** | not stated | official page: "sem custo de setup"; Capterra lists R$ 349.90/month plus R$ 1,400 entry fee ([secondary](https://www.capterra.pt/software/1039523/inpeace), likely older) |
| [InChurch](https://inchurch.com.br/) | plans "from small to large congregations" | not public | quote only (Typeform contact) | not stated | not stated |
| [Prover](https://sistemaprover.com.br/) | platform (people, finance, giving, app) | not public | demo only; claims 4,500+ churches | not stated | not stated |
| Mercy | free community plan + paid plan | by church size | R$ 149–549 ([B2B Stack, secondary](https://www.b2bstack.com.br/product/mercy)); mercy.com.br is now a parked domain, so the product may be gone | — | — |

Observations:

- The public Brazilian ceiling is **R$ 89–400 for a whole bundle**, and the
  vendors that cap by members stop at 300–500 members; above that it is "fale
  com um especialista". Larger Brazilian churches are priced by quote, so
  there is no public Brazilian anchor for our 1,000+ ranges.
- None publishes per-module prices. Kids check-in is bundled (Eklesia Kids,
  InPeace's MyKids integration), never sold alone at a public price.
- Minimum terms appear in Brazil (InPeace 12 months); none of the
  international vendors above has one.

## 3. Our cost to serve one Church

### 3.1 Stack, from the repo

- One Dokploy Compose application per environment, built from
  `deployment/compose.yml`: `migrate`, `server` (Bun/Fastify API) and `web`
  (Caddy serving the SPA). Staging and production run on one VPS (4 CPUs,
  6.2 GB RAM, shared with other projects, per
  `docs/adr/0015-self-hosted-observability-on-the-homelab.md`); development
  and observability run on the homelab.
- PostgreSQL: the host's shared instance on each machine (one database per
  environment, so all Churches share one production database).
- Object storage: RustFS on the VPS (`S3_*`), holding Church logos (up to 5 MB,
  `apps/server/src/domain/church-logo.ts`) and exported files.
- Email: Resend in production (`RESEND_API_KEY`), through the notification
  outbox of ADR-0008 (invitations, availability asks and reminders, schedule
  published/updated, swap requests, transfer digests, auth emails).
- Backups: Dokploy database backups to the homelab RustFS; observability
  (GlitchTip, Grafana stack, Uptime Kuma) on the homelab.

The VPS provider and its price are not in the repo, so the model below uses
public replacement prices.

### 3.2 Public unit prices used

| Item | Price | BRL | Source |
| --- | --- | --- | --- |
| VPS, 4 vCPU / 16 GB / 200 GB NVMe | R$ 149.99/month at renewal (R$ 59.99 promo, 24-month term) | R$ 150 | [Hostinger BR](https://www.hostinger.com/br/servidor-vps) |
| VPS, 2 vCPU / 8 GB / 100 GB | R$ 77.99 at renewal | R$ 78 | same |
| VPS, 4 vCPU / 8 GB / 160 GB (Germany) | €35.99/month excl. VAT | R$ 218 | [Hetzner CPX32](https://www.hetzner.com/cloud/regular-performance/) |
| Email | Free 3,000/month but **100/day**; Pro $20 for 50,000/month, overage $0.90 per 1,000 | Pro R$ 111; R$ 0.005 per email at overage | [Resend](https://resend.com/pricing) |
| Object storage (benchmark) | $0.015 per GB-month, no egress fee | R$ 0.083/GB | [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) |
| Payment collection (indicative) | Pix or boleto R$ 1.08 promo / R$ 2.15 per charge; debit card R$ 0.35 + 1.89% | — | [Asaas](https://www.asaas.com/precos-e-taxas) (page partly read; the payment provider is not chosen yet) |

### 3.3 Assumptions

1. **Email volume**: 2 emails per Church Member per month with both Modules
   on. Derived as about 30% of Members volunteering × about 6 Scheduling emails
   each per month (ask, reminder, published, updated, swap), plus about 0.2
   account emails per Member. Kids check-in is assumed to notify mainly in the
   bell. Priced at Resend's overage rate ($0.90/1,000), which is about twice
   the in-plan rate, so this errs high.
2. **Compute**: one 4 vCPU / 16 GB server (R$ 150) carries 10,000 Members
   (pessimistic) to 50,000 Members (optimistic) across all Churches. Load is
   bursty (a schedule publish, a Sunday check-in peak) but small; this is a
   guess, not a measurement. A load test would replace it.
3. **Database**: 50 KB per Member per year across Scheduling and Kids
   (rows, indexes, outbox, audit), kept 3 years, on VPS disk (about R$ 0.75/GB)
   plus 12 backup copies priced at R2 rates. The local seeded database is
   17 MB for 289 users, almost all of it empty-table and index overhead, so it
   gives no per-Member figure.
4. **Files**: 50 MB per Church (logo plus exports).
5. **Payment**: one charge per Church per month at R$ 2.15 (boleto or Pix at
   Asaas list price). Card fees are a percentage of the price and are left out.

### 3.4 Result: infrastructure cost per Church per month (both Modules)

| Member Range (Members modelled) | Email | Compute | Database + backups | Files | Payment | **Total** |
| --- | --- | --- | --- | --- | --- | --- |
| < 500 (250) | R$ 2.49 | R$ 0.75–3.75 | R$ 0.07 | ~R$ 0 | R$ 2.15 | **R$ 5–8** |
| < 500 (500) | R$ 4.99 | R$ 1.50–7.50 | R$ 0.13 | ~R$ 0 | R$ 2.15 | **R$ 9–15** |
| 500–1,000 (1,000) | R$ 9.98 | R$ 3–15 | R$ 0.26 | ~R$ 0 | R$ 2.15 | **R$ 15–27** |
| 1,000–2,000 (2,000) | R$ 19.95 | R$ 6–30 | R$ 0.52 | ~R$ 0 | R$ 2.15 | **R$ 29–53** |
| 2,000+ (4,000) | R$ 39.91 | R$ 12–60 | R$ 1.05 | ~R$ 0 | R$ 2.15 | **R$ 55–103** |
| 2,000+ (10,000) | R$ 99.77 | R$ 30–150 | R$ 2.62 | ~R$ 0 | R$ 2.15 | **R$ 135–255** |

Split by Module, roughly: email is almost all Volunteer Scheduling; Kids
check-in's cost is the Sunday peak in compute plus per-check-in rows.

What this means:

- Infrastructure grows about linearly with Members, while every market
  ladder flattens (section 4). A price multiplier above about 1.0× per doubling
  is not needed to cover infrastructure; it reflects value and support load.
- The open-ended 2,000+ range is the only place cost runs away: a 10,000
  Member church costs about 2.5× a 4,000 one. Either the top range needs a
  further boundary, or its multiplier must be set against a large church, not
  a 2,000 Member one.

### 3.5 Fixed and non-infrastructure costs (not per Church)

| Item | Monthly | Note |
| --- | --- | --- |
| Production server share | R$ 78–218 | one of the VPS lines above, or the current VPS's real price |
| Resend Pro | R$ 111 | the free plan's 100/day cap is hit by one schedule publish to more than 100 volunteers, so Pro is needed from the first real Church |
| Domain, staging, homelab power | small | homelab and staging are already paid for other projects |
| **Total fixed** | **about R$ 200–330** | before the maker's pay |
| Tax on revenue | % of price | under Simples Nacional, software services start around 6% of revenue (Anexo III) or 15.5% (Anexo V) depending on payroll ratio; to be confirmed with an accountant, not checked here |
| Card and gateway percentage | % of price | depends on the provider chosen in a later ticket |
| The maker's time | the main cost | support, onboarding, development and on-call; it should be a named input (hours × hourly rate), not hidden inside infrastructure |

Break-even on fixed costs alone is a handful of Churches; the price level is
set by what pays the maker justly, divided by the expected number of Churches.

## 4. Inputs for a fair price table

### 4.1 Range boundaries seen

| Vendor | Boundaries (members or equivalent) |
| --- | --- |
| ChurchSuite | 100, 200, 500, 1,000, 1,500, 2,500, 3,500, 4,500 |
| Elvanto | 50, 100, 200, 300, 400, 500, 1,000, 1,500, 2,000, 2,500, 3,000, unlimited |
| ChurchTrac | 75, 125, 250, 500, 1,000, unlimited |
| ChurchOffice (BR) | 50, 200, 500 |
| SIGE (BR) | 100, 300, unlimited |
| Planning Center Services (team members) | 5, 20, 50, 150, 400, 1,000, unlimited |
| Planning Center Check-Ins (daily) | 10, 30, 75, 200, 500, 1,000, unlimited |

**500 and 1,000 are shared by almost everyone**; 2,000/2,500 is the usual next
step, and 100–300 appears for small churches. The proposed <500, 500–1,000,
1,000–2,000, 2,000+ matches the common points. Two gaps stand out:

- **Under 500 is one bucket for us but two to four buckets everywhere else.**
  Most Brazilian churches are small, and the Brazilian products cap at 50–300
  members. A church of 60 would pay the same as one of 490; a split near
  100–200 is the most common market choice.
- **2,000+ is open-ended** (see 3.4); vendors either keep adding boundaries
  (ChurchSuite to 4,500, Elvanto to 3,000) or end at "unlimited" with a cap
  price.

### 4.2 Multipliers between tiers, mapped to our ranges

Ratio to the price of the tier that covers the top of our "<500" range.

| Vendor (what it scales on) | < 500 | 500–1,000 | 1,000–2,000 | 2,000+ |
| --- | --- | --- | --- | --- |
| ChurchSuite Solo (contacts) | 1.00 (200–499) | 1.27 | 1.55–2.00 | 2.00–4.00 |
| Elvanto (active adults) | 1.00 (500) | 1.15 | 1.34–1.48 | 1.48–2.03 |
| ChurchTrac (names) | 1.00 (500) | 1.25 | 1.51 | 1.51 |
| Breeze, Tithe.ly | 1.00 | 1.00 | 1.00 | 1.00 |
| Planning Center Services, if ~25% of Members volunteer* | 1.00 (≤150) | 1.67 | 1.67–2.59 | 2.59–3.46 |
| Planning Center Check-Ins, if ~10% are children checked in* | 1.00 (≤75) | 2.16 | 2.16 | 3.59–7.47 |
| Our infrastructure (3.4, both Modules) | 1.00 (500) | 1.8 | 3.4 | 6.3 (4,000) |

\* Planning Center does not price by members; these columns convert with the
stated volunteer and child shares, which are assumptions.

Patterns:

- **Per-member price falls with size** in every vendor: Elvanto charges $0.41
  per adult at 500 and $0.15 at 2,000; ChurchSuite Solo £0.033 at 499 and
  £0.013 at 2,499.
- Excluding flat vendors, the step from our first to second range is
  **1.15–1.7×** for whole-church metrics, and the top range sits at
  **1.5–4×** the first.
- Kids check-in priced by actual check-ins (Planning Center) is the steepest
  ladder in the survey.

### 4.3 Price anchors in BRL (per month)

| Reference | Small (<500) | 500–1,000 | 1,000–2,000 | 2,000+ |
| --- | --- | --- | --- | --- |
| Brazilian whole bundles, public | R$ 35–400 (most R$ 50–190) | quote only | quote only | quote only |
| ChurchSuite, 1 module (= one of our Modules) | R$ 65–120 | R$ 153 | R$ 185–240 | R$ 240–479 |
| ChurchSuite, 2 modules (≈ both our Modules) | R$ 109–200 | R$ 254 | R$ 309–400 | R$ 400–799 |
| Planning Center Services alone* | R$ 83–382 | R$ 637 | R$ 637–992 | R$ 992–1,325 |
| Planning Center Check-Ins alone* | R$ 83–177 | R$ 382 | R$ 382 | R$ 637–1,325 |
| Elvanto, full bundle | R$ 105–1,125 | R$ 1,297 | R$ 1,513–1,663 | R$ 1,663–2,289 |
| Breeze / Tithe.ly All-Access, flat | R$ 399 / R$ 660 | same | same | same |
| KidCheck, check-in only | R$ 139–665 | same | same | same |
| Our infrastructure, both Modules (3.4) | R$ 5–15 | R$ 15–27 | R$ 29–53 | R$ 55–103 (4,000) |

\* same volunteer/child share assumptions as 4.2.

Reading the anchors against "fair, not extractive":

- The floor is our infrastructure plus a share of fixed cost and the maker's
  time; it is one to two orders of magnitude below international prices.
- The ceiling a Brazilian church already accepts is about R$ 50–190/month for
  a whole small-church system, and up to R$ 400 at 500 members. A per-Module
  price for a small church well above the Brazilian whole-bundle price would
  be read as expensive, even though it is cheap next to US products.
- Setup fees are rare (Elvanto, optional ChurchTrac add-ons, an older InPeace
  listing); the norm, and the map's Module Onboarding, is free self-service
  onboarding. A 30-day free trial is the international norm and matches the
  map; Brazilian vendors offer 15 days or a demo.

## 5. Gaps and uncertainties

- **No public prices** for InChurch, Prover, InPeace Life/One, or any Brazilian
  plan above 500 members. Getting them needs a sales quote.
- **Mercy** figures are secondary and its domain is parked; treat as
  historical.
- **ChurchSuite** was read through a reader proxy of the official page, which
  Cloudflare blocks for scripts; trial terms were not in the fetched text.
- **Planning Center** paid tiers were read from the data embedded in its
  pricing page, not from visible text; the page states 30-day trials and no
  setup fees.
- **Elvanto** trial terms were not on the page.
- **Cost model**: compute capacity per server and email per Member are
  assumptions, not measurements; the VPS's actual provider and price are not
  in the repo. A load test and one month of production email counts would
  replace them.
- **Payment and tax**: the payment provider is undecided and the tax regime
  was not researched; both are percentages of price, not cost per Member.
- **Member count definition** differs: ChurchSuite and Elvanto count adults
  only, ChurchTrac counts every name, our model counts every Church Member.
  Our boundaries therefore sit lower in real church size than the same number
  at ChurchSuite or Elvanto.
