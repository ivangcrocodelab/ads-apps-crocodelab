import { authenticate } from "../shopify.server";
import db from "../db.server";
import { registerInstallation } from "./shops.server";

export async function merchantContext(request: Request) {
  const context = await authenticate.admin(request);
  let shop = await db.shop.findUnique({
    where: { domain: context.session.shop },
    include: { account: true },
  });
  // A saved session can outlive an interrupted afterAuth hook. Verify live
  // Admin API access before creating or reactivating the local installation.
  if (!shop || shop.uninstalledAt) {
    const result = await (
      await context.admin.graphql(`#graphql
      query InstallationShop { shop { id name myshopifyDomain } }
    `)
    ).json();
    const profile = result.data?.shop;
    if (
      !profile?.id ||
      profile.myshopifyDomain !== context.session.shop ||
      (shop && profile.id !== shop.id)
    )
      throw new Response("Store verification unavailable. Please retry.", {
        status: 503,
      });
    shop = await registerInstallation({
      id: profile.id,
      domain: context.session.shop,
      name: profile.name,
    });
  }
  // Use the snapshot returned by the installation transaction. A second
  // lookup can race a delayed uninstall notification during the first render.
  return { ...context, shop };
}
