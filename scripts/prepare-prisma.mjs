import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import process from "node:process";

const require = createRequire(import.meta.url);

// Prisma writes LF line endings even when Git checks out the source with CRLF.
function normalizeLineEndings(schema) {
  return schema.replace(/\r\n/g, "\n");
}

function clientIsCurrent() {
  const schema = readFileSync("prisma/schema.prisma", "utf8");
  try {
    const generated = readFileSync(
      "node_modules/.prisma/client/schema.prisma",
      "utf8",
    );
    const { Prisma } = require("@prisma/client");
    const { version } = require("prisma/package.json");
    return (
      normalizeLineEndings(schema) === normalizeLineEndings(generated) &&
      Prisma?.prismaVersion?.client === version
    );
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "MODULE_NOT_FOUND")
      return false;
    throw error;
  }
}

// Windows locks the engine DLL while a dev server is using it. Do not run
// generate on every startup when the installed client already matches.
if (clientIsCurrent()) {
  console.log("Reusing the current Prisma Client (schema and version match).");
} else if (process.env.SHOPIFY_REUSE_PRISMA_CLIENT === "1") {
  throw new Error(
    "Prisma Client is missing or outdated. Stop dev servers and run npm run setup before restarting them.",
  );
} else {
  const result = spawnSync(
    process.execPath,
    [require.resolve("prisma/build/index.js"), "generate"],
    { stdio: "inherit" },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
