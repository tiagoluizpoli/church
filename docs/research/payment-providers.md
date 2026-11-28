# Research: Payment provider for Module billing (Brazil first)

Status: research only, no code changed. Recommendation: **Asaas for launch, Stripe as runner-up** (see §11). Whichever provider we pick, **we compute the bill and the provider only collects it** (see §12). All sources were retrieved 2026-11-28 unless a different date is given. Prices change often, and every fee below is a published list price as of that date, not a quote.

## 1. Requirements recap

- Each Church pays monthly per active Module: Module base price x Member Range multiplier. A Church can have several Modules.
- A mid-month activation is pro-rated onto the next bill. A deactivation keeps the Module until the end of the paid month, with no refund. Each Module has a 30-day trial.
- A failed payment leads to a notice, then a grace period (15 days by default), then paid Modules go read-only.
- Payers are churches, usually with a CNPJ, and often tax-immune nonprofits. Methods: Pix, boleto and card.
- The provider sits behind a seam in the Bun/Fastify backend so that more currencies and countries can be added later.

The amount changes from one cycle to the next: Modules get added, trials end and Member Ranges change. That fact drives most of what follows.

## 2. Pix Automático (Banco Central rules)

Primary source: Banco Central, [Guia de implementação do Pix Automático v1.3](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/automatico/guia_pix_automatico.pdf) (PDF dated 2026-08-19). The landing page `bcb.gov.br/estabilidadefinanceira/pix-automatico` is rendered by JavaScript and returned no content to the fetcher.

- **What it is.** The receiver initiates a recurring debit after the payer gives one prior authorization in their own bank app. The rules came from [Resolução BCB nº 402/2024](https://www.normasbrasil.com.br/norma/resolucao-402-2024_462331.html), which amended the Pix Regulation (Resolução BCB nº 1). The operating procedures are in Instrução Normativa BCB nº 513 (guide §1). That link is a secondary mirror; normativos.bcb.gov.br was not fetched.
- **Timeline.** Pix Automático went live on **16 June 2025** ([BCB, Relatório de Gestão do Pix](https://aprendervalor.bcb.gov.br/content/estabilidadefinanceira/pix/relatorio_de_gestao_pix/relatorio_gestao_pix_2026.pdf); date also set by [BCB Voto 113/2024](https://normativos.bcb.gov.br/Votos/BCB/2024113/Voto_do_BC_113_2024.pdf)). I confirmed it from search snippets of those PDFs, not from a full read.
- **Who can receive.** Only holders of a CNPJ can receive: companies, government bodies, EI and MEI (guide §12). We qualify as a company.
- **Who can pay, and the PJ caveat.** Every PSP that offers transactional accounts must offer Pix Automático to its payers. However, a PSP whose clients are **legal entities (PJ)** may ask the BCB for an exemption from offering it to them (guide §12, "Ressalva"; §11). **So some churches' banks may not support Pix Automático on a PJ account.** We need a fallback method from day one. I found no public list of exempted PSPs (uncertain).
- **Authorization journeys.** There are four (guide §3). Journey 1 sends a request to the payer's app with no QR code. Journey 2 uses a QR code with only the recurrence data. Journey 3 uses a QR code for an immediate first payment plus the recurrence. Journey 4 offers the recurrence after a payment or scheduling. The receiving PSP chooses which journeys it supports.
- **Fixed or variable amount.** A recurrence is either fixed-value or variable-value. For a variable recurrence, the payer may set a private "valor máximo" that we never see. We can only set a floor ("piso para o valor máximo"). The payer's PSP rejects an instruction above the payer's maximum, or one that differs from a fixed value (guide §4, §6.1).
- **Changing a recurrence.** As a general rule, changing any recurrence data means cancelling it and creating a new one, which the payer must approve again (guide §3.8.1). The payer can cancel at any time.
- **Scheduling window.** Each payment instruction must reach the payer's PSP **2 to 10 calendar days before the settlement date**, and there may be at most one charge per cycle (guide §4). Allowed periodicities are weekly, monthly, quarterly, semiannual and annual. **The bill must therefore be final at least 2 days (with Stripe, 3 days) before the due date.**
- **Retries.** On the due date the payer's PSP must make at least one more attempt between 18h and 21h (guide §5.1). If the recurrence was created with a retry policy, the receiver may also request retries after the due date: at most 3 different dates, within 7 days of the original date, for the same amount, and never past the start of the next cycle (guide §5.1). That fits inside our 15-day grace period.
- **Fees.** The receiving PSP may charge the receiver. Charging the payer is forbidden (guide §12).

## 3. Recurring model: provider subscription or one charge per bill

| Provider | Subscription with a changing amount | Pro-ration | Charge-per-bill API |
| --- | --- | --- | --- |
| Asaas | `PUT /v3/subscriptions/{id}` applies changes to *future* charges; `updatePendingPayments: true` also updates pending ones ([docs](https://docs.asaas.com/reference/atualizar-assinatura-existente)). Charges are generated 40 days ahead by default (14 or 7 configurable) ([docs](https://docs.asaas.com/docs/assinaturas-recorr%C3%AAncia)). | None found | `POST /v3/payments` with value + dueDate + billingType ([docs](https://docs.asaas.com/docs/cobrancas-via-boleto)) |
| Pagar.me | Subscriptions with items, increments and discounts ([increments](https://docs.pagar.me/reference/incluir-incremento-1)). Subscription `payment_method` is only `credit_card`, `boleto`, `cash` or `debit_card`, **no Pix** ([docs](https://docs.pagar.me/reference/assinaturas-1)). | None found | Orders/charges |
| Mercado Pago | `preapproval`: the sample flow is a card token ([docs](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/integration-configuration/subscription-no-associated-plan/authorized-payments)). Pro rata covers only the first, monthly cycle (`billing_day_proportional`) ([docs](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/integration-customization/payment-methods/proportional-amount)). Changing the amount per cycle is not documented on the pages read (uncertain). | First cycle only | Payments/Orders API |
| Stripe | Full Billing: subscription items, quantities, invoice items ([prorations](https://docs.stripe.com/billing/subscriptions/prorations)) | Yes, native | PaymentIntents off-session; Invoices |
| Iugu | `PUT /v1/subscriptions/{id}` with `subitems` (add/remove), `expires_at` = next charge date ([docs](https://dev.iugu.com/docs/recursos-extras-cobran%C3%A7a-recorrente-assinaturas)) | None found | Invoices (`faturas`) |

Our rules are domain rules: pro-ration on the *next* bill, a no-refund deactivation, a per-Module trial and a Member Range multiplier. Only Stripe Billing could model them natively, and even there the result would be a complex Billing configuration plus the 0.7% Billing fee (§7). Every Brazilian provider has a "create one charge for amount X due on date Y" call. **A charge per bill that we compute is simpler and the same across providers.**

## 4. Pix Automático support by provider

| Provider | Via API? | Notes |
| --- | --- | --- |
| Asaas | Yes, Journey 3 | `paymentCreationMode: MANUAL` (the default) means our app creates each cycle's charge, linked by `pixAutomaticAuthorizationId`, at a variable amount when the authorization has no fixed `value`. The `retryPolicy: ALLOW_THREE_IN_SEVEN_DAYS` policy must be set at creation ([guide](https://docs.asaas.com/docs/pix-automatico), [FAQ](https://docs.asaas.com/docs/faq-2), [retries](https://docs.asaas.com/docs/pix-autom%C3%A1tico-processo-de-retentativas-jornada-3-api)). Our Asaas account must be PJ with a CNPJ **active for at least 6 months** ([FAQ §7](https://docs.asaas.com/docs/faq-2)). There is also an automatic Pix Automático offer on subscriptions ([docs](https://docs.asaas.com/docs/oferta-autom%C3%A1tica-de-pix-autom%C3%A1tico-em-assinaturas-via-api)). |
| Stripe | Yes | Mandate via SetupIntent (no first payment, useful for trials) or PaymentIntent. `mandate_options.amount` is a per-cycle maximum (default `amount_type: maximum`, R$ 400). The payer's bank sends a pre-debit notice and the debit lands 3 days later. Stripe retries once a day for 3 days ([docs](https://docs.stripe.com/payments/pix/pix-automatico)). Brazil is a listed business location for Pix ([docs](https://docs.stripe.com/payments/pix)). A search snippet from an older page said Pix Automático "isn't available in Brazil", but the current page does not say that. **Confirm with Stripe for a BR account (uncertain).** |
| Iugu | Yes, Journeys 2, 3 and 4 | Endpoints for creating authorizations, scheduling, retries and cancelling, plus subscriptions with an `automatic_pix` object ([index](https://dev.iugu.com/llms.txt), [guide](https://dev.iugu.com/docs/cobran%C3%A7as-recorrentes-por-api-pix-autom%C3%A1tico)) |
| Efí (ex-Gerencianet) | Yes | A Pix Automático section in API Pix ([docs](https://dev.efipay.com.br/en/docs/api-pix/pix-automatico/)); page details not read |
| Pagar.me | Not found | No Pix Automático page in the docs index ([llms.txt](https://docs.pagar.me/llms.txt)) |
| Mercado Pago | Not found | Not in the developer docs found by search; the subscriptions overview does not mention it ([docs](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/overview)). The MP blog page returned 403. |

## 5. Boleto and card

- **Asaas.** Boletos carry a Pix QR code (bolepix), though the sandbox QR is not a working one ([testable features](https://docs.asaas.com/docs/o-que-pode-ser-testado)). Cards can be tokenized and reused, 3DS is available, and a card subscription charges on the due date ([card](https://docs.asaas.com/docs/cobrancas-via-cartao-de-credito), [subscriptions](https://docs.asaas.com/docs/assinaturas-recorr%C3%AAncia)). I found no automatic card-retry schedule (uncertain). `billingType` covers BOLETO, PIX, CREDIT_CARD and UNDEFINED.
- **Stripe.** Boleto requires the payer's tax ID (CPF/CNPJ). The voucher expires after 3 days by default, configurable from 0 to 60 ([docs](https://docs.stripe.com/payments/boleto)). Smart Retries for cards are on by default, and card details update automatically ([docs](https://docs.stripe.com/billing/revenue-recovery/smart-retries)). I could not confirm bolepix (uncertain).
- **Pagar.me.** Automatic retries (in real time, across acquirers) and offline retries (for example once a day for 3 days), configured in the dashboard ([docs](https://docs.pagar.me/docs/retentativa-autom%C3%A1tica.md)).
- **Mercado Pago.** A declined subscription payment is retried within a 10-day window, up to 4 attempts. The subscription is cancelled after 3 declined installments ([docs](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/integration-configuration/subscription-no-associated-plan/authorized-payments)). We would not want that automatic cancellation; our grace rule should decide instead.
- **Iugu.** Card tokens, bolepix, and a subscription default card ([index](https://dev.iugu.com/llms.txt)).
- **Efí.** Bolix (boleto plus Pix) and a new "Bolix Automático" ([pricing page menu](https://sejaefi.com.br/tarifas)).

## 6. Webhooks, dunning and sandbox

| Provider | Authenticity | Delivery retries | Sandbox | Node SDK (npm, checked 2026-11-28) |
| --- | --- | --- | --- | --- |
| Asaas | Static `asaas-access-token` header set by us; not an HMAC ([docs](https://docs.asaas.com/docs/sobre-os-webhooks)) | 15 attempts with backoff (0 s to 3 h); then the queue pauses; events older than 14 days are deleted ([backoff](https://docs.asaas.com/docs/penaliza%C3%A7%C3%A3o-de-filas), [paused](https://docs.asaas.com/docs/fila-pausada)). The two pages disagree on whether only HTTP 200 or any 2xx counts as delivered, so return 200. Events carry an `id` for deduplication. | Separate account at `api-sandbox.asaas.com`; NFS-e is testable; payments are confirmed manually ([docs](https://docs.asaas.com/docs/sandbox)) | No official SDK (Java only) ([docs](https://docs.asaas.com/docs/sdks)); an OpenAPI spec is published (Insomnia import). The npm `asaas` package is unofficial. |
| Stripe | HMAC `Stripe-Signature` ([docs](https://docs.stripe.com/webhooks)) | Up to 3 days with exponential backoff (same source) | Test mode with simulated Pix outcomes via email patterns ([docs](https://docs.stripe.com/billing/subscriptions/pix?api-integration=subscription)) | Official `stripe` 23.2.0 (2026-11-19), TypeScript types included |
| Pagar.me | Not confirmed in the docs read (uncertain) | Retry count configurable; failed hooks can be listed and resent ([docs](https://docs.pagar.me/docs/webhooks.md)) | Test keys, Pix simulator ([index](https://docs.pagar.me/llms.txt)) | `@pagarme/pagarme-nodejs-sdk` 7.0.2 (2026-09-15), generated |
| Mercado Pago | Not checked | Not checked | Test users/credentials | Official `mercadopago` 3.6.2 (2026-11-11) |
| Iugu | Not documented on the page read; fixed outbound IP for allow-listing; form-encoded body ([docs](https://dev.iugu.com/docs/gatilhos)) | Not checked | Test mode, test cards | `iugu` 0.0.6, **last published 2014**, effectively plain REST |
| Efí | Not checked; the Pix API requires mTLS ([apis.io mirror](https://apis.io/apis/efi-bank/efi-bank-pix-payments-api/), secondary) | Not checked | Homologation environment | `sdk-node-apis-efi` 2.0.1 (2026-07-31) |

Asaas does not sign webhooks. The token header plus HTTPS is weaker than an HMAC, so the handler should treat the webhook as a hint and re-read the payment with `GET /v3/payments/{id}` before changing state. That habit also protects us from forged or replayed events with any provider.

## 7. Fees (published list prices, 2026-11-28)

| Provider | Pix | Pix Automático | Boleto (paid) | Card, one payment | Monthly fee | Payout |
| --- | --- | --- | --- | --- | --- | --- |
| Asaas ([page](https://www.asaas.com/precos-e-taxas)) | R$ 2,15 (R$ 1,08 promo for the first 3 months) | No separate line on the price page; the [blog](https://blog.asaas.com/release/pix-automatico/amp/) says it costs the same as Pix (uncertain) | R$ 2,15 (R$ 1,08 promo) | R$ 0,49 + 2,99% (promo 1,99%) | None | PJ: 30 Pix transfers/month free, then R$ 2,00; TED R$ 5,00 |
| Stripe BR ([page](https://stripe.com/br/pricing)) | 1,19% | Pix rate presumably applies (uncertain) | R$ 3,45 | 3,99% + R$ 0,39 | None; Billing adds 0,7% of billed volume | Not checked |
| Efí ([page](https://sejaefi.com.br/tarifas)) | 1,19% via API | R$ 3,50 per settled Pix | R$ 3,45 (boleto/Bolix) | 3,49% | None | Pix free; TED R$ 5,00 to others |
| Pagar.me ([page](https://pagar.me/precos)) | 0,99% (banner) | Not offered | Not shown | 4,19% (banner, during a Black Friday campaign) | Not shown | Not shown |
| Mercado Pago | Its own pages give 0,49% to 0,99% for Pix and R$ 3,49 to R$ 3,99 for boleto depending on product ([Pix page](https://www.mercadopago.com.br/ferramentas-para-vender/aceitar-pix)); the official fee page renders by JavaScript and could not be read (uncertain) | Not offered | see left | ~4,98% (search snippet, uncertain) | None | Not checked |
| Iugu | The pricing page returns 404. Third-party figures only (0,99% Pix, R$ 2,19 to R$ 3,50 boleto, a plan fee) ([quasa.io](https://quasa.io/pt/media/asaas-ou-iugu-tarifa-publicada-vence-ate-o-volume-pedir-proposta)) (uncertain) | Offered, price not public | see left | see left | Possibly a plan fee (uncertain) | Not checked |

Worked example for a bill of R$ 150: Asaas Pix costs R$ 2,15 (1,4%), Stripe Pix R$ 1,79, Efí Pix Automático R$ 3,50 and Asaas boleto R$ 2,15. Flat-fee Pix (Asaas) gets cheaper than percentage Pix (Stripe, Efí API) as bills grow; the break-even is about R$ 180.

## 8. NFS-e

**The rule.** [LC 214/2025, art. 62 §1](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm) obliges municipalities, from **1 January 2026**, to let taxpayers issue the national-standard NFS-e in the national environment. A municipality that keeps its own issuer must share the documents in the national layout with the national data environment (ADN). Non-compliance suspends voluntary federal transfers (§7). The Ministry of Finance [announced the 2026 obligation](https://www.gov.br/fazenda/pt-br/assuntos/noticias/2025/agosto/a-partir-de-janeiro-de-2026-a-nota-fiscal-de-servico-eletronica-nfs-e-sera-obrigatoria-a-fim-de-simplificar-cotidiano-das-empresas) on 2025-08-13. The portal, web issuer, ADN and API docs are at [gov.br/nfse](https://www.gov.br/nfse/pt-br). For a service company like ours, this means issuing either through the national Emissor/API or through a municipal system that feeds ADN. Which applies depends on our municipality.

**Timing is still moving.** The gov.br/nfse home page notes that Ato Conjunto RFB/CGIBS nº 7/2026 updated the schedule for the IBS/CBS fields in NFS-e. Secondary sources say it moved dates from 2026-12-01 to between 2027-01-01 and 2027-03-01 ([CGIBS PDF](https://www.cgibs.gov.br/upload/arquivos/202611/13061456-ato-conjunto-7-rfb-cgibs-alteracao-ato-4.pdf), not read in full; uncertain). Decide with an accountant.

**Provider support.**
- **Asaas** issues NFS-e linked to a charge, or on its own: municipal configuration (`GET /v3/fiscalInfo/municipalOptions`), then scheduling, then an `INVOICE_AUTHORIZED` webhook. Accounts on the **Portal Nacional** are supported, with the service code entered by hand. The invoice payload has ISS withholding (`taxes.retainIss`), and NFS-e works in the sandbox ([docs](https://docs.asaas.com/docs/notas-fiscais), [schedule invoice](https://docs.asaas.com/reference/agendar-nota-fiscal)). Fee: R$ 0,49 per note ([page](https://www.asaas.com/precos-e-taxas)).
- **Iugu:** the developer docs index has no NFS-e entry at all ([llms.txt](https://dev.iugu.com/llms.txt)). Search results point to partner integrations (NFE.io via Pluga, eNotas). I could not confirm native NFS-e (uncertain, and it contradicts the brief).
- **Stripe, Pagar.me, Mercado Pago, Efí:** I found no NFS-e feature, so we would need a separate issuer.
- **Separate services**, if the provider cannot issue: [Focus NFe](https://focusnfe.com.br/precos/) "Solo" plan at R$ 94,90/month for 100 documents, including national NFS-e; [NFE.io](https://nfe.io/precos/emissao-nfse/) from R$ 190/month plus R$ 299 setup. eNotas and PlugNotas were not checked.

**Churches and ISS.** The constitutional immunity of temples covers the church's own taxes. Our ISS as the service provider is still due. Whether the church, as the service taker, must withhold ISS depends on municipal law (the `retainIss` flag). This is a question for an accountant, not something to code from this research (uncertain).

## 9. CNPJ payers

All providers take a CPF or CNPJ on the customer: Asaas `cpfCnpj` ([docs](https://docs.asaas.com/reference/criar-novo-cliente)), Stripe boleto tax ID ([docs](https://docs.stripe.com/payments/boleto)), and Pix Automático carries the payer's CPF/CNPJ (guide §3.1). Boleto registered to a CNPJ payer is standard in all of them. The real PJ risk is the Pix Automático exemption for PJ accounts (§2). We should expect some churches to fall back to Pix charges or boleto.

## 10. International path

- **Stripe** works in 195 countries, with 135+ currencies and 100+ payment methods under one integration ([pricing page](https://stripe.com/br/pricing)). It is the only option here that would not need a second provider for, say, Portugal or the US.
- **Mercado Pago** covers several LatAm countries with per-country sites (.ar, .cl, .mx, .co, .pe appear in the doc URLs above), but each is a separate account and country.
- **Asaas, Iugu, Efí and Pagar.me** are Brazil and BRL only.

A second country therefore means a second adapter, Stripe or Mercado Pago, behind the same seam. That is the reason for the seam.

## 11. Comparison and recommendation

| | Asaas | Stripe BR | Iugu | Efí | Pagar.me | Mercado Pago |
| --- | --- | --- | --- | --- | --- | --- |
| Charge per bill (Pix/boleto/card) | Yes | Yes | Yes | Yes | Yes | Yes |
| Pix Automático API, variable amount | Yes (MANUAL mode) | Yes (maximum mandate); confirm for a BR account | Yes | Yes | No | Not found |
| Retries after the due date | 3 in 7 days | Daily for 3 days | Retry endpoint | Not checked | n/a | n/a |
| Boleto + Pix QR | Yes | Not confirmed | Yes | Bolix | Not checked | Not checked |
| Card on file + retries | Token; retries not documented | Best (Smart Retries, updater) | Token | Yes | Strong retries | Retries, then auto-cancel |
| Webhook security | Static token | HMAC | Not documented | Not checked | Not confirmed | Not checked |
| Node SDK | None (REST + OpenAPI) | Official, typed | Abandoned | Official | Generated | Official |
| Native NFS-e (incl. Portal Nacional) | Yes, R$ 0,49 | No | Not found | No | No | No |
| Pix fee on R$ 150 | R$ 2,15 | R$ 1,79 | ~R$ 1,49 (uncertain) | R$ 1,79 (Automático R$ 3,50) | ~R$ 1,49 | ~R$ 0,74 to 1,49 |
| Monthly fee | None | None (Billing 0,7% if used) | Possibly | None | Not shown | None |
| International | No | Global | No | No | No | LatAm |

Not shortlisted: **Vindi** costs R$ 299/month and up, with API access from R$ 499/month ([page](https://vindi.com.br/precos/)), which is too much before revenue. **PagBank/PagSeguro** and **Cielo** were not evaluated in depth. Nothing found suggested they beat the options above for API-driven SaaS recurring billing.

**Launch: Asaas.** It is the only option that combines Pix Automático with variable, app-created charges, retry rules that fit our grace period, bolepix, card tokenization and native NFS-e (including the Portal Nacional) in one account with no monthly fee. That saves a second fiscal integration, which matters for a solo developer. The costs: no Node SDK (we write a small typed REST client from their OpenAPI), unsigned webhooks (re-fetch on receipt), a Brazil-only service, and a 6-month-old CNPJ requirement for Pix Automático. If our CNPJ is younger, we launch with Pix charges, boleto and card, and switch on Pix Automático later. Nothing else changes.

**Runner-up: Stripe.** It has the best DX, typed SDK, signed webhooks, Smart Retries and a global path, and its Pix is cheaper on small bills. Two drawbacks: Pix Automático availability for a Brazil account needs confirmation, and it has no NFS-e, so we would add Focus NFe or NFE.io (about R$ 95/month and up). It becomes the obvious second adapter when a second country arrives. Efí is a cheaper Brazil-only alternative for Pix and boleto, but it has no NFS-e, its Pix API needs mTLS, and its Pix Automático fee is R$ 3,50.

## 12. What this implies for the payment-provider seam

**Option A: the provider's subscription owns the cycle.** We would push every Module change into the provider subscription (Asaas `PUT` with `updatePendingPayments`, Iugu `subitems`, Stripe items). Problems:
- Pro-ration onto the next bill, no-refund deactivation, per-Module trials and the Member Range multiplier would each be expressed differently, or not at all, per provider. Only Stripe models pro-ration natively.
- Asaas generates charges 40 days ahead, so a mid-month change may already be "frozen" into a pending charge.
- Mercado Pago cancels a subscription after 3 failures, which overrides our grace rule.
- A second provider means re-modelling everything.

**Option B (recommended): we compute the bill, the provider collects it.** Our own Invoice holds line items (per Module: base price x multiplier, pro-rated additions, trial zero-lines). Our clock closes the bill early enough for the Pix Automático window (D-3 or earlier), creates **one charge per bill** through the seam, and maps webhook events to Invoice status. The grace period, notices and read-only switch stay in our domain. This works with every provider studied, because each has a plain charge call:
- Asaas `POST /v3/payments`, optionally with `pixAutomaticAuthorizationId`.
- Stripe off-session PaymentIntent, with no Billing fee.
- Iugu invoice.

It also suits Pix Automático, whose rules (one charge per cycle, variable amount under the payer's maximum, instruction 2 to 10 days ahead) map directly onto "one bill per month, amount known at closing".

A minimal seam, in prose:

- `createCustomer(church)` takes the legal name, CNPJ/CPF, email and address, and returns a provider customer reference that we store per Church per provider.
- `createCharge({customerRef, invoiceId, amount, currency, dueDate, method})` takes a method of `pix | boleto | card | pix_automatic | payer_choice`. It returns a charge reference plus what the payer needs (a Pix copy-paste code or QR, a boleto line and PDF URL, a hosted invoice URL). Our `invoiceId` goes into the provider's external reference, so it is idempotent per Invoice.
- `cancelCharge(chargeRef)` covers bills we void.
- `startRecurringPixAuthorization({customerRef, firstChargeOrNone, floorAmount, retryAllowed})` returns a QR code or link and an authorization reference. It is a separate operation from creating a charge, because the authorization outlives any single bill.
- `storeCard({customerRef, token})` stores a card and returns a payment-method reference. Card data never touches our servers: tokenize client-side or use the provider's hosted page.
- `requestRetry(chargeRef, date)` is used only for Pix Automático post-due retries, and is optional per provider.
- `parseWebhook(headers, rawBody)` verifies authenticity (HMAC, or token plus a re-fetch) and returns a normalized `PaymentEvent`. The events are: `charge.paid`, `charge.failed`, `charge.overdue`, `charge.refunded`, `charge.chargeback`, `authorization.active`, `authorization.revoked`, `authorization.expired`. Each event carries the provider event ID for deduplication, our `invoiceId`, the amount, the net amount and a timestamp.
- `getCharge(chargeRef)` re-reads state. It serves webhook re-validation and a daily reconciliation job that catches events lost when a webhook queue pauses (Asaas drops events after 14 days).

**NFS-e is a separate seam** (`issueServiceInvoice(invoice, taker)`, then `invoiceIssued`/`invoiceFailed` events). At launch the Asaas adapter implements it. If we move payments to Stripe, or add one for another country, the fiscal adapter becomes Focus NFe or NFE.io without touching payments. Countries outside Brazil do not need NFS-e at all.

Things the seam should *not* model yet: split payments, installments, provider subscriptions and plans, refunds beyond a manual admin action, and multi-provider routing per Church. Add them when a real case shows up.

## 13. Open uncertainties

1. Stripe Pix Automático availability and pricing for a **Brazil-domiciled** account; an older snippet said it is not available. Confirm with Stripe sales.
2. Which banks have a BCB exemption from Pix Automático for **PJ payers**, and how common that is among churches' banks. No public list was found.
3. Whether Asaas Pix Automático costs the same as standard Pix (the blog says yes; the price page is silent), and whether Asaas retries cards automatically.
4. Our CNPJ age, given Asaas's 6-month minimum for Pix Automático.
5. Our municipality's NFS-e path (national Emissor or a municipal system feeding ADN), ISS withholding by church takers, and the effect of Ato Conjunto RFB/CGIBS 7/2026 on IBS/CBS fields. These need an accountant.
6. Iugu native NFS-e (not found), current Iugu and Pagar.me price tables, and Mercado Pago online fees (pages failed to load or render).
7. Webhook signing for Pagar.me, Iugu and Efí, and webhook retry policies for Mercado Pago, Iugu and Efí, which were not checked.
