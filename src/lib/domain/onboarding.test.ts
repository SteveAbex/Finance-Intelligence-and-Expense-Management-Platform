import { describe, expect, it } from "vitest";
import { buildOnboardingPayload, type OnboardingInput } from "./onboarding";

const currencies = [{ code: "NGN", minor_units: 2 }, { code: "USD", minor_units: 2 }, { code: "XOF", minor_units: 0 }];

function input(overrides: Partial<OnboardingInput> = {}): OnboardingInput {
  return {
    profile: { fullName: "Ada Obi", countryCode: "NG", baseCurrency: "NGN", timeZone: "Africa/Lagos", fyStartMonth: 1,
      incomeFrequency: "monthly", incomeSources: ["salary"], employmentStatus: "employed", reportFrequency: "monthly" },
    budget: { budgetMethod: "category_limits", monthlyBudget: "400,000", savingsTargetPct: 20 },
    wallets: [
      { name: "Cash", type: "cash", currency: "NGN", openingBalance: "25,000" },
      { name: "Car loan", type: "loan", currency: "NGN", openingBalance: "1,500,000", monthlyRepayment: "125,000", interestRatePct: "24" },
      { name: "Dom account", type: "bank", currency: "USD", openingBalance: "1,200.50" },
    ],
    archiveCategoryIds: [],
    customCategories: ["Generator fuel", "Generator fuel", "  "],
    goals: [{ name: "Emergency fund", type: "emergency_fund", target: "1,950,000", targetDate: "2027-06-30" }],
    notifications: [],
    consents: { ai_insights: true, aggregate_analytics: false, marketing_email: false },
    ...overrides,
  } as OnboardingInput;
}

describe("buildOnboardingPayload", () => {
  it("converts every amount to minor units of its own currency", () => {
    const r = buildOnboardingPayload(input(), currencies, "2026-12", "2026-12-17");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload.wallets[0].opening_balance_minor).toBe("2500000");
    expect(r.payload.wallets[1]).toMatchObject({ opening_balance_minor: "150000000", monthly_repayment_minor: "12500000", interest_rate_pct: 24 });
    expect(r.payload.wallets[2]).toMatchObject({ currency: "USD", opening_balance_minor: "120050", monthly_repayment_minor: null });
    expect(r.payload.profile.monthly_budget_minor).toBe("40000000");
    expect(r.payload.goals[0].target_minor).toBe("195000000");
  });

  it("removes duplicate and blank custom categories", () => {
    const r = buildOnboardingPayload(input(), currencies, "2026-12", "2026-12-17");
    expect(r.ok && r.payload.custom_categories).toEqual(["Generator fuel"]);
  });

  it("reports field-level errors with their path", () => {
    const r = buildOnboardingPayload(input({
      wallets: [
        { name: "Cash", type: "cash", currency: "NGN", openingBalance: "12.345" },
        { name: "cash", type: "bank", currency: "NGN", openingBalance: "10" },
        { name: "Loan", type: "loan", currency: "NGN", openingBalance: "-5" },
      ],
      goals: [{ name: "Trip", type: "travel", target: "0", targetDate: "2026-01-01" }],
    } as Partial<OnboardingInput>), currencies, "2026-12", "2026-12-17");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors["wallets.0.openingBalance"]?.[0]).toMatch(/decimal/);
    expect(r.errors["wallets.1.name"]?.[0]).toMatch(/different name/);
    expect(r.errors["wallets.2.openingBalance"]?.[0]).toMatch(/negative/);
    expect(r.errors["goals.0.target"]?.[0]).toMatch(/more than zero/);
    expect(r.errors["goals.0.targetDate"]?.[0]).toMatch(/future/);
  });

  it("allows an overdrawn bank account but not a negative amount owed", () => {
    const r = buildOnboardingPayload(input({ wallets: [{ name: "GTBank", type: "bank", currency: "NGN", openingBalance: "-2,000" }] } as Partial<OnboardingInput>), currencies, "2026-12", "2026-12-17");
    expect(r.ok && r.payload.wallets[0].opening_balance_minor).toBe("-200000");
  });

  it("requires at least one account and a supported currency", () => {
    expect(buildOnboardingPayload(input({ wallets: [] }), currencies, "2026-12", "2026-12-17").ok).toBe(false);
    const r = buildOnboardingPayload(input({ profile: { ...input().profile, baseCurrency: "JPY" } }), currencies, "2026-12", "2026-12-17");
    expect(r.ok).toBe(false);
  });
});
