import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = ts.transpileModule(
  readFileSync("app/routes/app.products.tsx", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } },
).outputText;

for (const outcome of [true, false, "throws"]) {
  test(`manual product verification reports ${outcome}`, async () => {
    const exports = {};
    const dependencies = {
      "react/jsx-runtime": {},
      "react-router": {},
      "../db.server": {},
      "../services/shops.server": {},
      "../services/merchant.server": {
        merchantContext: async () => ({ session: { shop: "store" } }),
      },
      "../services/products.server": {
        refreshProducts: async (domain) => {
          assert.equal(domain, "store");
          if (outcome === "throws") throw new Error("private backend details");
          return outcome;
        },
      },
    };
    vm.runInNewContext(source, {
      exports,
      require: (id) => {
        assert.ok(id in dependencies, `Unexpected import: ${id}`);
        return dependencies[id];
      },
    });
    const result = await exports.action({
      request: new Request("https://app.example/app/products", {
        method: "POST",
        body: new URLSearchParams({ intent: "refresh" }),
      }),
    });
    if (outcome === true) assert.equal(result.saved, true);
    else {
      assert.equal(result.saved, undefined);
      assert.match(result.error, /could not be verified.*try again/i);
      assert.ok(!result.error.includes("private"));
    }
  });
}
