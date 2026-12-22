import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { loadConfigFromFile } from "@prisma/config";
import * as routeHelpers from "@react-router/dev/routes";
import { matchRoutes } from "react-router";
import { PrismaClient } from "@prisma/client";

test("the generated client supports the Buy credits loader", async () => {
  const client = new PrismaClient();
  try {
    assert.equal(typeof client.creditPurchase?.findMany, "function");
    assert.equal(typeof client.creditPurchase?.findFirst, "function");
    assert.equal(typeof client.creditAccount?.findUnique, "function");
  } finally {
    await client.$disconnect();
  }
});

test("explicit routes preserve public endpoints and authenticated app nesting", () => {
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(readFileSync("app/routes.ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
      exports,
      require: (id) => {
        assert.equal(id, "@react-router/dev/routes");
        return routeHelpers;
      },
    },
  );
  const routes = exports.default;
  const publicEndpoints = {
    "/": "routes/_index/route.tsx",
    "/privacy": "routes/privacy.tsx",
    "/privacy-policy": "routes/privacy-policy.tsx",
    "/terms-of-service": "routes/terms-of-service.tsx",
    "/health": "routes/health.tsx",
    "/auth/login": "routes/auth.login/route.tsx",
    "/auth/callback": "routes/auth.$.tsx",
    "/auth/shopify/callback": "routes/auth.$.tsx",
    "/invite/example": "routes/invite.$token.tsx",
    "/operator": "routes/operator.tsx",
    "/proxy/ads": "routes/proxy.ads.tsx",
    "/proxy/click": "routes/proxy.click.tsx",
    "/webhooks/app/uninstalled": "routes/webhooks.app.uninstalled.tsx",
    "/webhooks/app/scopes_update": "routes/webhooks.app.scopes_update.tsx",
    "/webhooks/products/update": "routes/webhooks.products.$event.tsx",
    "/webhooks/products/delete": "routes/webhooks.products.$event.tsx",
    "/webhooks/compliance": "routes/webhooks.compliance.tsx",
  };
  for (const [url, file] of Object.entries(publicEndpoints)) {
    const matches = matchRoutes(routes, url);
    assert.equal(matches.length, 1, url);
    assert.equal(matches[0].route.file, file, url);
  }
  for (const child of ["", "products", "partners", "placement", "balance"]) {
    const matches = matchRoutes(routes, `/app/${child}`);
    assert.equal(matches.length, 2);
    assert.equal(matches[0].route.file, "routes/app.tsx");
    assert.equal(matches[1].route.file, `routes/app.${child || "_index"}.tsx`);
  }
  assert.equal(matchRoutes(routes, "/unknown"), null);
});

const source = ts.transpileModule(
  readFileSync("app/routes/app.placement.tsx", "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  },
).outputText;

for (const apiKey of ["public-app-key", ""]) {
  test(`theme editor link with ${apiKey ? "configured" : "missing"} API key`, async () => {
    const exports = {};
    const dependencies = {
      "react/jsx-runtime": {},
      "react-router": {},
      "../components/placement": {},
      "../services/merchant.server": {
        merchantContext: async () => ({
          session: { shop: "publisher.myshopify.com" },
        }),
      },
      "../services/partners.server": {
        partnersPage: async (shop, role, invite) => {
          assert.equal(shop, "publisher.myshopify.com");
          assert.equal(role, "publisher");
          assert.equal(invite, "invitation");
          return { shop: { domain: shop }, pairs: [] };
        },
      },
    };
    vm.runInNewContext(source, {
      exports,
      URL,
      URLSearchParams,
      process: { env: { SHOPIFY_API_KEY: apiKey } },
      require: (id) => {
        assert.ok(id in dependencies, `Unexpected import: ${id}`);
        return dependencies[id];
      },
    });
    const result = await exports.loader({
      request: new Request(
        "https://app.example/app/placement?invite=invitation&shop=attacker.example",
      ),
    });
    if (!apiKey) {
      assert.equal(result.blockEditorUrl, null);
      return;
    }
    const url = new URL(result.blockEditorUrl);
    assert.equal(url.origin, "https://publisher.myshopify.com");
    assert.equal(url.pathname, "/admin/themes/current/editor");
    assert.equal(
      url.searchParams.get("addAppBlockId"),
      `${apiKey}/partner-ads`,
    );
    assert.equal(url.searchParams.get("target"), "newAppsSection");
    assert.equal(url.searchParams.get("template"), "index");
  });
}

test("Prisma config loads with patched effect and deepmerge dependencies", async () => {
  const directory = mkdtempSync(join(tmpdir(), "partner-ads-prisma-"));
  try {
    const configFile = join(directory, "prisma.config.ts");
    writeFileSync(
      configFile,
      'export default { schema: "prisma/schema.prisma", migrations: { path: "prisma/migrations" } };',
    );
    const result = await loadConfigFromFile({
      configFile,
      configRoot: directory,
    });
    assert.equal(result.error, undefined);
    assert.equal(result.resolvedPath, configFile);
    assert.equal(result.config.schema, join(directory, "prisma/schema.prisma"));
    assert.equal(
      result.config.migrations.path,
      join(directory, "prisma/migrations"),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
