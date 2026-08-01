// Momentum answers "is the trend accelerating or decelerating", which is a
// different question from "is the metric up or down" (direction) and a
// different question again from "what is the value" (level). Conflating
// these is exactly how a moderating decline gets mislabeled as growth.

export const MOMENTUM = {
  POSITIVE_STRENGTHENING: "Positive and strengthening",
  POSITIVE_SLOWING: "Positive but slowing",
  DECLINE_MODERATING: "Decline moderating",
  DECLINE_WORSENING: "Decline worsening",
  FLAT: "Flat",
  INCONCLUSIVE: "Inconclusive",
  INSUFFICIENT_DATA: "Insufficient data",
};

const FLAT_EPSILON_PCT = 1; // below this, both windows count as "flat"

/**
 * @param {number|null} d7   7-day % change
 * @param {number|null} d30  30-day % change
 * @returns {string} one of MOMENTUM values
 */
export function classifyMomentum(d7, d30) {
  if (d7 === null || d7 === undefined || d30 === null || d30 === undefined) {
    return MOMENTUM.INSUFFICIENT_DATA;
  }

  // Express the 30-day change as an equivalent weekly pace so it's
  // comparable to d7 (same unit: "% per ~7 days").
  const pace30as7 = (d30 / 30) * 7;

  const flat7 = Math.abs(d7) < FLAT_EPSILON_PCT;
  const flat30 = Math.abs(pace30as7) < FLAT_EPSILON_PCT;
  if (flat7 && flat30) return MOMENTUM.FLAT;

  const sign7 = Math.sign(d7);
  const sign30 = Math.sign(pace30as7);

  // Direction disagrees between the two windows and neither is flat —
  // don't force a confident-sounding label onto a genuinely mixed signal.
  if (sign7 !== 0 && sign30 !== 0 && sign7 !== sign30 && !flat7 && !flat30) {
    return MOMENTUM.INCONCLUSIVE;
  }

  if (sign7 > 0) {
    return d7 >= pace30as7 ? MOMENTUM.POSITIVE_STRENGTHENING : MOMENTUM.POSITIVE_SLOWING;
  }
  if (sign7 < 0) {
    // Still declining either way — the only question is whether the
    // decline is getting smaller (moderating) or bigger (worsening).
    // This state is NEVER reported as growth, per design.
    return Math.abs(d7) < Math.abs(pace30as7) ? MOMENTUM.DECLINE_MODERATING : MOMENTUM.DECLINE_WORSENING;
  }
  return MOMENTUM.FLAT;
}

export const MOMENTUM_STYLE = {
  [MOMENTUM.POSITIVE_STRENGTHENING]: { fg: "#137A4A", bg: "#E9F6EF" },
  [MOMENTUM.POSITIVE_SLOWING]:       { fg: "#4C7A5D", bg: "#EEF6F1" },
  [MOMENTUM.DECLINE_MODERATING]:     { fg: "#9A6700", bg: "#FFF6DF" },
  [MOMENTUM.DECLINE_WORSENING]:      { fg: "#B3261E", bg: "#FCEAE9" },
  [MOMENTUM.FLAT]:                   { fg: "#6B7280", bg: "#F1F2F4" },
  [MOMENTUM.INCONCLUSIVE]:           { fg: "#6B7280", bg: "#F1F2F4" },
  [MOMENTUM.INSUFFICIENT_DATA]:      { fg: "#6B7280", bg: "#F1F2F4" },
};
