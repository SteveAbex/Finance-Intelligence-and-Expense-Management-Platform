/** Static reference lists used by onboarding and settings forms. */

export const COUNTRIES = [
  { code: "NG", name: "Nigeria", currency: "NGN", timeZone: "Africa/Lagos" },
  { code: "GH", name: "Ghana", currency: "GHS", timeZone: "Africa/Accra" },
  { code: "KE", name: "Kenya", currency: "KES", timeZone: "Africa/Nairobi" },
  { code: "ZA", name: "South Africa", currency: "ZAR", timeZone: "Africa/Johannesburg" },
  { code: "SN", name: "Senegal", currency: "XOF", timeZone: "Africa/Dakar" },
  { code: "CI", name: "Côte d'Ivoire", currency: "XOF", timeZone: "Africa/Abidjan" },
  { code: "GB", name: "United Kingdom", currency: "GBP", timeZone: "Europe/London" },
  { code: "IE", name: "Ireland", currency: "EUR", timeZone: "Europe/Dublin" },
  { code: "DE", name: "Germany", currency: "EUR", timeZone: "Europe/Berlin" },
  { code: "US", name: "United States", currency: "USD", timeZone: "America/New_York" },
  { code: "CA", name: "Canada", currency: "CAD", timeZone: "America/Toronto" },
  { code: "AE", name: "United Arab Emirates", currency: "AED", timeZone: "Asia/Dubai" },
] as const;

export const COUNTRY_CODES = COUNTRIES.map((c) => c.code) as [string, ...string[]];

export const TIME_ZONES = [...new Set<string>(COUNTRIES.map((c) => c.timeZone)), "UTC"] as unknown as [string, ...string[]];

export const INCOME_FREQUENCIES = [
  { value: "monthly", label: "Monthly" },
  { value: "biweekly", label: "Every two weeks" },
  { value: "weekly", label: "Weekly" },
  { value: "irregular", label: "Irregular" },
] as const;

export const INCOME_SOURCES = [
  { value: "salary", label: "Salary" },
  { value: "business", label: "Business income" },
  { value: "freelance", label: "Freelance income" },
  { value: "gifts", label: "Gifts" },
  { value: "grants", label: "Grants" },
  { value: "dividends", label: "Dividends" },
  { value: "rental", label: "Rental income" },
  { value: "other", label: "Other" },
] as const;

export const EMPLOYMENT_STATUSES = [
  { value: "employed", label: "Employed" },
  { value: "self_employed", label: "Self-employed" },
  { value: "business_owner", label: "Business owner" },
  { value: "freelancer", label: "Freelancer" },
  { value: "student", label: "Student" },
  { value: "unemployed", label: "Not working" },
  { value: "retired", label: "Retired" },
  { value: "other", label: "Other" },
] as const;

export const BUDGET_METHODS = [
  { value: "category_limits", label: "Set limits per category" },
  { value: "fifty_thirty_twenty", label: "50/30/20 (needs, wants, savings)" },
  { value: "zero_based", label: "Zero-based (give every naira a job)" },
  { value: "none", label: "No budget yet" },
] as const;

export const REPORT_FREQUENCIES = [
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
] as const;

export const WALLET_TYPES = [
  { value: "cash", label: "Cash", liability: false },
  { value: "bank", label: "Bank account", liability: false },
  { value: "savings", label: "Savings account", liability: false },
  { value: "digital_wallet", label: "Digital wallet", liability: false },
  { value: "investment", label: "Investment account", liability: false },
  { value: "credit_card", label: "Credit card", liability: true },
  { value: "loan", label: "Loan", liability: true },
] as const;

export const GOAL_TYPES = [
  { value: "emergency_fund", label: "Emergency fund" },
  { value: "rent", label: "Rent" },
  { value: "education", label: "Education" },
  { value: "travel", label: "Travel" },
  { value: "business_capital", label: "Business capital" },
  { value: "debt_reduction", label: "Debt reduction" },
  { value: "long_term_savings", label: "Long-term savings" },
  { value: "major_purchase", label: "Major purchase" },
  { value: "other", label: "Other" },
] as const;

export const CATEGORY_KINDS = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "savings", label: "Savings" },
  { value: "investment", label: "Investment" },
  { value: "debt", label: "Debt" },
] as const;

export const NOTIFICATION_TYPES = [
  { value: "daily_summary", label: "Daily spending summary" },
  { value: "weekly_summary", label: "Weekly summary" },
  { value: "monthly_summary", label: "Monthly report" },
  { value: "quarterly_report", label: "Quarterly financial health report" },
  { value: "budget_alert", label: "Budget alerts" },
  { value: "unusual_transaction", label: "Unusual spending alerts" },
  { value: "upcoming_recurring", label: "Upcoming recurring payments" },
] as const;

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

export const CONSENT_VERSION = "2026-12";

export function values<T extends readonly { value: string }[]>(list: T) {
  return list.map((i) => i.value) as unknown as [T[number]["value"], ...T[number]["value"][]];
}
