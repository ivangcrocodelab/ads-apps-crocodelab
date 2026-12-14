import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { createRequestHandler } from "react-router";

const source = ts.transpileModule(
  readFileSync("react-router.config.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;

function configFor(env) {
  const exports = {};
  vm.runInNewContext(source, { exports, process: { env }, URL });
  return exports.default;
}

test("forwarded actions accept only the configured public host", async () => {
  let actionCalls = 0;
  const config = configFor({ SHOPIFY_APP_URL: "https://first.example.com" });
  const handler = createRequestHandler({
    ...config,
    entry: { module: {} },
    routes: {
      root: {
        id: "root",
        path: "/",
        module: {
          default: () => null,
          action: () => {
            actionCalls++;
            return { ok: true };
          },
        },
      },
    },
    future: {},
    routeDiscovery: { mode: "initial" },
    ssr: true,
    basename: "/",
  }, "test");

  for (const [origin, status] of [
    ["https://first.example.com", 200],
    ["https://second.example.com", 400],
    ["https://first.example.com.attacker.test", 400],
  ]) {
    const response = await handler(new Request("http://localhost:3000/_root.data", {
      method: "POST",
      headers: { Origin: origin },
    }));
    assert.equal(response.status, status, origin);
    await response.text();
  }
  assert.equal(actionCalls, 1);
});

test("each process derives its own host, preserving ports and the legacy fallback", () => {
  for (const [env, expected] of [
    [{ SHOPIFY_APP_URL: "https://second.example.com", HOST: "https://old.example.com" }, ["second.example.com"]],
    [{ HOST: "http://localhost:4000" }, ["localhost:4000"]],
    [{}, []],
  ]) {
    assert.deepEqual(Array.from(configFor(env).allowedActionOrigins), expected);
  }
});
