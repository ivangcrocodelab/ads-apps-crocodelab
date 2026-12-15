import { Form, useFetcher } from "react-router";
import type { partnersPage } from "../services/partners.server";

type Props = {
  data: Awaited<ReturnType<typeof partnersPage>>;
};

export function Partners({ data }: Props) {
  const fetcher = useFetcher<{
    error?: string;
    saved?: boolean;
    invitationUrl?: string;
  }>();
  const busy = fetcher.state !== "idle";

  const action = (
    partnerId: string,
    intent: string,
    label: string,
    incoming = false,
  ) => (
    <fetcher.Form
      method="post"
      action={incoming ? "/app/placement" : "/app/partners"}
    >
      <input type="hidden" name="partnerId" value={partnerId} />
      <input type="hidden" name="intent" value={intent} />
      <input type="hidden" name="invitation" value={data.invitation} />
      <s-button type="submit" disabled={busy || data.shop.blocked}>
        {label}
      </s-button>
    </fetcher.Form>
  );

  return (
    <s-page heading="Partners">
      {data.invitationNotice && (
        <s-banner tone={data.invitationNotice.tone}>
          {data.invitationNotice.message}
        </s-banner>
      )}
      <s-section heading="Find stores to work with">
        <s-paragraph>
          Choose where your products may be advertised, manage publisher
          permissions, and connect with stores through the catalogue or an
          invitation. Each advertising direction requires both stores to agree.
        </s-paragraph>
        <s-link href="/app/placement">
          Manage advertising on my storefront
        </s-link>
      </s-section>
      {!data.shop.advertiserEnabled && (
        <s-banner tone="info">
          Your advertiser role is disabled. You can prepare partnerships now and
          enable advertising in <s-link href="/app">Home</s-link> when ready.
        </s-banner>
      )}
      {(fetcher.data?.error || fetcher.data?.saved) && (
        <s-stack direction="block" gap="base">
          {fetcher.data?.error && (
            <s-banner tone="critical">{fetcher.data.error}</s-banner>
          )}
          {fetcher.data?.saved && <s-banner tone="success">Saved</s-banner>}
        </s-stack>
      )}

      <s-section heading="Where my products may appear" padding="base">
        <s-stack direction="block" gap="base">
          <s-paragraph>
            Choose the niches of stores where your ads may appear. Both stores
            must select matching categories and agree to each direction.
          </s-paragraph>
          <fetcher.Form method="post">
            <input type="hidden" name="intent" value="categories" />
            <s-stack direction="block" gap="base">
              {data.niches.map((n) => (
                <s-checkbox
                  key={`${n}-${data.categories.join()}`}
                  name="niches"
                  value={n}
                  label={n}
                  checked={data.categories.includes(n)}
                />
              ))}
              <s-button type="submit" disabled={busy || data.shop.blocked}>
                Save categories
              </s-button>
            </s-stack>
          </fetcher.Form>
        </s-stack>
      </s-section>

      <s-section heading="Publishers for my products" padding="base">
        <s-stack direction="block" gap="base">
          {!data.pairs.length && (
            <s-paragraph>
              No publishers selected yet. Choose a store in the catalogue or
              open an invitation below.
            </s-paragraph>
          )}
          {data.pairs.map((p) => (
            <s-box key={p.id} padding="base" border="base" borderRadius="base">
              <s-stack direction="block" gap="base">
                <s-heading>{p.partner.name}</s-heading>
                <s-paragraph>
                  {p.blocked
                    ? "Blocked by you"
                    : !p.selected
                      ? "Not selected by you"
                      : p.approved
                        ? "Approved by publisher"
                        : "Awaiting publisher approval"}
                </s-paragraph>
                <s-paragraph>
                  {p.reason ??
                    "Permissions ready. Ads also require an available product and the publisher's app block."}
                </s-paragraph>
                <s-stack direction="inline" gap="base">
                  {action(
                    p.partner.id,
                    p.selected ? "revoke" : "agree",
                    p.selected ? "Stop advertising here" : "Request placement",
                  )}
                  {action(
                    p.partner.id,
                    p.blocked ? "unblock" : "block",
                    p.blocked ? "Unblock" : "Block",
                  )}
                </s-stack>
              </s-stack>
            </s-box>
          ))}
        </s-stack>
      </s-section>

      <s-section heading="Store catalogue" padding="base">
        <s-stack direction="block" gap="base">
          <fetcher.Form method="post">
            <input type="hidden" name="intent" value="catalogue" />
            <s-stack direction="block" gap="base">
              <s-checkbox
                key={String(data.shop.catalogConsent)}
                name="consent"
                value="true"
                label="I agree to list my store in the partner catalogue"
                checked={data.shop.catalogConsent}
              />
              <s-button type="submit" disabled={busy || data.shop.blocked}>
                Save catalogue preference
              </s-button>
            </s-stack>
          </fetcher.Form>

          {!data.catalogue.length && (
            <s-paragraph>
              No stores are available. Share an invitation with a partner.
            </s-paragraph>
          )}

          {data.catalogue.map((s) => (
            <s-box key={s.id} padding="base" border="base" borderRadius="base">
              <s-stack direction="block" gap="base">
                <s-heading>{s.name}</s-heading>
                <s-paragraph>{s.niche ?? "Niche not selected"}</s-paragraph>

                {s.products.length > 0 && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(180px, 1fr))",
                      gap: 16,
                    }}
                  >
                    {s.products.map((product) => (
                      <s-box
                        key={product.id}
                        padding="base"
                        border="base"
                        borderRadius="base"
                      >
                        <s-stack direction="block" gap="small">
                          <s-image
                            src={product.imageUrl}
                            alt={product.title}
                            aspectRatio="4/3"
                            objectFit="contain"
                            loading="lazy"
                          />
                          <s-link href={product.productUrl} target="_blank">
                            {product.title}
                          </s-link>
                        </s-stack>
                      </s-box>
                    ))}
                  </div>
                )}

                {!s.products.length && (
                  <s-paragraph>
                    This partner has no products available for advertising yet.
                  </s-paragraph>
                )}

                <s-stack direction="inline" gap="base">
                  {action(s.id, "agree", "Advertise my products here")}
                  {action(s.id, "agree", "Approve ads on my storefront", true)}
                </s-stack>
                <s-paragraph>
                  Incoming advertiser approvals are managed in{" "}
                  <s-link href="/app/placement">Placement on my store</s-link>.
                </s-paragraph>
              </s-stack>
            </s-box>
          ))}
        </s-stack>
      </s-section>

      <s-section heading="Invite a partner" padding="base">
        <s-stack direction="block" gap="base">
          <s-paragraph>
            Invitations expire after seven days. They do not enable roles or
            approve advertising.
          </s-paragraph>

          <fetcher.Form method="post">
            <input type="hidden" name="intent" value="invite" />
            <s-button type="submit" disabled={busy || data.shop.blocked}>
              Create invitation link
            </s-button>
          </fetcher.Form>

          {fetcher.data?.invitationUrl && (
            <s-box padding="base" border="base" borderRadius="base">
              <s-paragraph>{fetcher.data.invitationUrl}</s-paragraph>
            </s-box>
          )}

          <Form method="get">
            <s-stack direction="block" gap="base">
              <s-text-field
                name="invite"
                label="Invitation code"
                value={data.invitation}
                required
              />
              <s-button type="submit">Open invitation</s-button>
            </s-stack>
          </Form>
        </s-stack>
      </s-section>
    </s-page>
  );
}
