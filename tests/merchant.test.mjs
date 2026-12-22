import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = ts.transpileModule(
  readFileSync("app/services/merchant.server.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;
const dashboard = ts.transpileModule(
  readFileSync("app/routes/app._index.tsx", "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  },
).outputText;

const domain = "review.myshopify.com";
const profile = {
  id: "gid://shopify/Shop/1",
  name: "Review",
  myshopifyDomain: domain,
};

function fixture(initial, verified = profile) {
  let shop = initial;
  const calls = [];
  const context = {
    session: { shop: domain },
    admin: {
      graphql: async () => {
        calls.push("verify");
        return Response.json({ data: { shop: verified } });
      },
    },
  };
  const dependencies = {
    "../shopify.server": { authenticate: { admin: async () => context } },
    "../db.server": { default: { shop: { findUnique: async () => shop } } },
    "./shops.server": {
      registerInstallation: async (data) => {
        calls.push("register");
        assert.deepEqual(
          { ...data },
          { id: profile.id, domain, name: profile.name },
        );
        shop = {
          ...data,
          uninstalledAt: null,
          updatedAt: new Date(),
          account: { balance: 42 },
        };
        return shop;
      },
      getInstalledShop: async () => {
        if (!shop || shop.uninstalledAt)
          throw new Response(null, { status: 403 });
        return shop;
      },
    },
  };
  const exports = {};
  vm.runInNewContext(source, {
    exports,
    Response,
    require: (id) => dependencies[id],
  });
  const open = () =>
    exports.merchantContext(new Request("https://example.test/app"));
  return { calls, context, open, merchant: exports };
}

const removed = { id: profile.id, uninstalledAt: new Date() };
for (const [scenario, initial] of [
  ["reinstall", removed],
  ["missing profile", null],
]) {
  test(`${scenario} opens on the first request and stays open on re-entry`, async () => {
    const { open, context, calls } = fixture(initial);
    for (const result of [await open(), await open()]) {
      assert.equal(result.session, context.session);
      assert.equal(result.shop.uninstalledAt, null);
      assert.equal(result.shop.id, profile.id);
    }
    assert.deepEqual(calls, ["verify", "register"]);
  });
}

test("first embedded dashboard renders the verified installation without a second guard", async () => {
  const { merchant, calls } = fixture(removed);
  const exports = {};
  const deps = {
    "../services/merchant.server": merchant,
    "../services/shops.server": {
      NICHES: [],
      getInstalledShop: async () => {
        throw new Response(null, { status: 403 });
      },
    },
    "../services/setup.server": { setupStatus: async () => [] },
    "../services/statistics.server": { statistics: async (id) => ({ id }) },
  };
  vm.runInNewContext(dashboard, { exports, require: (id) => deps[id] ?? {} });
  const result = await exports.loader({
    request: new Request("https://example.test/app?embedded=1&shop=" + domain),
  });
  assert.equal(result.shop.account.balance, 42);
  assert.equal(result.stats.id, profile.id);
  assert.deepEqual(calls, ["verify", "register"]);
});

for (const verified of [
  null,
  { ...profile, myshopifyDomain: "other.myshopify.com" },
  { ...profile, id: "gid://shopify/Shop/2" },
]) {
  test(`reinstall requires a matching Shopify profile: ${JSON.stringify(verified)}`, async () => {
    const { open, calls } = fixture(removed, verified);
    await assert.rejects(open(), (error) => error.status === 503);
    assert.deepEqual(calls, ["verify"]);
  });
}
