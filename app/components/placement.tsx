import { useFetcher } from "react-router";
import type { partnersPage } from "../services/partners.server";

type Props = { data: Awaited<ReturnType<typeof partnersPage>> };

export function Placement({ data }: Props) {
  const fetcher = useFetcher<{ error?: string; saved?: boolean }>();
  const busy = fetcher.state !== "idle";
  const disabled = busy || data.shop.blocked;
  const pending = data.pairs.filter(
    (p) => p.selected && !p.approved && !p.blocked,
  );
  const approved = data.pairs.filter((p) => p.approved && !p.blocked);
  const inactive = data.pairs.filter(
    (p) => p.blocked || (!p.selected && !p.approved),
  );

  const action = (partnerId: string, intent: string, label: string) => (
    <fetcher.Form method="post">
      <input type="hidden" name="partnerId" value={partnerId} />
      <input type="hidden" name="intent" value={intent} />
      <s-button type="submit" disabled={disabled}>
        {label}
      </s-button>
    </fetcher.Form>
  );

  const advertiser = (p: Props["data"]["pairs"][number]) => (
    <s-box key={p.id} padding="base" border="base" borderRadius="base">
      <s-stack direction="block" gap="base">
        <s-heading>{p.partner.name}</s-heading>
        <s-paragraph>
          {p.blocked
            ? "Blocked by you"
            : !p.approved
              ? "Awaiting your approval"
              : !p.selected
                ? "Awaiting advertiser permission"
                : "Approved by both stores"}
        </s-paragraph>
        <s-paragraph>
          {p.reason ??
            "Permissions ready. Display also requires available products, an enabled app block and visitor privacy permission."}
        </s-paragraph>
        <s-stack direction="inline" gap="base">
          {!p.blocked &&
            action(
              p.partner.id,
              p.approved ? "revoke" : "agree",
              p.approved ? "Remove approval" : "Approve advertiser",
            )}
          {action(
            p.partner.id,
            p.blocked ? "unblock" : "block",
            p.blocked ? "Unblock advertiser" : "Block advertiser",
          )}
        </s-stack>
      </s-stack>
    </s-box>
  );

  return (
    <s-page heading="Placement on my store">
      <s-section heading="Advertising on your storefront">
        <s-stack direction="block" gap="base">
          <s-paragraph>
            Choose which advertisers may appear in your Partner ads block. You
            earn one credit for each counted click from your store.
          </s-paragraph>
          <s-paragraph>
            Publisher role:{" "}
            {data.shop.publisherEnabled ? "Enabled" : "Disabled"}. Manage roles
            in <s-link href="/app">Home</s-link>.
          </s-paragraph>
          <s-link href="/app/partners">Find or invite a partner</s-link>
        </s-stack>
      </s-section>

      {data.shop.blocked && (
        <s-banner tone="critical">
          Your store is blocked. Advertising has stopped.
        </s-banner>
      )}
      {!data.shop.publisherEnabled && (
        <s-banner tone="info">
          Enable the publisher role in Home to display ads. You can configure
          incoming niches and approvals now.
        </s-banner>
      )}
      {fetcher.data?.error && (
        <s-banner tone="critical">{fetcher.data.error}</s-banner>
      )}
      {fetcher.data?.saved && <s-banner tone="success">Saved</s-banner>}

      <s-section heading="Set up the storefront block">
        <s-stack direction="block" gap="base">
          <s-paragraph>
            Open Theme Editor, add the Partner ads app block to a section that
            supports apps, and save the theme. The block is not enabled
            automatically.
          </s-paragraph>
          <s-link
            href={
              "https://" + data.shop.domain + "/admin/themes/current/editor"
            }
            target="_blank"
          >
            Open Theme Editor
          </s-link>
          <s-paragraph>
            The block stays hidden when there are no eligible offers or visitor
            privacy permission is unavailable.
          </s-paragraph>
        </s-stack>
      </s-section>

      <s-section heading="Incoming advertiser niches">
        <s-stack direction="block" gap="base">
          <s-paragraph>
            Accept products from these niches on your storefront. Each
            advertiser must also choose the niche of your store and approve this
            direction.
          </s-paragraph>
          <fetcher.Form method="post">
            <input type="hidden" name="intent" value="categories" />
            <s-stack direction="block" gap="base">
              {data.niches.map((n) => (
                <s-checkbox
                  key={n + data.categories.join()}
                  name="niches"
                  value={n}
                  label={n}
                  checked={data.categories.includes(n)}
                  disabled={disabled}
                />
              ))}
              <s-button type="submit" disabled={disabled}>
                Save incoming niches
              </s-button>
            </s-stack>
          </fetcher.Form>
        </s-stack>
      </s-section>

      <s-section heading={"Awaiting your approval (" + pending.length + ")"}>
        <s-stack direction="block" gap="base">
          {!pending.length && (
            <s-paragraph>No advertiser requests awaiting approval.</s-paragraph>
          )}
          {pending.map(advertiser)}
        </s-stack>
      </s-section>

      <s-section heading={"Approved advertisers (" + approved.length + ")"}>
        <s-stack direction="block" gap="base">
          {!approved.length && (
            <s-paragraph>
              No approved advertisers yet. Review requests above or choose a
              store in the{" "}
              <s-link href="/app/partners">partner catalogue</s-link>.
            </s-paragraph>
          )}
          {approved.map(advertiser)}
        </s-stack>
      </s-section>

      {inactive.length > 0 && (
        <s-section heading="Blocked and inactive advertisers">
          <s-stack direction="block" gap="base">
            {inactive.map(advertiser)}
          </s-stack>
        </s-section>
      )}
    </s-page>
  );
}
