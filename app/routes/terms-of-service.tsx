import type { MetaFunction } from "react-router";

export const meta: MetaFunction = () => [
  { title: "Terms of Service | CRO Add customers" },
  {
    name: "description",
    content: "Terms for using CRO Add customers and exchanging advertising clicks.",
  },
];

export default function TermsOfService() {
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
      <h1>Terms of Service</h1>
      <p>Last updated: December 23, 2026</p>
      <p>
        These terms govern your use of CRO Add customers, provided by KROKOD Sp. z o.o.
        (Crocode). By installing or using the app, you agree to these terms on
        behalf of your business and confirm that you are authorized to do so.
      </p>

      <h2>The service</h2>
      <p>
        CRO Add customers lets Shopify merchants display approved partner products on
        their storefronts and exchange advertising clicks. Merchants choose
        products, manage partnerships and configure placements. Availability of
        advertisements depends on eligible products, partner permissions, credit
        balances and visitor privacy choices. We do not guarantee impressions,
        clicks, sales, revenue or any particular advertising result.
      </p>

      <h2>Your responsibilities</h2>
      <p>
        You are responsible for your store, products, advertising content and
        compliance with applicable laws and Shopify policies. You must have the
        rights to use and advertise the product titles, images and other content
        you submit. Content must be accurate and must not be unlawful, misleading
        or infringe another person&apos;s rights. You are responsible for orders,
        payments, fulfillment, returns and customer support for your products.
      </p>
      <p>
        Do not generate artificial clicks, use bots, manipulate credits, bypass
        access controls or interfere with the service or other stores. Keep your
        Shopify account secure and notify us if you suspect unauthorized use.
      </p>

      <h2>Permission to display content</h2>
      <p>
        You retain ownership of your content. By selecting products for
        advertising, you grant us permission to host, process and display their
        content and your store name as needed to operate the service and show
        advertisements on approved partner stores. You can stop future placements
        by removing products, disabling partnerships or uninstalling the app.
      </p>

      <h2>Credits and purchases</h2>
      <p>
        An accepted click costs the advertiser 10 credits and earns the
        publisher 8 credits. The remaining 2 credits are removed from circulation. Credits are internal service units, have no cash value and
        cannot be redeemed for money. Starter and promotional credits are not
        click earnings. Advertising pauses when the available balance is below 10 credits.
        Only clicks accepted by the service count toward balances; invalid or
        duplicate activity may be rejected.
      </p>
      <p>
        Free includes 200 welcome credits. Reinstalling while a welcome-credit
        record exists does not grant another bonus. Based adds
        1,000 credits for a one-time US$9.99 payment; Advanced adds 3,000 credits
        for a one-time US$24.99 payment. Paid packages can be purchased again.
        Shopify shows the charge for your approval and handles billing. Credits
        are added to your existing balance after Shopify confirms the purchase.
        Purchases do not renew automatically or provide recurring credits.
      </p>

      <h2>Privacy and partner stores</h2>
      <p>
        Our <a href="https://ads.apps.crocodelab.com/privacy-policy">Privacy Policy</a> explains how we process
        information. You are responsible for your store&apos;s privacy notices
        and consent controls. Partner stores are operated independently; their
        products, transactions and policies are their responsibility. A partnership
        or advertisement does not constitute our endorsement of a store or product.
      </p>

      <h2>Availability and termination</h2>
      <p>
        The service may be interrupted for maintenance, technical issues or
        changes to third-party services. We may restrict access, hide advertising
        or suspend stores that violate these terms or threaten the security or
        operation of the service. You may stop using the service and uninstall
        the app at any time. Data retention and deletion are described in the
        Privacy Policy.
      </p>

      <h2>Disclaimer and liability</h2>
      <p>
        To the extent permitted by applicable law, the service is provided on an
        &quot;as is&quot; and &quot;as available&quot; basis, without warranties of
        uninterrupted availability or fitness for a particular purpose. To the
        extent permitted by law, we are not liable for indirect or consequential
        losses, including lost profits, arising from use of the service. These
        terms do not exclude liability or rights that cannot be excluded under
        applicable law.
      </p>

      <h2>Changes and contact</h2>
      <p>
        We will publish updated terms on this page and revise the date above.
        For material changes, we will provide notice through the app or other
        available contact channels. If you do not agree to updated terms, stop
        using the service. For questions about these terms, contact{" "}
        <a href="mailto:welcome@crocodelab.com">welcome@crocodelab.com</a>.
      </p>
      <footer>
        <a href="https://ads.apps.crocodelab.com/privacy-policy">Privacy Policy</a>
      </footer>
    </main>
  );
}
