import { CATEGORIES } from "./protocols";

/**
 * @typedef {Object} MetricDefinition
 * @property {string} id                   metric ID, used as the lookup key everywhere
 * @property {string} displayName
 * @property {string} definition            plain-English definition, shown on hover/tooltip
 * @property {string} unit                  "USD" | "%" | "count" | "ratio"
 * @property {string[]} categories          which protocol categories this metric applies to
 * @property {string} preferredSource       e.g. "coingecko", "defillama", "official-api", "derived", "manual"
 * @property {string} fallbackSource        what to fall back to if the preferred source fails
 * @property {boolean} automatic            true if a live data pipeline exists for it today
 * @property {boolean} requiredForScoring   true = a HARD gate: recommendation is withheld if this
 *                                          metric is missing for an applicable protocol, regardless
 *                                          of overall confidence percentage
 * @property {number} weight                documentary weight (0-1) — how much this raw metric
 *                                          conceptually matters. NOTE: the actual score is computed
 *                                          from the Thesis Strength checklist (interpretation layer,
 *                                          unchanged from V4), not directly from this number. This
 *                                          field exists for the registry's own sake and for future
 *                                          category templates, so it doesn't silently double-count
 *                                          against the checklist weights.
 * @property {string} updateFrequency       "hourly" | "daily" | "weekly" — used for staleness checks
 */

/** @type {MetricDefinition[]} */
export const METRICS = [
  // ---- Cross-category (apply to all three) ----
  {
    id: "price", displayName: "Price",
    definition: "Current spot price in USD.",
    unit: "USD",
    categories: [CATEGORIES.PERP_DEX, CATEGORIES.LENDING, CATEGORIES.L1_L2],
    preferredSource: "coingecko", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0, updateFrequency: "hourly",
  },
  {
    id: "marketCap", displayName: "Market Cap",
    definition: "Circulating supply × price.",
    unit: "USD",
    categories: [CATEGORIES.PERP_DEX, CATEGORIES.LENDING, CATEGORIES.L1_L2],
    preferredSource: "coingecko", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0, updateFrequency: "hourly",
  },
  {
    id: "fdv", displayName: "Fully Diluted Valuation",
    definition: "Max supply × price.",
    unit: "USD",
    categories: [CATEGORIES.PERP_DEX, CATEGORIES.LENDING, CATEGORIES.L1_L2],
    preferredSource: "coingecko", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0, updateFrequency: "hourly",
  },
  {
    id: "tvl", displayName: "Total Value Locked",
    definition: "USD value of assets deposited in the protocol.",
    unit: "USD",
    categories: [CATEGORIES.PERP_DEX, CATEGORIES.LENDING, CATEGORIES.L1_L2],
    preferredSource: "defillama", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0, updateFrequency: "daily",
  },

  // ---- Perpetual DEX ----
  {
    id: "fees", displayName: "Protocol Fees",
    definition: "Total fees paid by users to the protocol.",
    unit: "USD",
    categories: [CATEGORIES.PERP_DEX],
    preferredSource: "defillama", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0.10, updateFrequency: "daily",
  },
  {
    id: "revenue", displayName: "Protocol Revenue",
    definition: "The share of fees the protocol itself keeps (not passed to LPs/stakers).",
    unit: "USD",
    categories: [CATEGORIES.PERP_DEX],
    preferredSource: "defillama", fallbackSource: "manual",
    automatic: true, requiredForScoring: true, weight: 0.25, updateFrequency: "daily",
  },
  {
    id: "volume", displayName: "Trading Volume",
    definition: "24h notional trading volume, from each protocol's own official API (NOT DeFiLlama's derivatives overview, which is a paid Pro-tier endpoint — see lib/providers/perpDex.js).",
    unit: "USD",
    categories: [CATEGORIES.PERP_DEX],
    preferredSource: "official-api", fallbackSource: "manual",
    automatic: true, requiredForScoring: true, weight: 0.20, updateFrequency: "daily",
  },
  {
    id: "marketShare", displayName: "Share of Tracked Perpetual-DEX Volume",
    definition: "This protocol's volume as a share of the SUM of volume among protocols this dashboard can currently fetch live data for — NOT the full perpetual-DEX category (that would require DeFiLlama's paid derivatives endpoint). The tracked set is always shown alongside the number.",
    unit: "%",
    categories: [CATEGORIES.PERP_DEX],
    preferredSource: "official-api", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0.20, updateFrequency: "daily",
  },
  {
    id: "openInterest", displayName: "Open Interest",
    definition: "Total notional USD value of currently open leveraged positions.",
    unit: "USD",
    categories: [CATEGORIES.PERP_DEX],
    preferredSource: "official-api", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0.10, updateFrequency: "daily",
  },
  // "Active traders" was a single undefined figure in V4 — per spec, this
  // must always be one of three clearly-scoped periods, never a bare
  // "Active Traders" number. None have a free automated source today for
  // any of the three test protocols, so all three stay manual.
  {
    id: "dailyActiveTraders", displayName: "Daily Active Traders",
    definition: "Distinct addresses that traded in the last 24 hours.",
    unit: "count",
    categories: [CATEGORIES.PERP_DEX],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: false, weight: 0.03, updateFrequency: "daily",
  },
  {
    id: "activeTraders7d", displayName: "7D Unique Traders",
    definition: "Distinct addresses that traded at least once in the trailing 7 days.",
    unit: "count",
    categories: [CATEGORIES.PERP_DEX],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: false, weight: 0.04, updateFrequency: "weekly",
  },
  {
    id: "activeTraders30d", displayName: "30D Unique Traders",
    definition: "Distinct addresses that traded at least once in the trailing 30 days.",
    unit: "count",
    categories: [CATEGORIES.PERP_DEX],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: false, weight: 0.03, updateFrequency: "weekly",
  },
  {
    id: "mcapToTvl", displayName: "Mcap / TVL",
    definition: "Market cap divided by TVL — a rough richness-of-valuation signal.",
    unit: "ratio",
    categories: [CATEGORIES.PERP_DEX, CATEGORIES.LENDING],
    preferredSource: "derived", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0.10, updateFrequency: "daily",
  },
  {
    id: "volumeToTvl", displayName: "Volume / TVL",
    definition: "24h trading volume divided by TVL — how hard the protocol's liquidity is working, and a rough capital-efficiency signal.",
    unit: "ratio",
    categories: [CATEGORIES.PERP_DEX],
    preferredSource: "derived", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0.05, updateFrequency: "daily",
  },
  {
    id: "revenueToFeesConversion", displayName: "Revenue / Fees",
    definition: "Share of total fees the protocol actually keeps as revenue (the rest typically goes to LPs/stakers).",
    unit: "%",
    categories: [CATEGORIES.PERP_DEX],
    preferredSource: "derived", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0.05, updateFrequency: "daily",
  },
  {
    id: "tokenholderValueAccrual", displayName: "Tokenholder Value Accrual",
    definition: "Whether protocol revenue actually flows to token holders (buybacks, staking rewards, fee-sharing) versus only to the team/treasury.",
    unit: "qualitative",
    categories: [CATEGORIES.PERP_DEX],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: false, weight: 0.05, updateFrequency: "weekly",
  },
  {
    id: "liquidityConcentration", displayName: "Liquidity Concentration",
    definition: "Share of protocol liquidity (LP/vault deposits) held by the largest depositor(s) — high concentration means a single withdrawal can meaningfully thin liquidity.",
    unit: "%",
    categories: [CATEGORIES.PERP_DEX],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: false, weight: 0.05, updateFrequency: "weekly",
  },

  // ---- Lending Protocol ----
  // Source-priority note: DeFiLlama's lending "TVL" is documented to
  // EXCLUDE borrowed assets already re-lent (it's closer to "net supplied
  // liquidity" than gross total supplied) — see lib/providers/lending.js
  // for how "Total Supplied" and "TVL" are kept distinct rather than
  // treated as synonyms, per this template's explicit requirement.
  {
    id: "totalSupplied", displayName: "Total Supplied Assets",
    definition: "Gross assets supplied by lenders (deposits), distinct from DeFiLlama's \"TVL\" which nets out re-lent/borrowed assets.",
    unit: "USD",
    categories: [CATEGORIES.LENDING],
    preferredSource: "defillama", fallbackSource: "manual",
    automatic: true, requiredForScoring: true, weight: 0.15, updateFrequency: "daily",
  },
  {
    id: "outstandingBorrows", displayName: "Outstanding Borrows",
    definition: "Total value currently borrowed through the protocol.",
    unit: "USD",
    categories: [CATEGORIES.LENDING],
    preferredSource: "defillama", fallbackSource: "manual",
    automatic: true, requiredForScoring: true, weight: 0.15, updateFrequency: "daily",
  },
  {
    id: "utilizationRate", displayName: "Utilization Rate",
    definition: "Outstanding borrows ÷ total supplied — how much of supplied liquidity is actually in use.",
    unit: "%",
    categories: [CATEGORIES.LENDING],
    preferredSource: "derived", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0.15, updateFrequency: "daily",
  },
  {
    id: "netFlows", displayName: "Net Deposits / Withdrawals",
    definition: "Change in total supplied assets, net of token-price movement where separable.",
    unit: "USD",
    categories: [CATEGORIES.LENDING],
    preferredSource: "derived", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0.10, updateFrequency: "daily",
  },
  {
    id: "activeSuppliers", displayName: "Active Suppliers",
    definition: "Unique addresses with an active supply position, 7D/30D.",
    unit: "count",
    categories: [CATEGORIES.LENDING],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: false, weight: 0.05, updateFrequency: "weekly",
  },
  {
    id: "activeBorrowers", displayName: "Active Borrowers",
    definition: "Unique addresses with an active borrow position, 7D/30D.",
    unit: "count",
    categories: [CATEGORIES.LENDING],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: false, weight: 0.05, updateFrequency: "weekly",
  },
  {
    id: "lendingFees", displayName: "Protocol Fees",
    definition: "Total interest/fees paid by borrowers.",
    unit: "USD",
    categories: [CATEGORIES.LENDING],
    preferredSource: "defillama", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0.075, updateFrequency: "daily",
  },
  {
    id: "lendingRevenue", displayName: "Protocol Revenue",
    definition: "Share of fees the protocol itself keeps (reserve factor take), not passed to suppliers.",
    unit: "USD",
    categories: [CATEGORIES.LENDING],
    preferredSource: "defillama", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0.075, updateFrequency: "daily",
  },
  {
    id: "liquidations", displayName: "Liquidations",
    definition: "Value of collateral liquidated, current period and historically.",
    unit: "USD",
    categories: [CATEGORIES.LENDING],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: false, weight: 0.05, updateFrequency: "daily",
  },
  {
    id: "badDebt", displayName: "Bad Debt",
    definition: "Unrecoverable debt from under-collateralized positions. Absence of data is NOT evidence of zero bad debt.",
    unit: "USD",
    categories: [CATEGORIES.LENDING],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: true, weight: 0.05, updateFrequency: "weekly",
  },
  {
    id: "reserveFactor", displayName: "Reserve Factor / Take Rate",
    definition: "Share of borrower interest the protocol retains as revenue rather than passing to suppliers.",
    unit: "%",
    categories: [CATEGORIES.LENDING],
    preferredSource: "derived", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0.03, updateFrequency: "daily",
  },
  {
    id: "lendingMarketShare", displayName: "Share of Tracked Lending Market",
    definition: "This protocol's supplied assets as a share of the SUM among protocols this dashboard can fetch — NOT the full lending category. Tracked set always shown alongside the number.",
    unit: "%",
    categories: [CATEGORIES.LENDING],
    preferredSource: "defillama", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0.05, updateFrequency: "daily",
  },
  {
    id: "collateralConcentration", displayName: "Collateral Concentration",
    definition: "Share of total collateral backed by the single largest collateral asset.",
    unit: "%",
    categories: [CATEGORIES.LENDING],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: false, weight: 0.03, updateFrequency: "weekly",
  },
  {
    id: "chainConcentration", displayName: "Chain Concentration",
    definition: "Share of total supplied assets on the single largest chain the protocol operates on.",
    unit: "%",
    categories: [CATEGORIES.LENDING],
    preferredSource: "defillama", fallbackSource: "manual",
    automatic: true, requiredForScoring: false, weight: 0.02, updateFrequency: "weekly",
  },
  {
    id: "stablecoinExposure", displayName: "Stablecoin Exposure",
    definition: "Share of supplied assets or collateral denominated in stablecoins — relevant to depeg risk.",
    unit: "%",
    categories: [CATEGORIES.LENDING],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: false, weight: 0.02, updateFrequency: "weekly",
  },
  {
    id: "lendingTokenholderAccrual", displayName: "Tokenholder Value Accrual",
    definition: "Whether protocol revenue actually flows to token holders versus only the team/treasury.",
    unit: "qualitative",
    categories: [CATEGORIES.LENDING],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: false, weight: 0.03, updateFrequency: "weekly",
  },

  // ---- Layer 1 / Layer 2 (defined now, NOT yet wired) ----
  {
    id: "transactions", displayName: "Daily Transactions",
    definition: "Total transactions processed per day.",
    unit: "count",
    categories: [CATEGORIES.L1_L2],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: true, weight: 0.25, updateFrequency: "daily",
  },
  {
    id: "developerActivity", displayName: "Developer Activity",
    definition: "Code commits across the ecosystem's core repos.",
    unit: "count",
    categories: [CATEGORIES.L1_L2],
    preferredSource: "manual", fallbackSource: "manual",
    automatic: false, requiredForScoring: false, weight: 0.15, updateFrequency: "weekly",
  },
  {
    id: "stablecoinInflows", displayName: "Stablecoin Inflows",
    definition: "Net stablecoin supply change on the chain.",
    unit: "USD",
    categories: [CATEGORIES.L1_L2],
    preferredSource: "defillama", fallbackSource: "manual",
    automatic: false, requiredForScoring: false, weight: 0.15, updateFrequency: "daily",
  },
];

export function metricsForCategory(category) {
  return METRICS.filter((m) => m.categories.includes(category));
}
export function getMetric(id) {
  return METRICS.find((m) => m.id === id) || null;
}
export function criticalMetricsForCategory(category) {
  return METRICS.filter((m) => m.categories.includes(category) && m.requiredForScoring);
}
