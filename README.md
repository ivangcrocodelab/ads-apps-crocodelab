# CRO Add customers

An embedded Shopify app for exchanging product advertising between stores. Merchants can promote their own products, display approved partners' products on their storefront, or enable both roles independently.

The project uses React Router 7, React 19, TypeScript, Shopify App Bridge and Polaris web components, with Prisma 6 and PostgreSQL for sessions and application data. A Liquid theme app extension renders the storefront advertising block.

## Features

- Independent advertiser and publisher roles, with niche and category preferences.
- Partner discovery, invitation links and connection codes.
- Directional partner permissions: both stores must approve each advertising direction. Approving one direction does not enable the reverse direction.
- Selection of up to 10 products for advertising, with product availability checks.
- A **CRO Add customers** theme app block that displays up to three eligible partner products, with rotating partners and products and automatic offer renewal.
- Click-based credits: an accepted click costs the advertiser 10 credits, rewards the publisher 8 credits and removes 2 credits from circulation. Stores receive 200 one-time welcome credits (20 incoming clicks); advertising pauses below 10 credits. Publishing can continue at any balance.
- Balance history (the latest 50 operations), earned/spent credits, block loads, incoming/outgoing clicks and setup diagnostics.
- One-time credit purchases through Shopify Billing API, with a **Buy credits** page.
- An operator console for blocking stores, hiding ads and granting promotional credits with a required reason.
- Product update/delete, uninstall, scope-update and privacy compliance webhook handlers.

The 202612170001_credit_ratio migration converts existing balances and historical ledger amounts to the new denomination by multiplying them by 10. Historical click counts stay unchanged; the 10:8 ratio applies only to new clicks. Stop app and maintenance processes before applying the migration, then start the updated app so old accounting cannot write during the conversion.

Advertising credits are internal units sold as one-time packages through Shopify Billing API. The app does not implement order tracking, customer profiles or tracking pixels.

## Project status

The core application is implemented. Release work is paused; full acceptance testing across multiple real stores and visual verification of the merchant dashboard remain incomplete. Production deployment, Docker and restore verification, and App Store review materials are deferred. The included Dockerfile is not evidence of a verified production deployment.

## Requirements

- Node.js 22.12 or later and npm.
- Shopify CLI available on your PATH.
- Access to a Shopify app and a development store; use two development stores to test partner advertising end to end.
- A running PostgreSQL database.

On Windows, use `npm.cmd` instead of `npm` if PowerShell blocks `npm.ps1`. Changing the system execution policy is unnecessary.

## Local development

1. Install dependencies:

   ```sh
   npm ci
   ```

2. Copy [.env.example](.env.example) to `.env`. Set `DATABASE_URL`, `OPERATOR_USER`, and independent random values of at least 32 characters for `CLICK_TOKEN_SECRET`, `BONUS_RETENTION_SECRET` and `OPERATOR_PASSWORD`. Keep secrets out of version control and retain the same bonus secret across reinstalls.

3. Generate Prisma Client and apply database migrations:

   ```sh
   npm run setup
   ```

4. The checked-in `shopify.app.toml` is already linked to the owner's app. To work with a different app, link your own configuration:

   ```sh
   npm run config:link
   ```

5. Start development, replacing the example domain with your development store:

   ```sh
   npm run dev -- --store your-store.myshopify.com
   ```

6. Open the app using the link provided by Shopify CLI.

The development startup runs `scripts/prepare-prisma.mjs` and applies migrations before starting React Router. Shopify CLI supplies the Shopify credentials and app URL to its development process. Separate server or maintenance processes need their own environment configuration.

The checked-in application and callback URLs use `https://ads.apps.crocodelab.com`. Automatic development URL updates remain enabled for Shopify CLI development.

### Testing with two stores

Keep two `shopify app dev` processes running, one per development store. Development URL updates are isolated to the selected store; an expired tunnel for the other store can cause HTTP 500 responses at `/apps/partner-ads/ads`. See Shopify's [local testing documentation](https://shopify.dev/docs/apps/build/cli-for-apps/test-apps-locally).

Start the first process normally. In a second PowerShell terminal, use a different store and separate free ports for GraphiQL and the theme extension:

```powershell
npm.cmd run dev -- --store second-store.myshopify.com --theme-app-extension-port 9495 --graphiql-port 3459
```

Enter the storefront password when prompted by the CLI. Startup automatically reuses Prisma Client when its generated schema and version match, without overwriting the DLL used by the first server. Schema comparison ignores CRLF/LF differences. The optional `SHOPIFY_REUSE_PRISMA_CLIENT=1` flag enforces reuse and fails if the client is missing or outdated. On Windows, avoid regenerating Prisma Client while a server is using it. After changing the schema or Prisma version, stop both processes, run `npm.cmd run setup`, and restart them.

### Form submissions behind a proxy

`react-router.config.ts` derives `allowedActionOrigins` from the host (including
any port) in `SHOPIFY_APP_URL`, falling back to `HOST`. This allows form actions
through the configured public tunnel when the server receives a local HTTP URL.
Each development process uses its own public host; no wildcard hosts are added.
If saving settings returns `400 Bad Request`, check the process's public URL
and restart it after correcting the environment.

For production, supply `SHOPIFY_APP_URL` when building as well as when running
the app: React Router includes this configuration in the server build. Rebuild
when the public host changes.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string for application data and Shopify sessions. |
| `SHOPIFY_API_KEY` | Shopify app client ID; supplied to the development process by Shopify CLI. |
| `SHOPIFY_API_SECRET` | Shopify app secret; supplied to the development process by Shopify CLI. |
| `SHOPIFY_APP_URL` | Public application URL; also supplies the allowed action host at development startup/build time. |
| `HOST` | Legacy fallback for the public URL in React Router/Vite configuration; prefer `SHOPIFY_APP_URL`. |
| `SCOPES` | Configured scopes: `read_products,write_app_proxy`. |
| `CLICK_TOKEN_SECRET` | Secret used to protect click tokens; at least 32 characters. |
| `BONUS_RETENTION_SECRET` | Secret used to recognize previous welcome-credit grants across reinstalls; at least 32 characters. Keep it stable. |
| `OPERATOR_USER` | HTTP Basic username for `/operator`. |
| `OPERATOR_PASSWORD` | Operator password; at least 32 characters. |
| `SHOPIFY_APP_STORE_URL` | Optional HTTPS listing URL on `apps.shopify.com` (including the app's listing path), used for installation from invitation pages. Set it in the server environment after publication and restart the app. Until then, invitations show that installation is not available yet. |
| `SHOPIFY_BILLING_TEST` | Set to `true` only in development/staging for simulated purchases. Default: `false`. |
| `SHOPIFY_REUSE_PRISMA_CLIENT` | Set to `1` to reuse a compatible generated Prisma Client for a second development process. |
| `TEST_DATABASE_URL` | Dedicated, migrated PostgreSQL database for integration tests. |

## Merchant workflow

Partner invitation links always use `https://ads.apps.crocodelab.com`, independently
of the development tunnel in `SHOPIFY_APP_URL`. That host must serve this app and
use the database containing the invitation. Invitations expire after seven days;
changing the hostname does not transfer invitations between databases or renew them.
The invitation page displays the inviting store's current name and the invitation
code. Once `SHOPIFY_APP_STORE_URL` is configured, it also links to the published
listing in a new tab; after installation, the merchant returns to copy the code
into **Partners → Invitation code**. It does not automatically connect stores or
grant advertising permissions.

1. In **Home**, choose a primary niche and enable the advertiser role, publisher role, or both.
2. In **My products**, select and verify the products you want to advertise.
3. In **Partners**, choose publisher categories and approve stores that may display your products. Use the directory or invitations to connect with partners.
4. In **Placement on my store**, choose advertiser categories and approve stores whose products may appear on your storefront.
5. As a publisher, open **Placement on my store** and use **Add CRO Add customers block** to preview the block on the live theme's home page. Move the section and save the theme. Use **Open Theme Editor** to edit an existing block or install it on other templates that support app blocks. The page includes installation and troubleshooting instructions.
6. Use **Balance and statistics** to review credits and activity, and **Buy credits** to purchase a credit package.

The theme block's **App proxy path** defaults to `/apps/partner-ads`. Change it
only if the app proxy URL has been changed in Shopify.

Each advertising direction requires compatible categories, enabled roles and mutual permissions. The advertiser also needs a positive balance and eligible products.

The storefront block requires both marketing and analytics permission through Shopify's Customer Privacy API. It stays hidden when permission is unavailable, no eligible products exist, or loading fails. Offers and clicks reuse successful product checks for up to 20 seconds; older or webhook-invalidated records require an API refresh. Concurrent refreshes for one store share the same in-flight request within a server process. Eligibility is still checked in the transaction with a maximum verification age of 30 seconds.

When a storefront check needs a refresh, it reuses the shop and selected-product
snapshot it just read, avoiding duplicate database reads before the Shopify API
request. Revision guards and transactional eligibility checks still apply.

For slow block loads, inspect the `/apps/partner-ads/ads?consent=1` response's
`Server-Timing` header. `auth` measures app-proxy authentication; `ads` is the
total ad-service time. Its sub-stages are `ad_setup` (publisher, quota, load record
and candidate selection), `product_refresh` (freshness checks, Shopify calls and
refresh writes), and `ad_issue` (locked eligibility checks and token issuance).
Sub-stage durations accumulate across partners and are already included in
`ads`; do not add them to that total. Compare these with the browser's request
duration to distinguish backend work from proxy/network delay. Time before the
request (page scripts and consent API) and image loading require the browser's
network timeline. No live-store latency improvement is implied by unit tests.

Invitation pages use `SHOPIFY_APP_STORE_URL` for new installations. Without that setting, they show a connection code for stores that already have the app, but do not offer a new installation.

## App pricing

The exact package handles are `free`, `based` and `advanced` (defined in `app/credit-policy.ts`). Free grants 200 welcome credits. A reinstall after the welcome record expires can receive a new grant. Based adds 1,000 credits for US$9.99 and Advanced adds 3,000 credits for US$24.99. Each paid package is a repeatable, one-time purchase that adds to the current balance, with no recurring charge or credit refill.

Shopify App Pricing does not support one-time purchases. Use **Manual Pricing / Billing API** for this app in the Partner Dashboard; the dashboard's managed plan handles do not create or fulfill these purchases. The code preserves the same handles as local package identifiers. The old subscription gate and Partner API configuration are no longer used. Existing subscriptions, if any, are not cancelled by this code change and must be addressed before switching live billing.

Before enabling purchases in production:

1. Apply `prisma migrate deploy` (includes `202612170002_credit_purchases`) and generate the Prisma client as part of the build.
2. Deploy the app and Shopify configuration so `app_purchases_one_time/update` reaches `/webhooks/app/purchases`.
3. Configure the app's `SHOPIFY_API_KEY` and canonical `SHOPIFY_APP_URL`. Approval returns to the embedded **Buy credits** page in Shopify Admin using the API key. Use `SHOPIFY_BILLING_TEST=true` in a separate development/staging environment; keep it `false` in production.
4. On a development store, test approval, decline, repeat purchases, refresh after approval and duplicate webhook delivery. Confirm +1,000/+3,000 exactly once per approved purchase. No live charge is created by deployment.

Purchases are created server-side with fixed USD prices. Store the test flag returned by Shopify, which can mark a development store charge as a test even when the app requests live billing. An older pending record with the requested live flag can be reconciled as a test only for its previously bound charge ID. A requested test must never become a live charge.

Credits require an authenticated Shopify API read with `ACTIVE` status and matching shop, name, charge ID, price and currency. Both the return page and authenticated webhooks use the same transaction, store lock and unique ledger key. The return page retries unresolved payments three times. **Refresh payment status** also retries pending purchases. Store redaction deletes purchase records along with the store.

Before resubmission, verify approval and cancellation on a development store with production billing settings. Refresh and reopen the app, then uninstall and reinstall. Confirm the original grant is never duplicated and each new purchase requires separate approval. Deploy the web server build to the hosting provider for these changes to take effect.

### Admin API IP allowlist

Open **Dev Dashboard → Apps → CRO Add customers → Settings → IP allowlist → Manage**. Verify outbound addresses for the web process and any workers against the hosting provider and Shopify GraphQL/REST logs. Run **Test against recent traffic** for 30 days, investigate unexpected sources, then enable **Enforce IP allowlist** and save. Check the saved switch, the store's app security panel and recent Admin API calls for 403 errors. Add new addresses before hosting changes. Blocking all requests breaks installation, products and payments. See [Shopify IP allowlist](https://shopify.dev/docs/apps/build/dev-dashboard/ip-allowlist).

References: [one-time purchases](https://shopify.dev/docs/apps/launch/billing/manual-pricing/support-one-time-purchases), [Shopify App Pricing limitations](https://shopify.dev/docs/apps/launch/billing/shopify-app-pricing).

Run `npm run test:purchases` for package, verification and replay tests. Set `TEST_DATABASE_URL` to a dedicated migrated test database and run `npm run test:purchases:db` for actual PostgreSQL concurrency and rollback tests.

## Project structure

```text
app/
  components/              Shared merchant UI
  routes/                  Merchant pages, invitations, operator, proxy and webhooks
  services/                Partners, products, credits, ads, statistics and maintenance
  db.server.ts             Prisma client
  routes.ts                Explicit route registration and authenticated nesting
  shopify.server.ts        Shopify authentication and session configuration
extensions/partner-ads/
  blocks/                  Liquid theme app block
  assets/                  Storefront JavaScript and CSS
prisma/                    Database schema and migrations
scripts/                   Prisma preparation, database tests and maintenance build
tests/                     Database integration and storefront tests
react-router.config.ts     Allowed public host for form actions
```

The storefront uses the `/apps/partner-ads` app proxy, mapped to `/proxy` routes. The operator console is available at `/operator` and uses HTTP Basic authentication and CSRF protection.

Product cards link to the same-origin app proxy click handler. Navigation (including keyboard, modifier, middle clicks and opening through the context menu) verifies the offer and completes atomic credit accounting before redirecting to the partner's HTTPS product URL. Rejected requests do not redirect. Reusing a consumed token never transfers another credit. Opening the context menu alone sends no accounting request. Cards request fresh offers before their tokens expire, and expired cards refresh when the visitor returns to the tab. Refresh failures keep the block hidden.

Storefront partner eligibility is loaded with a single SQL join. Token issuance and unchanged product verification use batched writes to reduce database round trips. Shop locks and credit transfers remain transactional. Proxy responses include `Server-Timing` for authentication and ad/click processing. Server logs distinguish click rejection reasons and include safe Prisma error codes (such as `P2028`) without logging tokens, request URLs or exception messages.

## Validation

```sh
npm run typecheck
npm run lint
npm run build
npm run test:storefront
npm run test:products-refresh
npm run test:release
node --test tests/action-origins.test.mjs
```

Database integration tests require a dedicated test database with migrations applied. Set `TEST_DATABASE_URL` to that database, then run:

```sh
npm run test:db
```

The test runner refuses to start without `TEST_DATABASE_URL`. Tests exercise real PostgreSQL transactions and create and remove their own records. Shopify responses are mocked. Coverage includes credit concurrency and duplicate clicks, partner permissions, product limits, access revocation, moderation, welcome credits and reinstalls, deletion, authentication and operator protection.

Storefront tests cover block visibility, privacy consent, safe card rendering,
click navigation, duplicate-click handling, product freshness and timing
diagnostics. Product tests cover refresh reuse, invalidation, concurrency and
selection actions. Release tests cover explicit routes (including the public legal pages),
theme editor links and Prisma configuration compatibility. The action-origin
tests run separately (there is no npm script for them) and check forwarded form
submissions and per-process host configuration. These checks do not replace
browser-based visual checks or acceptance testing on Shopify stores.

### Optional local PostgreSQL helper on Windows

`scripts/local-db.ps1` supports an existing portable PostgreSQL setup under `.cache/postgres`; it does not download or initialize PostgreSQL. Its `Start` action uses `127.0.0.1:15432`. Its `Test` action reads the database URL from the ignored `.cache/postgres/connection.json`, applies migrations and runs the integration tests. Ensure that URL points to a dedicated test database.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/local-db.ps1 Start
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/local-db.ps1 Test
powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/local-db.ps1 Stop
```

## Build and maintenance

`npm run build` checks the generated Prisma Client against the schema and regenerates it when needed before building the web application and maintenance entry point. It does not apply database migrations. Restart the running application and any maintenance workers after updating the client. `npm run start` serves the built web application. `npm run docker-start` applies migrations before starting the server.

`GET /health` checks database connectivity with `SELECT 1`, returning `200 ok`
or `503 unavailable` with caching disabled. The Dockerfile runs the app as the
`node` user on port 3000 and uses this endpoint for its health check. Supply the
public app URL during the image build so the action-origin configuration is
included, and supply database credentials and secrets to the running container.
The checked-in Dockerfile has no build argument for `SHOPIFY_APP_URL`; wire that
public value into the build stage before using it for a production image.

Apply migration 202612230001_redaction before starting the updated server and worker.
Schedule maintenance at least daily. Monitor nonzero exits and redactionFailures.
The worker retries ambiguous shop/redact events, cleans up stores still marked
uninstalled after 3 days, and expires welcome hashes 27 days after uninstall
(25 days from receipt if only the redaction request arrived). Legacy hashes
without dates expire on the first sweep. Existing WELCOME ledger entries still
prevent repeated grants. Reconcile any previously skipped deletion requests
against installation records before rollout.

After building, run maintenance with:

```sh
npm run maintenance
```

Maintenance refreshes selected products for active, unblocked stores and removes expired click tokens, invitations and rate-limit records, plus webhook receipts older than 30 days. Supply the database and Shopify environment variables explicitly; values injected into a running CLI development process are not inherited by a separate maintenance process.

The command prints JSON with `checked` and `failed` counts and exits with a
nonzero status if any store refresh fails. There is no built-in scheduler;
arrange periodic execution separately in the hosting environment.

`npm run deploy` deploys Shopify app configuration and extensions. Hosting the web application and database is a separate step; see Shopify's [hosting deployment guide](https://shopify.dev/docs/apps/launch/deployment/deploy-to-hosting-service).

## Release preparation

The public, unauthenticated legal pages are `/privacy-policy` and `/terms-of-service`.
After deploying the web application, use
`https://ads.apps.crocodelab.com/privacy-policy` and
`https://ads.apps.crocodelab.com/terms-of-service` in the Shopify App Store listing.
Both are linked from the public landing page and app home. The old `/privacy`
address permanently redirects to `/privacy-policy`.
Legal-page links always use the production domain, including when the app is
opened through a development tunnel. The production server must be rebuilt and
restarted after pulling changes. The internal `partner-ads` proxy path and block
identifier are retained so existing store placements keep working.
Provider: KROKOD Sp. z o.o. (Crocode); privacy contact: welcome@crocodelab.com.
Confirm hosting locations, subprocessors, log/backup retention and any applicable
transfer safeguards with the operator before submission; these operational details
cannot be inferred from this repository.

The React Router packages are pinned together at 7.18.7. Prisma and its client
remain together at 6.19.3, avoiding a Prisma 7 migration. Scoped npm overrides
patch `@prisma/config` with `effect` 3.22.6 and `deepmerge-ts` 8.0.2.
`deepmerge-ts` crosses a major version: keep `npm run test:release`, Prisma generation/validation, route type
generation and the production build in upgrade checks. Remove these overrides
when the parent packages adopt fixed versions. Use npm and the checked-in lockfile;
the other package-manager settings do not duplicate these scoped overrides.

`@react-router/fs-routes` was removed: its `minimatch` 9 dependency is vulnerable,
and patched minimatch 11 no longer exports the `makeRe` API it uses. Routes are
registered explicitly in `app/routes.ts`, preserving URLs, IDs and the `/app`
authentication layout. Add future pages there; file names alone no longer
register routes. Development tools still have separate minimatch dependencies.

Run `npm audit --omit=dev` for the production dependency audit. Development-only
advisories need a separate tooling upgrade; a clean production audit does not
mean the full dependency tree is advisory-free. Real-store verification of the
theme editor link and deployed legal-page responses remain release checks.

## Further documentation

- [DECISIONS.md](DECISIONS.md): architecture and implementation tradeoffs.
- [DB_SCHEMA.md](DB_SCHEMA.md): data models and transaction design.
- [app-store-review-requirements.md](app-store-review-requirements.md): App Store review preparation notes.
- [CHANGELOG.md](CHANGELOG.md): upstream Shopify template history, not an application release log.
- [AGENTS.md](AGENTS.md): repository instructions for coding agents, including use of the Shopify AI Toolkit.
