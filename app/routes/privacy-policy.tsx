import type { MetaFunction } from "react-router";

export const meta: MetaFunction = () => [
  { title: "Privacy Policy | CRO Add customers" },
  {
    name: "description",
    content: "How CRO Add customers processes merchant and storefront data.",
  },
];

export default function Privacy() {
  return (
    <main
      style={{
        maxWidth: "760px",
        margin: "40px auto",
        padding: "0 24px",
        lineHeight: 1.7,
        fontFamily: "system-ui, sans-serif",
      }}
    >
      <a href="/">CRO Add customers</a>
      <h1>Privacy Policy</h1>
      <p>Last updated: December 23, 2026</p>
      <p>
        CRO Add customers is provided by KROKOD Sp. z o.o. (Crocode). This policy
        explains how we process information when merchants install and use the
        app and visitors interact with its storefront advertising block. For
        privacy questions or requests, contact{" "}
        <a href="mailto:welcome@crocodelab.com">welcome@crocodelab.com</a>.
      </p>

      <h2>Information we process</h2>
      <ul>
        <li>
          Store information: Shopify store ID, domain, name, installation
          status, chosen niches, advertising settings, partner approvals and
          invitations.
        </li>
        <li>
          Authentication information: Shopify sessions, access and refresh
          tokens, permissions and expiry times. If supplied by Shopify, session
          records can include the admin user ID, name, email, locale and account
          role.
        </li>
        <li>
          Product information: selected product IDs, titles, images, destination
          links, availability and verification status, and confirmation of
          rights to use the content in advertising.
        </li>
        <li>
          Service activity: block-load timestamps, short-lived click tokens,
          counted clicks between stores, credit balances and transactions,
          rate-limit records, webhook receipts and operator actions. For credit
          purchases, we store package details and Shopify purchase identifiers
          and check payment status with Shopify.
        </li>
        <li>
          Technical request information: the service checks browser user-agent
          and request-purpose headers to reject bots and prefetches. Hosting and
          network providers process connection information to deliver the
          service. Information you send when contacting support is used to
          handle your request.
        </li>
      </ul>
      <p>
        The app does not request Shopify customer or order records, store
        customer names or emails from storefront visits, or build visitor
        profiles. Click records identify the participating stores and an event,
        rather than a customer account. The storefront block does not set its
        own tracking cookies or use browser local storage.
      </p>

      <h2>How and why we use information</h2>
      <p>
        We use this information to authenticate merchants, display approved
        products on partner stores, manage partnerships, count eligible clicks,
        maintain credits, verify purchases, prevent abuse, provide support
        and respond to privacy requests. Where applicable, we rely on
        performance of our agreement with merchants, legitimate interests in
        securing and operating the service, legal obligations, and consent for
        storefront marketing and analytics processing.
      </p>

      <h2>Visitor consent and choices</h2>
      <p>
        The storefront block requests offers only when Shopify&apos;s Customer
        Privacy API reports both marketing and analytics processing as allowed.
        It remains hidden when that permission is unavailable or there are no
        eligible offers. Visitors can change their choices through the
        store&apos;s privacy controls. Merchants are responsible for configuring
        appropriate consent controls and explaining partner advertising in their
        own policies.
      </p>

      <h2>Sharing and service providers</h2>
      <p>
        Approved product content and the advertiser&apos;s store name are shown
        publicly on participating storefronts. Store details and partnership
        information are shared with other merchants as needed to arrange
        placements, including through the optional partner catalogue. Clicking
        an advertisement takes a visitor to the advertiser&apos;s store, whose
        own privacy policy applies.
      </p>
      <p>
        We use Shopify and infrastructure providers to authenticate users, host
        the app, store data and operate the service. They process information
        needed for these purposes. Data may be processed outside your country;
        contact us for details about processing locations and applicable
        transfer safeguards. We may also disclose information when required by
        law.
      </p>

      <h2>Retention and deletion</h2>
      <p>
        Store settings, selected products and service records are retained while
        needed to provide the app. Uninstalling stops advertising and removes
        authentication sessions. When Shopify sends a shop deletion request for
        an uninstalled store, we remove its store record, products,
        partnerships, block loads, click tokens, credit-account entries and
        operator records. Click records may remain for another participating
        store with the deleted store&apos;s reference removed. A keyed hash of
        the store ID helps prevent repeated welcome-credit claims. We schedule
        its deletion 27 days after uninstall unless the store reinstalls the app
        before expiry. If we receive only the deletion request, we schedule
        deletion of the hash 25 days after receiving that request.
      </p>
      <p>
        Click tokens expire after five minutes. Scheduled maintenance removes
        expired tokens, invitations and rate-limit records, and webhook receipts
        older than 30 days. Expiry does not itself delete a database record.
        Customer privacy webhook payloads are not stored; only the event ID,
        topic and receipt time are recorded. Infrastructure log and backup
        retention depends on the hosting services used; contact us for details.
      </p>

      <h2>Your rights and contact</h2>
      <p>
        Depending on applicable law, you may request access, correction,
        deletion or a copy of your personal information, object to or restrict
        processing, and withdraw consent. You may also complain to your local
        data protection authority. Email{" "}
        <a href="mailto:welcome@crocodelab.com">welcome@crocodelab.com</a> with
        your request and relevant store domain. We may need to verify your
        identity. Storefront customers should also contact the store they
        visited for requests concerning that store&apos;s own processing.
      </p>
      <h2>Changes to this policy</h2>
      <p>
        We will publish updates on this page and revise the date above when our
        practices change.
      </p>
      <footer>
        <a href="https://ads.apps.crocodelab.com/terms-of-service">Terms of Service</a>
      </footer>
    </main>
  );
}
