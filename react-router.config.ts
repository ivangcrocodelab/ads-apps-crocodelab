import type { Config } from "@react-router/dev/config";

// The dev proxy can forward requests with a local URL while the browser sends
// the public tunnel Origin. Trust only this process's configured public host.
const appUrl = process.env.SHOPIFY_APP_URL || process.env.HOST;

export default {
  allowedActionOrigins: appUrl ? [new URL(appUrl).host] : [],
} satisfies Config;
