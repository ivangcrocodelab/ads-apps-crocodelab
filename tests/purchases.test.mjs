import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

function moduleAt(path, dependencies, globals = {}) {
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, "utf8"), {
      fileName: path,
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React },
    }).outputText,
    {
      exports,
      ...globals,
      require: (id) => {
        assert.ok(id in dependencies, `Unexpected import: ${id}`);
        return dependencies[id];
      },
    },
  );
  return exports;
}
const policy = moduleAt("app/credit-policy.ts", {});

test("Buy credits opens the Shopify approval once without a fetcher 401", async () => {
  const confirmationUrl = "https://admin.shopify.com/store/example/charges/123";
  const opened = [];
  const ref = { current: null };
  const fetcher = {};
  const route = moduleAt(
    "app/routes/app.credits.tsx",
    {
      react: { useRef: () => ref, useEffect: (run) => run() },
      "react-router": {
        useLoaderData: () => null,
        useFetcher: () => fetcher,
        useRevalidator: () => ({ state: "idle" }),
      },
      "../db.server": {},
      "../credit-policy": policy,
      "../services/merchant.server": {
        merchantContext: async () => ({
          session: { shop: "example.myshopify.com" },
          redirect: () => { throw new Response(null, { status: 401 }); },
        }),
      },
      "../services/purchases.server": {
        createCreditPurchase: async () => confirmationUrl,
      },
    },
    {
      Response,
      React: { createElement: () => null },
      window: { open: (...args) => opened.push(args) },
    },
  );
  const submit = (handle) => route.action({
    request: new Request("https://example.com/app/credits", {
      method: "POST",
      body: new URLSearchParams({ handle }),
    }),
  });
  fetcher.data = await submit("free");
  route.default();
  assert.equal(opened.length, 0);
  fetcher.data = await submit("based");
  assert.equal(fetcher.data.confirmationUrl, confirmationUrl);
  route.default();
  route.default();
  assert.deepEqual(opened, [[confirmationUrl, "_top"]]);
});

test("Buy credits handles missing Prisma model and table without exposing payment data", async () => {
  const logs = [];
  const db = { creditAccount: { findUnique: async () => ({ balance: 200 }) } };
  const route = moduleAt(
    "app/routes/app.credits.tsx",
    {
      react: {},
      "react-router": {},
      "../db.server": { default: db },
      "../credit-policy": policy,
      "../services/merchant.server": {
        merchantContext: async () => ({ shop: { id: "shop-1", blocked: false } }),
      },
      "../services/purchases.server": {},
    },
    { URL, Response, process: { env: {} }, console: { error: (...args) => logs.push(args) } },
  );
  const load = () => route.loader({ request: new Request("https://example.com/app/credits") });
  assert.equal(await load(), null);
  db.creditPurchase = {
    findMany: async () => {
      throw Object.assign(new Error("private details"), { code: "P2021" });
    },
  };
  assert.equal(await load(), null);
  assert.deepEqual(logs, [
    ["Buy credits load failed", "Prisma Client missing CreditPurchase"],
    ["Buy credits load failed", "P2021"],
  ]);
  db.creditPurchase.findMany = async () => [];
  assert.equal((await load()).balance, 200);
});

function fixture(shopifyTest) {
  const shop = { id: "shop-1", blocked: false, uninstalledAt: null };
  const records = [];
  const operations = [];
  let balance = 200;
  const db = {
    shop: { findUnique: async () => shop },
    creditPurchase: {
      create: async ({ data }) => {
        const row = {
          status: "PENDING",
          creditedAt: null,
          chargeId: null,
          ...data,
        };
        records.push(row);
        return row;
      },
      findUnique: async ({ where }) =>
        records.find((r) => r.name === where.name),
      update: async ({ where, data }) =>
        Object.assign(
          records.find((r) => r.id === where.id),
          data,
        ),
    },
    creditOperation: {
      create: async ({ data }) => {
        assert.ok(
          !operations.some((o) => o.idempotencyKey === data.idempotencyKey),
        );
        operations.push(data);
      },
    },
    creditAccount: {
      update: async ({ data }) => {
        balance += data.balance.increment;
      },
    },
    $transaction: async (run) => run(db),
  };
  const env = {
    SHOPIFY_APP_URL: "https://app.example",
    SHOPIFY_API_KEY: "test-key",
    SHOPIFY_BILLING_TEST: "false",
  };
  const service = moduleAt(
    "app/services/purchases.server.ts",
    {
      "node:crypto": { randomUUID },
      "../db.server": { default: db },
      "../credit-policy": policy,
      "./shops.server": { getInstalledShop: async () => shop },
      "./locks.server": { lockShops: async () => {} },
    },
    { process: { env }, URL },
  );
  const calls = [];
  let verified;
  const admin = {
    graphql: async (query, { variables }) => {
      calls.push({ query, variables });
      if (query === service.CREATE_PURCHASE) {
        return Response.json({
          data: {
            appPurchaseOneTimeCreate: {
              appPurchaseOneTime: {
                test: shopifyTest ?? variables.test,
                id: `gid://shopify/AppPurchaseOneTime/${calls.length}`,
              },
              confirmationUrl: "https://admin.shopify.com/confirm",
              userErrors: [],
            },
          },
        });
      }
      return Response.json({ data: { node: verified } });
    },
  };
  const approve = (row, changes = {}) => ({
    id: row.chargeId,
    name: row.name,
    test: row.test,
    price: { amount: row.price, currencyCode: "USD" },
    status: "ACTIVE",
    ...changes,
  });
  return {
    db,
    service,
    shop,
    records,
    operations,
    env,
    admin,
    calls,
    approve,
    get balance() {
      return balance;
    },
    set verified(value) {
      verified = value;
    },
  };
}

test("one-time webhook reconciles the Shopify ID even when the merchant closes the approval page", async () => {
  const f = fixture(true);
  await f.service.createCreditPurchase(f.admin, "shop", "based");
  const row = f.records[0];
  const event = {
    topic: "APP_PURCHASES_ONE_TIME_UPDATE",
    shop: "example.myshopify.com",
    admin: f.admin,
    payload: {
      app_purchase_one_time: {
        admin_graphql_api_id: row.chargeId,
        admin_graphql_api_shop_id: f.shop.id,
        name: row.name,
        status: "ACTIVE",
      },
    },
  };
  const webhook = moduleAt("app/routes/webhooks.app.purchases.tsx", {
    "../shopify.server": { authenticate: { webhook: async () => event } },
    "../db.server": { default: f.db },
    "../services/purchases.server": f.service,
  }, { Response });
  const deliver = () => webhook.action({
    request: new Request("https://example.com/webhooks/app/purchases", { method: "POST" }),
  });
  // The event alone cannot award credits. Shopify's authenticated read wins.
  f.verified = f.approve(row, { status: "PENDING" });
  assert.equal((await deliver()).status, 200);
  assert.equal(f.calls.at(-1).variables.id, row.chargeId);
  assert.equal(f.balance, 200);
  f.verified = f.approve(row);
  assert.equal((await deliver()).status, 200);
  assert.equal((await deliver()).status, 200);
  assert.equal(f.balance, 1200);
  assert.equal(f.operations.length, 1);
});

test("exact handles and fixed one-time prices", () => {
  assert.equal(policy.CREDIT_PLANS.free.credits, 200);
  assert.equal(policy.paidCreditPlan("based").price, "9.99");
  assert.equal(policy.paidCreditPlan("advanced").credits, 3000);
  for (const handle of ["free", "basic", "advansed", "__proto__", null]) {
    assert.equal(policy.paidCreditPlan(handle), null);
  }
});

test("repeat purchases add credits; retries never grant twice", async () => {
  const f = fixture();
  for (const handle of ["based", "advanced", "based"]) {
    await f.service.createCreditPurchase(f.admin, "shop", handle);
    const row = f.records.at(-1);
    const variables = f.calls.at(-1).variables;
    assert.equal(variables.price.amount, handle === "based" ? "9.99" : "24.99");
    assert.equal(variables.price.currencyCode, "USD");
    assert.equal(variables.test, false);
    assert.equal(
      new URL(variables.returnUrl).origin,
      "https://admin.shopify.com",
    );
    assert.equal(
      new URL(variables.returnUrl).pathname,
      "/store/shop/apps/test-key/app/credits",
    );
    assert.equal(
      new URL(variables.returnUrl).searchParams.get("purchase"),
      row.id,
    );
    f.verified = f.approve(row);
    await f.service.syncCreditPurchase(f.admin, f.shop.id, row.chargeId);
    await f.service.syncCreditPurchase(f.admin, f.shop.id, row.chargeId);
  }
  assert.equal(f.balance, 5200);
  assert.equal(f.operations.length, 3);
});

for (const status of ["PENDING", "DECLINED", "EXPIRED"]) {
  test(`${status} does not grant credits`, async () => {
    const f = fixture();
    await f.service.createCreditPurchase(f.admin, "shop", "based");
    await f.service.applyVerifiedPurchase(
      f.shop.id,
      f.approve(f.records[0], { status }),
    );
    assert.equal(f.balance, 200);
    assert.equal(f.operations.length, 0);
  });
}

test("decline survives stale events and reinstall requires fresh approval", async () => {
  const f = fixture(true);
  await f.service.createCreditPurchase(f.admin, "shop", "based");
  const first = f.records[0];
  await f.service.applyVerifiedPurchase(f.shop.id, f.approve(first, { status: "DECLINED" }));
  await f.service.applyVerifiedPurchase(f.shop.id, f.approve(first, { status: "PENDING" }));
  assert.equal(first.status, "DECLINED");
  f.shop.uninstalledAt = new Date();
  assert.equal(await f.service.applyVerifiedPurchase(f.shop.id, f.approve(first)), null);
  f.shop.uninstalledAt = null;
  await f.service.createCreditPurchase(f.admin, "shop", "based");
  const next = f.records[1];
  assert.notEqual(first.chargeId, next.chargeId);
  assert.equal(f.balance, 200);
  f.verified = f.approve(next);
  await assert.rejects(f.service.syncCreditPurchase(f.admin, f.shop.id, first.chargeId));
  assert.equal(f.balance, 200);
  await f.service.syncCreditPurchase(f.admin, f.shop.id, next.chargeId);
  assert.equal(f.balance, 1200);
});

test("mismatched price, currency, charge and missing test flag fail closed", async () => {
  const f = fixture();
  await f.service.createCreditPurchase(f.admin, "shop", "based");
  for (const changes of [
    { price: { amount: "0.01", currencyCode: "USD" } },
    { price: { amount: "9.99", currencyCode: "EUR" } },
    { id: "gid://shopify/AppPurchaseOneTime/999" },
    { test: undefined },
    { status: "ACCEPTED" },
  ])
    await assert.rejects(
      f.service.applyVerifiedPurchase(
        f.shop.id,
        f.approve(f.records[0], changes),
      ),
    );
  assert.equal(f.balance, 200);
});

test("Shopify test charge on a development store settles once after returning", async () => {
  const f = fixture(true);
  await f.service.createCreditPurchase(f.admin, "shop", "based");
  assert.equal(f.calls[0].variables.test, false);
  assert.match(f.calls[0].query, /appPurchaseOneTime\s*\{\s*id\s+test/);
  const row = f.records[0];
  assert.equal(row.test, true);
  f.db.creditPurchase.findMany = async ({ where }) =>
    f.records.filter((r) => !where.status || r.status === where.status);
  f.db.creditAccount.findUnique = async () => ({ balance: f.balance });
  const route = moduleAt("app/routes/app.credits.tsx", {
    react: {}, "react-router": {},
    "../db.server": { default: f.db },
    "../credit-policy": policy,
    "../services/merchant.server": { merchantContext: async () => f },
    "../services/purchases.server": f.service,
  }, { URL, Response, process: { env: f.env } });
  const load = () => route.loader({ request: new Request(f.calls[0].variables.returnUrl) });
  const failed = await load();
  assert.equal(failed.verificationError, true);
  assert.equal(failed.purchases[0].confirmationUrl, null);
  f.verified = f.approve(row, { status: "PENDING" });
  assert.equal((await load()).retryId, row.id);
  f.verified = f.approve(row);
  const settled = await load();
  assert.equal(settled.balance, 1200);
  assert.equal(settled.retryId, null);
  assert.equal(settled.verificationError, false);
  await f.service.syncCreditPurchase(f.admin, f.shop.id, row.chargeId);
  assert.equal(f.balance, 1200);
});

test("legacy test flag repair requires bound ID and never converts test to live", async () => {
  const f = fixture();
  await f.service.createCreditPurchase(f.admin, "shop", "based");
  const row = f.records[0];
  const verified = f.approve(row, { test: true });
  row.chargeId = null;
  await assert.rejects(f.service.applyVerifiedPurchase(f.shop.id, verified));
  row.chargeId = verified.id;
  await f.service.applyVerifiedPurchase(f.shop.id, verified);
  assert.equal(row.test, true);
  assert.equal(f.balance, 1200);
  const live = fixture(false);
  live.env.SHOPIFY_BILLING_TEST = "true";
  await assert.rejects(live.service.createCreditPurchase(live.admin, "shop", "based"));
});

test("another store, unknown purchase and uninstalled store cannot receive credits", async () => {
  const f = fixture();
  await f.service.createCreditPurchase(f.admin, "shop", "based");
  assert.equal(
    await f.service.applyVerifiedPurchase("shop-2", f.approve(f.records[0])),
    null,
  );
  assert.equal(
    await f.service.applyVerifiedPurchase(
      f.shop.id,
      f.approve(f.records[0], { name: "unknown" }),
    ),
    null,
  );
  f.shop.uninstalledAt = new Date();
  assert.equal(
    await f.service.applyVerifiedPurchase(f.shop.id, f.approve(f.records[0])),
    null,
  );
  assert.equal(f.balance, 200);
});

test("test purchases require server configuration; free and blocked purchases are rejected", async () => {
  const f = fixture();
  await assert.rejects(f.service.createCreditPurchase(f.admin, "shop", "free"));
  f.shop.blocked = true;
  await assert.rejects(
    f.service.createCreditPurchase(f.admin, "shop", "based"),
  );
  assert.equal(f.calls.length, 0);
  f.shop.blocked = false;
  f.env.SHOPIFY_BILLING_TEST = "true";
  await f.service.createCreditPurchase(f.admin, "shop", "advanced");
  assert.equal(f.calls[0].variables.test, true);
});

test("Shopify errors and missing verification never award credits", async () => {
  const f = fixture();
  const admin = {
    graphql: async () =>
      Response.json({ errors: [{ message: "unavailable" }] }),
  };
  await assert.rejects(f.service.createCreditPurchase(admin, "shop", "based"));
  await assert.rejects(
    f.service.syncCreditPurchase(
      admin,
      f.shop.id,
      "gid://shopify/AppPurchaseOneTime/1",
    ),
  );
  await assert.rejects(
    f.service.syncCreditPurchase(f.admin, f.shop.id, "forged-id"),
  );
  assert.equal(f.balance, 200);
});

test("webhook can bind a charge before the creation response is saved", async () => {
  const f = fixture();
  await f.service.createCreditPurchase(f.admin, "shop", "based");
  const verified = f.approve(f.records[0]);
  f.records[0].chargeId = null;
  await f.service.applyVerifiedPurchase(f.shop.id, verified);
  await f.service.applyVerifiedPurchase(f.shop.id, verified);
  assert.equal(f.balance, 1200);
  assert.equal(f.records[0].chargeId, verified.id);
});
