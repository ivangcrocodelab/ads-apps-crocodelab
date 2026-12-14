import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = ts.transpileModule(
  readFileSync("app/services/products.server.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;

function setup() {
  const state = {
    records: [
      { id: "ad", productId: "product", active: true, verifiedAt: new Date() },
    ],
    calls: 0,
    shopReads: 0,
    fail: false,
    blocked: false,
    queries: [],
    updates: [],
    products: [],
  };
  const db = {
    productAd: {
      findMany: async (query) => {
        state.queries.push(query);
        return state.records.map((record) => ({ ...record }));
      },
      updateMany: async ({ where, data }) => {
        state.updates.push({ where, data });
        const conditions = where.OR ?? [where];
        for (const record of state.records) {
          if (
            !conditions.some(
              (condition) =>
                condition.id === record.id &&
                condition.revision === record.revision,
            )
          )
            continue;
          const revision = data.revision?.increment
            ? (record.revision ?? 0) + data.revision.increment
            : record.revision;
          Object.assign(record, data, { revision });
        }
      },
    },
    $transaction: async (callback) => callback(db),
  };
  const dependencies = {
    "../db.server": { default: db },
    "../shopify.server": {
      unauthenticated: {
        admin: async () => {
          state.calls++;
          if (state.gate) await state.gate;
          if (state.fail) throw new Error("offline");
          state.beforeResponse?.();
          return {
            admin: {
              graphql: async () =>
                Response.json({ data: { nodes: state.products } }),
            },
          };
        },
      },
    },
    "./locks.server": { lockShops: async () => {} },
    "./shops.server": {
      getInstalledShop: async () => {
        state.shopReads++;
        return { id: "shop", blocked: state.blocked };
      },
    },
    "./diagnostics.server": { reportError: () => {} },
  };
  const exports = {};
  vm.runInNewContext(source, {
    exports,
    require: (id) => {
      assert.ok(dependencies[id], `Unexpected import: ${id}`);
      return dependencies[id];
    },
    URL,
    Date,
  });
  return { state, ...exports };
}

test("fresh checks avoid Shopify API on loads and scope clicks to their product", async () => {
  const { state, ensureProductsFresh } = setup();
  assert.equal(await ensureProductsFresh("store"), true);
  assert.equal(await ensureProductsFresh("store", "ad"), true);
  assert.equal(state.calls, 0);
  assert.equal(state.queries[1].where.id, "ad");
});

test("stale, invalidated and inactive products require verification", async () => {
  for (const data of [
    { verifiedAt: new Date(Date.now() - 21000) },
    { verifiedAt: null },
    { active: false },
  ]) {
    const { state, ensureProductsFresh } = setup();
    Object.assign(state.records[0], data);
    await ensureProductsFresh("store");
    assert.equal(state.calls, 1);
  }
});

test("concurrent refreshes share API work; failed checks invalidate and can retry", async () => {
  const { state, refreshProducts } = setup();
  let release;
  state.gate = new Promise((resolve) => {
    release = resolve;
  });
  state.fail = true;
  const requests = [refreshProducts("store"), refreshProducts("store")];
  release();
  assert.deepEqual(await Promise.all(requests), [false, false]);
  assert.equal(state.calls, 1);
  assert.equal(state.records[0].active, false);
  assert.equal(state.records[0].verifiedAt, null);
  state.fail = false;
  assert.equal(await refreshProducts("store"), true);
  assert.equal(state.calls, 2);
});

test("blocked stores cannot reuse a fresh verification", async () => {
  const { state, ensureProductsFresh } = setup();
  state.blocked = true;
  assert.equal(await ensureProductsFresh("store"), false);
  assert.equal(state.calls, 0);
});

test("stale storefront refresh reads its shop and selected products only once", async () => {
  const { state, ensureProductsFresh } = setup();
  state.records[0].verifiedAt = null;
  await ensureProductsFresh("store");
  assert.equal(state.calls, 1);
  assert.equal(state.shopReads, 1);
  assert.equal(state.queries.length, 1);
  assert.equal(state.queries[0].where.id, undefined);
});

test("scoped stale click still refreshes the full catalogue for domain-level sharing", async () => {
  const { state, ensureProductsFresh } = setup();
  state.records[0].verifiedAt = null;
  await ensureProductsFresh("store", "ad");
  assert.equal(state.calls, 1);
  assert.equal(state.queries[0].where.id, "ad");
  assert.equal(state.queries[1].where.id, undefined);
});

test("storefront snapshots still share an in-flight manual refresh", async () => {
  const { state, ensureProductsFresh, refreshProducts } = setup();
  state.records[0].verifiedAt = null;
  let release;
  state.gate = new Promise((resolve) => {
    release = resolve;
  });
  const requests = [ensureProductsFresh("store"), refreshProducts("store")];
  release();
  assert.deepEqual(await Promise.all(requests), [true, true]);
  assert.equal(state.calls, 1);
});

test("snapshot refresh batches writes without undoing a concurrent webhook", async () => {
  const { state, ensureProductsFresh } = setup();
  state.records = Array.from({ length: 10 }, (_, index) => ({
    id: `ad-${index}`,
    productId: `product-${index}`,
    revision: 0,
    title: "Product",
    productUrl: "https://store.example/products/item",
    imageUrl: "https://cdn.shopify.com/item.jpg",
    active: true,
    verifiedAt: null,
  }));
  state.products = state.records.map((record) => ({
    id: record.productId,
    title: record.title,
    status: "ACTIVE",
    onlineStoreUrl: record.productUrl,
    featuredMedia: { preview: { image: { url: record.imageUrl } } },
    variants: { nodes: [{ availableForSale: true }] },
  }));
  state.beforeResponse = () =>
    Object.assign(state.records[0], { revision: 1, active: false });
  await ensureProductsFresh("store");
  assert.equal(state.updates.length, 1);
  assert.equal(state.records[0].active, false);
  assert.equal(state.records[0].verifiedAt, null);
  assert.equal(state.records[1].active, true);
  assert.ok(state.records[1].verifiedAt instanceof Date);
  assert.equal(state.records[1].revision, 0);
});
