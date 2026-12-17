// Shared by accounting, eligibility checks and merchant-facing copy.
export const CLICK_COST = 10;
export const CLICK_REWARD = 8;
export const CLICK_BURN = CLICK_COST - CLICK_REWARD;
export const WELCOME_CREDITS = 200;

export const CREDIT_PLANS = {
  free: {
    handle: "free",
    name: "Free",
    credits: WELCOME_CREDITS,
    price: "0.00",
  },
  based: { handle: "based", name: "Based", credits: 1000, price: "9.99" },
  advanced: {
    handle: "advanced",
    name: "Advanced",
    credits: 3000,
    price: "24.99",
  },
} as const;

export function paidCreditPlan(handle: unknown) {
  return handle === "based" || handle === "advanced"
    ? CREDIT_PLANS[handle]
    : null;
}
