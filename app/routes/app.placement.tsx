import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { merchantContext } from "../services/merchant.server";
import { changePartners, partnersPage } from "../services/partners.server";
import { Placement } from "../components/placement";
export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await merchantContext(request);
  const data = await partnersPage(
    session.shop,
    "publisher",
    new URL(request.url).searchParams.get("invite") ?? "",
  );
  const editor = new URL(`https://${session.shop}/admin/themes/current/editor`);
  const apiKey = process.env.SHOPIFY_API_KEY;
  if (apiKey) {
    editor.search = new URLSearchParams({
      template: "index",
      addAppBlockId: `${apiKey}/partner-ads`,
      target: "newAppsSection",
    }).toString();
  }
  return { ...data, blockEditorUrl: apiKey ? editor.toString() : null };
}
export async function action({ request }: ActionFunctionArgs) {
  const { session } = await merchantContext(request);
  return changePartners(session.shop, "publisher", await request.formData());
}
export default function Page() {
  return <Placement data={useLoaderData<typeof loader>()} />;
}
