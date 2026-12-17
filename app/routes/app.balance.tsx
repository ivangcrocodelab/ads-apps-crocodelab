import { CLICK_COST, CLICK_REWARD, CLICK_BURN } from "../credit-policy";
import type { LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { merchantContext } from "../services/merchant.server";
import { getInstalledShop } from "../services/shops.server";
import { statistics } from "../services/statistics.server";
import {
  ActivityCharts,
  CreditChart,
  CreditOperationsChart,
} from "../components/statistics-charts";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await merchantContext(request);
  return statistics((await getInstalledShop(session.shop)).id);
}

export default function Balance() {
  const data = useLoaderData<typeof loader>();
  return (
    <s-page heading="Balance and statistics">
      <s-section heading="Credits">
        <CreditChart data={data} />
        <s-paragraph>
          Each counted incoming click costs {CLICK_COST} credits. Each counted
          outgoing click earns {CLICK_REWARD} credits; {CLICK_BURN} credits are
          removed from circulation. Advertising pauses below {CLICK_COST} credits.
          Starter, purchased and promotional credits are not click earnings.
        </s-paragraph>
        <s-link href="/app/credits">Buy credits</s-link>
      </s-section>
      <s-section heading="Activity">
        <ActivityCharts data={data} />
        <s-paragraph>
          Block loads are requests for offers, not guaranteed views. Loads and
          clicks are counted separately. No orders or revenue are tracked.
        </s-paragraph>
      </s-section>
      <s-section heading="Last 50 credit operations">
        <CreditOperationsChart operations={data.operations} />
      </s-section>
    </s-page>
  );
}
