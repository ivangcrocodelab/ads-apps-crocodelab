type ErrorCode =
  | "ADS_REQUEST_FAILED"
  | "CLICK_REQUEST_FAILED"
  | "ADS_REFRESH_FAILED"
  | "CLICK_REFRESH_FAILED"
  | "PRODUCT_VERIFICATION_FAILED";

// Never pass exception messages, request URLs, tokens or shop identifiers here.
export function reportError(code: ErrorCode, error?: unknown) {
  const candidate =
    error && typeof error === "object" && "code" in error ? error.code : null;
  const databaseCode =
    typeof candidate === "string" && /^P\d{4}$/.test(candidate)
      ? candidate
      : undefined;
  console.error(
    JSON.stringify({ event: "partner_ads_error", code, databaseCode }),
  );
}

export function rejectClick(
  reason:
    | "TOKEN_INVALID"
    | "TOKEN_MISSING_OR_MISMATCHED"
    | "ADVERTISER_MISSING"
    | "PUBLISHER_UNAVAILABLE"
    | "TOKEN_EXPIRED"
    | "PRODUCT_UNAVAILABLE"
    | "PARTNER_UNAVAILABLE"
    | "OFFER_CHANGED"
    | "NO_CREDITS"
    | "REQUEST_REJECTED",
) {
  console.warn(JSON.stringify({ event: "partner_ads_click_rejected", reason }));
  return null;
}

export function requestTiming() {
  let previous = performance.now();
  const stages: string[] = [];
  return {
    mark(name: "auth" | "ads" | "click") {
      const now = performance.now();
      stages.push(`${name};dur=${(now - previous).toFixed(1)}`);
      previous = now;
    },
    header: () => stages.join(", "),
  };
}
