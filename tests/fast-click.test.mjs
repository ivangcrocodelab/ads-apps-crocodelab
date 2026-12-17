import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = ts.transpileModule(
  readFileSync("app/services/ads.server.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;

for (const initialBalance of [9, 10, 20]) {
test(`click accounting at balance ${initialBalance} is atomic and replay-safe`, async () => {
  const now = Date.now();
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const token = {
    nonce: "nonce", advertiserId: "a", publisherId: "b", productAdId: "ad",
    pairId: "pair", pairVersion: 0, productRevision: 0,
    advertiserVersion: 0, publisherVersion: 0,
    createdAt: new Clock(), expiresAt: new Clock(now + 300000), consumedAt: null,
  };
  const balances = { a: initialBalance, b: 20 };
  let operations = 0;
  const db = {
    shop: { findUnique: async () => ({ domain: "advertiser" }) },
    clickToken: {
      findUnique: async () => ({ ...token }),
      update: async ({ data }) => Object.assign(token, data),
    },
    productAd: { findUnique: async () => ({
      active: true, selected: true, hidden: false, verifiedAt: new Clock(),
      revision: 0, productUrl: "https://advertiser.example/products/test",
    }) },
    rateLimit: { upsert: async () => ({ count: 1 }) },
    creditAccount: {
      updateMany: async ({ where, data }) => {
        assert.equal(where.balance.gte, 10);
        assert.equal(data.balance.decrement, 10);
        if (balances.a < where.balance.gte) return { count: 0 };
        balances.a -= data.balance.decrement;
        return { count: 1 };
      },
      update: async ({ data }) => {
        assert.equal(data.balance.increment, 8);
        balances.b += data.balance.increment;
      },
    },
    creditOperation: { create: async () => { operations++; return { id: "op" }; } },
    creditEntry: { createMany: async ({ data }) => {
      assert.equal(data[0].amount, -10);
      assert.equal(data[1].amount, 8);
    } },
    countedClick: { create: async () => {} },
    $transaction: async (callback) => callback(db),
  };
  const dependencies = {
    "node:crypto": await import("node:crypto"),
    "../credit-policy": { CLICK_COST: 10, CLICK_REWARD: 8 },
    isbot: { isbot: () => false },
    "../db.server": { default: db },
    "./locks.server": { lockShops: async () => {} },
    "./partners.server": {
      getAdPairs: async () => [{
        version: 0, advertiser: { settingsVersion: 0 },
        publisher: { id: "b", domain: "publisher", settingsVersion: 0 },
      }],
      pairReason: () => null,
    },
    "./products.server": { PRODUCT_VERIFIED_TTL: 30000 },
    "./tokens.server": { verifyClick: () => ({ nonce: token.nonce, expiresAt: token.expiresAt.getTime() }) },
    "./diagnostics.server": {
      reportError() {},
      rejectClick: (reason) => {
        assert.equal(reason, "NO_CREDITS");
        return null;
      },
    },
  };
  const exports = {};
  vm.runInNewContext(source, {
    exports, Date: Clock,
    require: (id) => {
      assert.ok(id in dependencies, `Unexpected import: ${id}`);
      return dependencies[id];
    },
  });
  if (initialBalance < 10) {
    assert.equal(await exports.countClick("publisher", "signed", async () => {}), null);
    assert.deepEqual(balances, { a: initialBalance, b: 20 });
    assert.equal(operations, 0);
    assert.equal(token.consumedAt, null);
    return;
  }
  assert.equal((await exports.countClick("publisher", "signed", async () => {})).counted, true);
  assert.equal((await exports.countClick("publisher", "signed", async () => {})).counted, false);
  assert.deepEqual(balances, { a: initialBalance - 10, b: 28 });
  assert.equal(operations, 1);
});

}
