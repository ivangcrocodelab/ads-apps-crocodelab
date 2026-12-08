import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = ts.transpileModule(
  readFileSync("app/routes/proxy.click.tsx", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;

function setup(options = {}) {
  const calls = [];
  const dependencies = {
    "../shopify.server": {
      authenticate: {
        public: {
          appProxy: async () => {
            if (options.authError) throw new Error("Invalid signature");
            return {
              session: options.noSession ? null : { shop: "publisher" },
            };
          },
        },
      },
    },
    "../services/ads.server": {
      automaticRequest: () => options.automated ?? false,
      countClick: async (...args) => {
        calls.push(args);
        if (options.countError) throw new Error("Database unavailable");
        if (options.rejected) return null;
        return {
          url: "https://partner.example/products/product",
          counted: true,
        };
      },
    },
    "../services/diagnostics.server": {
      reportError() {},
      rejectClick() {},
      requestTiming: () => ({ mark() {}, header: () => "click;dur=1" }),
    },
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
    Response,
  });
  return { ...exports, calls };
}

function request(method, params = {}) {
  const url = new URL("https://publisher.example/apps/partner-ads/click");
  Object.entries({
    timestamp: String(Math.floor(Date.now() / 1000)),
    consent: "1",
    gesture: "1",
    token: "signed",
    ...params,
  }).forEach(([key, value]) => url.searchParams.set(key, value));
  return new Request(url, { method });
}

test("background POST accounts for the click without following the partner URL", async () => {
  const route = setup();
  const response = await route.action({ request: request("POST") });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Location"), null);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(await response.text(), "");
  assert.deepEqual(route.calls, [["publisher", "signed"]]);
});

test("storefront GET links redirect after accounting", async () => {
  const route = setup();
  const response = await route.loader({ request: request("GET") });
  assert.equal(response.status, 302);
  assert.equal(
    response.headers.get("Location"),
    "https://partner.example/products/product",
  );
  assert.equal(route.calls.length, 1);
});

test("background POST preserves authentication, consent and automation checks", async () => {
  for (const [options, params] of [
    [{ authError: true }, {}],
    [{ noSession: true }, {}],
    [{ automated: true }, {}],
    [{}, { consent: "0" }],
    [{}, { gesture: "0" }],
    [{}, { timestamp: "1" }],
  ]) {
    const route = setup(options);
    const response = await route.action({ request: request("POST", params) });
    assert.equal(response.status, 410);
    assert.equal(route.calls.length, 0);
    assert.equal(response.headers.get("Location"), null);
  }
});

test("rejected clicks and accounting errors are not reported as successful", async () => {
  for (const options of [{ rejected: true }, { countError: true }]) {
    for (const method of ["GET", "POST"]) {
      const route = setup(options);
      const response = await (method === "GET" ? route.loader : route.action)({ request: request(method) });
      assert.equal(response.status, 410);
      assert.equal(response.headers.get("Location"), null);
      assert.equal(route.calls.length, 1);
    }
  }
});

test("unsupported methods cannot spend credits", async () => {
  const route = setup();
  const response = await route.action({ request: request("DELETE") });
  assert.equal(response.status, 405);
  assert.equal(route.calls.length, 0);
});
