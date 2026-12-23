import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as jsx from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";

function load(file, dependencies, env = {}) {
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText,
    {
      exports, URL, Response, Date, process: { env },
      require: (id) => {
        assert.ok(id in dependencies, `Unexpected import: ${id}`);
        return dependencies[id];
      },
    },
  );
  return exports;
}

function partners(db, env = {}) {
  return load("app/services/partners.server.ts", {
    "node:crypto": { createHash, randomBytes },
    "@prisma/client": {},
    "../credit-policy": { CLICK_COST: 10 },
    "../db.server": { default: db },
    "./shops.server": { getInstalledShop: async () => ({ id: "owner" }), NICHES: [] },
    "./locks.server": {},
  }, env);
}

for (const scenario of ["empty", "invalid", "self", "new", "existing"]) {
  test(`invitation feedback: ${scenario}`, async () => {
    const token = "b".repeat(48);
    let partnershipReads = 0;
    const service = partners({
      partnerInvitation: {
        findUnique: async () => scenario === "invalid" ? null : {
          expiresAt: new Date(Date.now() + 60000),
          shop: { id: scenario === "self" ? "owner" : "partner", name: "Partner <Store>" },
        },
      },
      partnership: {
        findMany: async () => [],
        findFirst: async ({ where }) => {
          partnershipReads++;
          assert.equal(where.OR[0].advertiserId, "owner");
          assert.equal(where.OR[0].publisherId, "partner");
          assert.equal(where.OR[1].advertiserId, "partner");
          assert.equal(where.OR[1].publisherId, "owner");
          return scenario === "existing" ? { id: "partnership" } : null;
        },
      },
      shop: { findMany: async () => [] },
      shopCategoryPreference: { findMany: async () => [] },
    });
    const data = await service.partnersPage("store", "advertiser", scenario === "empty" ? "" : ` ${token} `);
    assert.equal(data.invitation, scenario === "empty" ? "" : token);
    assert.equal(partnershipReads, ["new", "existing"].includes(scenario) ? 1 : 0);
    if (scenario === "empty") {
      assert.equal(data.invitationNotice, null);
      return;
    }
    const expected = {
      invalid: ["critical", /invalid, expired/],
      self: ["info", /your own store/],
      new: ["success", /Store catalogue below/],
      existing: ["info", /already exists.*permissions have not changed/],
    }[scenario];
    assert.equal(data.invitationNotice.tone, expected[0]);
    assert.match(data.invitationNotice.message, expected[1]);
    const { Partners } = load("app/components/partners.tsx", {
      "react/jsx-runtime": jsx,
      "react-router": {
        Form: "form",
        useFetcher: () => ({ state: "idle", Form: "form" }),
      },
    });
    const html = renderToStaticMarkup(jsx.jsx(Partners, { data }));
    assert.ok(html.includes(`<s-banner tone="${expected[0]}">`));
    if (["new", "existing"].includes(scenario)) {
      assert.ok(html.includes("Partner &lt;Store&gt;"));
    }
  });
}

test("generated invitation uses permanent host and resolves to its owner", async () => {
  let saved;
  const shop = { id: "owner", name: "Inviting Store" };
  const service = partners({ partnerInvitation: {
    create: async ({ data }) => { saved = data; },
    findUnique: async ({ where }) => {
      assert.equal(where.tokenHash, saved.tokenHash);
      return { ...saved, shop };
    },
  } }, { SHOPIFY_APP_URL: "https://temporary.trycloudflare.com/" });
  const form = new FormData();
  form.set("intent", "invite");
  const before = Date.now();
  const result = await service.changePartners("store", "advertiser", form);
  const url = new URL(result.invitationUrl);
  assert.equal(url.origin, "https://ads.apps.crocodelab.com");
  assert.match(url.pathname, /^\/invite\/[a-f0-9]{48}$/);
  assert.equal(saved.shopId, shop.id);
  assert.ok(saved.expiresAt.getTime() >= before + 7 * 86400000);
  assert.ok(saved.expiresAt.getTime() <= Date.now() + 7 * 86400000);
  assert.equal(await service.invitationShop(url.pathname.split("/").at(-1)), shop);
});

test("invalid, expired, missing and unavailable invitations cannot resolve", async () => {
  let row = null;
  let reads = 0;
  const service = partners({ partnerInvitation: {
    findUnique: async () => { reads++; return row; },
  } });
  assert.equal(await service.invitationShop("invalid"), null);
  assert.equal(reads, 0);
  const token = "a".repeat(48);
  assert.equal(await service.invitationShop(token), null);
  for (const candidate of [
    { expiresAt: new Date(0), shop: {} },
    { expiresAt: new Date(Date.now() + 60000), shop: { blocked: true } },
    { expiresAt: new Date(Date.now() + 60000), shop: { uninstalledAt: new Date() } },
  ]) {
    row = candidate;
    assert.equal(await service.invitationShop(token), null);
  }
});

function inviteRoute(installUrl, shop = { name: "Store <One>" }) {
  let data;
  const route = load("app/routes/invite.$token.tsx", {
    "react/jsx-runtime": jsx,
    "react-router": { useLoaderData: () => data },
    "../services/partners.server": { invitationShop: async () => shop },
  }, { SHOPIFY_APP_STORE_URL: installUrl });
  return {
    ...route,
    render: async () => {
      data = await route.loader({ params: { token: "a".repeat(48) } });
      return renderToStaticMarkup(jsx.jsx(route.default, {}));
    },
  };
}

for (const listing of [undefined, "", "  ", " https://apps.shopify.com/example-app?locale=en "]) {
  test(`invitation renders correct store, code and installation state: ${listing}`, async () => {
    const html = await inviteRoute(listing).render();
    assert.match(html, /Store &lt;One&gt;/);
    assert.ok(html.includes(`<code>${"a".repeat(48)}</code>`));
    if (listing?.trim()) {
      assert.ok(html.includes(`href="${listing.trim()}"`));
      assert.match(html, /target="_blank"/);
      assert.match(html, /Complete installation there, then return/);
      assert.ok(!html.includes("Installation is not available yet"));
    } else {
      assert.match(html, /Installation is not available yet/);
      assert.ok(!html.includes("<a "));
    }
  });
}

test("missing invitation returns 404", async () => {
  await assert.rejects(inviteRoute(undefined, null).render(), (error) => error.status === 404);
});

for (const listing of [
  "not a URL", "http://apps.shopify.com/example", "https://example.com/app",
  "https://apps.shopify.com.evil.example/app", "https://user@apps.shopify.com/app",
  "https://apps.shopify.com:444/app", "https://apps.shopify.com/",
  "https://apps.shopify.com/app/extra", "https://apps.shopify.com/?locale=en",
]) {
  test(`rejects invalid listing: ${listing}`, async () => {
    await assert.rejects(inviteRoute(listing).render());
  });
}


test("ad eligibility requires a full click budget, not publisher credits", () => {
  const service = partners({});
  const pair = {
    selected: true, approved: true,
    advertiser: {
      id: "a", advertiserEnabled: true, niche: "Home",
      categories: [{ role: "advertiser", niche: "Home" }],
      account: { balance: 9 },
    },
    publisher: {
      id: "b", publisherEnabled: true, niche: "Home",
      categories: [{ role: "publisher", niche: "Home" }],
      account: { balance: 0 },
    },
  };
  assert.equal(service.pairReason(pair), "Advertiser needs at least 10 credits");
  pair.advertiser.account.balance = 10;
  assert.equal(service.pairReason(pair), null);
});
