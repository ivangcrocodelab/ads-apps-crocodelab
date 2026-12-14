import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

test("server timing accumulates partner stages, includes failures and preserves totals", async () => {
  const exports = {};
  let now = 0;
  vm.runInNewContext(
    ts.transpileModule(
      readFileSync("app/services/diagnostics.server.ts", "utf8"),
      { compilerOptions: { module: ts.ModuleKind.CommonJS } },
    ).outputText,
    { exports, performance: { now: () => now } },
  );
  const timing = exports.requestTiming();
  now = 10;
  timing.mark("auth");
  const result = await timing.measure("ad_setup", async () => {
    now += 20;
    return "ready";
  });
  assert.equal(result, "ready");
  await timing.measure("product_refresh", async () => {
    now += 40;
  });
  const error = new Error("private error details");
  await assert.rejects(
    timing.measure("product_refresh", async () => {
      now += 30;
      throw error;
    }),
    (caught) => caught === error,
  );
  await timing.measure("ad_issue", async () => {
    now += 15;
  });
  timing.mark("ads");
  assert.equal(
    timing.header(),
    "auth;dur=10.0, ads;dur=105.0, ad_setup;dur=20.0, product_refresh;dur=70.0, ad_issue;dur=15.0",
  );
});
