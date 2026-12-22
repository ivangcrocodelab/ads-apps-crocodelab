import { authenticate } from "../shopify.server";
import db from "../db.server";
import { getInstalledShop, registerInstallation } from "./shops.server";

export async function merchantContext(request: Request) {
  const context = await authenticate.admin(request);
  const shop = await db.shop.findUnique({
    where: { domain: context.session.shop },
    select: { id: true, uninstalledAt: true },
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
    await registerInstallation({
      id: profile.id,
      domain: context.session.shop,
      name: profile.name,
    });
  }
  await getInstalledShop(context.session.shop);
  return context;
}
