// Central protocol registry. Every protocol the dashboard can track is
// described here, once, in one shape. Category-specific dashboard
// templates (lending, L1/L2) read this same registry — they are not
// built yet, but the schema already supports them so adding a protocol
// later doesn't touch component code, only this file.

export const CATEGORIES = {
  PERP_DEX: "perpetual-dex",
  LENDING: "lending-protocol",
  L1_L2: "layer1-layer2",
};

export const CATEGORY_LABELS = {
  [CATEGORIES.PERP_DEX]: "Perpetual DEX",
  [CATEGORIES.LENDING]: "Lending Protocol",
  [CATEGORIES.L1_L2]: "Layer 1 / Layer 2",
};

/**
 * @typedef {Object} ProtocolRecord
 * @property {string} id                     internal ID, used as the dashboard's protocol selector key
 * @property {string} name                   display name
 * @property {string} symbol                 token symbol
 * @property {string} category               one of CATEGORIES
 * @property {string} coingeckoId            CoinGecko coin id
 * @property {string} defillamaProtocolSlug  DeFiLlama /protocol/{slug} (TVL)
 * @property {string} defillamaFeesSlug      DeFiLlama /summary/fees/{slug}
 * @property {string} officialAnalyticsUrl   protocol's own stats/analytics dashboard
 * @property {string} officialApiUrl         protocol's own public API, if any
 * @property {Object} duneQueryIds           named Dune query IDs, e.g. { volume: 1234567 }
 * @property {string} chain                  chain(s) the protocol runs on
 * @property {string} notes                  anything a human should know before trusting its numbers
 * @property {string} [tvlMeaning]            what "TVL" actually represents for THIS protocol — perp
 *                                            DEXs in particular don't share one definition (pooled LP
 *                                            liquidity vs. margin collateral vs. an orderbook model with
 *                                            no real TVL concept at all)
 */

/** @type {ProtocolRecord[]} */
export const PROTOCOLS = [
  {
    id: "gmx",
    name: "GMX",
    symbol: "GMX",
    category: CATEGORIES.PERP_DEX,
    coingeckoId: "gmx",
    defillamaProtocolSlug: "gmx",
    defillamaFeesSlug: "gmx",
    officialAnalyticsUrl: "https://app.gmx.io/#/stats",
    officialApiUrl: "https://arbitrum-api.gmxinfra.io/markets/info",
    duneQueryIds: {},
    chain: "Arbitrum, Avalanche",
    notes: "No free official endpoint returns aggregate trading volume. gmxinfra.io (official) has open interest and liquidity but not volume. Volume/OI here use GMX's own \"integration pair feed\" (gmx-integration-cg.vercel.app), which GMX's own docs list but explicitly call \"a narrow pair feed, not a general-purpose API\" — flagged as such in the UI, not presented as equivalent to Hyperliquid/dYdX's first-party sources.",
    tvlMeaning: "GM/GLV pool liquidity that backs trader PnL as counterparty — not user deposits in a lending sense, and not identical in meaning to Hyperliquid's or dYdX's TVL figure.",
  },
  {
    id: "hyperliquid",
    name: "Hyperliquid",
    symbol: "HYPE",
    category: CATEGORIES.PERP_DEX,
    coingeckoId: "hyperliquid",
    defillamaProtocolSlug: "hyperliquid",
    defillamaFeesSlug: "hyperliquid",
    officialAnalyticsUrl: "https://hyperdash.info",
    officialApiUrl: "https://api.hyperliquid.xyz/info",
    duneQueryIds: {},
    chain: "Hyperliquid",
    notes: "Official info endpoint (type=metaAndAssetCtxs) is free, no auth, and returns per-asset volume + open interest directly — the cleanest of the three test protocols.",
    tvlMeaning: "DeFiLlama's adapter tracks HLP vault liquidity plus margin collateral held by HyperCore — a mix of \"protocol liquidity\" and \"user collateral,\" not a pure LP-pool figure like GMX's.",
  },
  {
    id: "dydx",
    name: "dYdX",
    symbol: "DYDX",
    category: CATEGORIES.PERP_DEX,
    coingeckoId: "dydx-chain",
    defillamaProtocolSlug: "dydx",
    defillamaFeesSlug: "dydx",
    officialAnalyticsUrl: "https://dydx.trade",
    officialApiUrl: "https://indexer.dydx.trade/v4/perpetualMarkets",
    duneQueryIds: {},
    chain: "dYdX Chain (Cosmos)",
    notes: "CoinGecko id is dydx-chain, not dydx — the v4-native token. Official Indexer API (perpetualMarkets) is free, no auth, returns per-market volume24H and openInterest.",
    tvlMeaning: "dYdX v4 is an orderbook model, not a pooled-liquidity AMM — there is no LP pool backing trades the way there is on GMX. DeFiLlama's TVL figure here reflects protocol module balances / insurance fund on the dYdX Chain, which is a materially different concept from \"deposited collateral backing trades.\"",
  },
  {
    id: "drift",
    name: "Drift Protocol",
    symbol: "DRIFT",
    category: CATEGORIES.PERP_DEX,
    coingeckoId: "drift-protocol",
    defillamaProtocolSlug: "drift",
    defillamaFeesSlug: "drift",
    officialAnalyticsUrl: "https://app.drift.trade",
    officialApiUrl: "",
    duneQueryIds: {},
    chain: "Solana",
    notes: "Not yet wired to an official volume/OI source (out of scope for this pass) — volume, OI and market-share denominator will show as manual/unavailable until added.",
  },
  {
    id: "vertex",
    name: "Vertex Protocol",
    symbol: "VRTX",
    category: CATEGORIES.PERP_DEX,
    coingeckoId: "vertex-protocol",
    defillamaProtocolSlug: "vertex",
    defillamaFeesSlug: "vertex",
    officialAnalyticsUrl: "https://app.vertexprotocol.com",
    officialApiUrl: "",
    duneQueryIds: {},
    chain: "Arbitrum",
    notes: "Not yet wired to an official volume/OI source (out of scope for this pass).",
  },
  {
    id: "gains",
    name: "Gains Network",
    symbol: "GNS",
    category: CATEGORIES.PERP_DEX,
    coingeckoId: "gains-network",
    defillamaProtocolSlug: "gains-network",
    defillamaFeesSlug: "gains-network",
    officialAnalyticsUrl: "https://gainsnetwork.io",
    officialApiUrl: "",
    duneQueryIds: {},
    chain: "Arbitrum, Polygon, Base",
    notes: "Not yet wired to an official volume/OI source (out of scope for this pass).",
  },

  // ---- Lending Protocol ----
  {
    id: "aave",
    name: "Aave",
    symbol: "AAVE",
    category: CATEGORIES.LENDING,
    coingeckoId: "aave",
    defillamaProtocolSlug: "aave-v3",
    defillamaFeesSlug: "aave-v3",
    officialAnalyticsUrl: "https://app.aave.com/markets",
    officialApiUrl: "",
    duneQueryIds: {},
    chain: "Ethereum, multiple L2s",
    notes: "DeFiLlama slug is aave-v3 (v2 markets are largely deprecated/wound down). Aave has an official public subgraph for granular per-market supply/borrow data — not yet integrated here; this pass uses DeFiLlama's protocol-level TVL/fees/revenue plus a defensive attempt at a borrowed figure.",
    tvlMeaning: "DeFiLlama's TVL for Aave nets out assets already borrowed-and-relent — it is closer to \"net supplied liquidity\" than gross Total Supplied. See the Total Supplied Assets metric for the distinction.",
  },
  {
    id: "morpho",
    name: "Morpho",
    symbol: "MORPHO",
    category: CATEGORIES.LENDING,
    coingeckoId: "morpho",
    defillamaProtocolSlug: "morpho-blue",
    defillamaFeesSlug: "morpho-blue",
    officialAnalyticsUrl: "https://app.morpho.org",
    officialApiUrl: "https://blue-api.morpho.org/graphql",
    duneQueryIds: {},
    chain: "Ethereum, Base, multiple",
    notes: "Morpho publishes a public GraphQL API (blue-api.morpho.org) with per-market supply/borrow — genuinely official, not yet integrated in this pass beyond the URL being on record. DeFiLlama slug used here is morpho-blue; older Morpho Optimizer markets are a separate, mostly-deprecated DeFiLlama entry.",
    tvlMeaning: "Same DeFiLlama net-of-borrowed convention as Aave — see Total Supplied Assets for the gross figure.",
  },
  {
    id: "compound",
    name: "Compound",
    symbol: "COMP",
    category: CATEGORIES.LENDING,
    coingeckoId: "compound-governance-token",
    defillamaProtocolSlug: "compound-v3",
    defillamaFeesSlug: "compound-v3",
    officialAnalyticsUrl: "https://app.compound.finance/markets",
    officialApiUrl: "",
    duneQueryIds: {},
    chain: "Ethereum, multiple L2s",
    notes: "DeFiLlama slug is compound-v3 (Comet) — Compound V2 is a distinct, largely legacy DeFiLlama entry. Compound V3 has per-market on-chain data (Comet contracts) and community subgraphs; not yet integrated beyond DeFiLlama here.",
    tvlMeaning: "Same DeFiLlama net-of-borrowed convention — see Total Supplied Assets.",
  },

  // L1/L2 protocol records go here once that category template exists
  // (out of scope for this pass). Adding a record here alone will make it
  // selectable but its metrics will show "Not Applicable" until wired.
];

export function getProtocol(id) {
  return PROTOCOLS.find((p) => p.id === id) || null;
}

export function protocolsByCategory(category) {
  return PROTOCOLS.filter((p) => p.category === category);
}
