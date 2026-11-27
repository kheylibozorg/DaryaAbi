import type { Side } from "./types.ts";

export const MAX_MIN_SL_PCT = 25;
export const MAX_MIN_TP_PCT = 95;

export function clampMinSlPct(raw: unknown): number {
  const v = Number(raw);
  if (!Number.isFinite(v) || v <= 0) return 0;
  return Math.min(MAX_MIN_SL_PCT, Math.round(v * 1000) / 1000);
}

export function clampMinTpPct(raw: unknown): number {
  const v = Number(raw);
  if (!Number.isFinite(v) || v <= 0) return 0;
  return Math.min(MAX_MIN_TP_PCT, Math.round(v * 1000) / 1000);
}

export type StopTargetFloorResult = {
  sl: number;
  tp: number;
  rr: number;
  slAdjusted: boolean;
  tpAdjusted: boolean;
  adjusted: boolean;
};

/**
 * Applies optional global percentage-of-price floors to SL and TP without
 * altering any engine's indicator math or style logic.
 *
 * - minSlPct === 0 and minTpPct === 0 -> returns the style SL/TP untouched.
 * - When minSlPct > 0 and |entry - sl| / entry * 100 < minSlPct:
 *   widens SL to minSlPct% away from entry and scales TP proportionally by R:R.
 *   If SL distance is already >= minSlPct%, SL stays untouched per style.
 * - When minTpPct > 0 and |tp - entry| / entry * 100 < minTpPct:
 *   widens TP to at least minTpPct% away from entry (and updates effective rr).
 */
export function applyStopTargetFloor(opts: {
  side: Side;
  entry: number;
  sl: number;
  tp: number;
  rr?: number;
  minSlPct?: unknown;
  minTpPct?: unknown;
}): StopTargetFloorResult {
  const { side, entry } = opts;
  const origSl = opts.sl;
  const origTp = opts.tp;
  const origRr =
    opts.rr != null && Number.isFinite(opts.rr) && opts.rr > 0
      ? opts.rr
      : Math.abs(entry - origSl) > 0
        ? Math.abs(origTp - entry) / Math.abs(entry - origSl)
        : 1.5;

  const minSlPct = clampMinSlPct(opts.minSlPct);
  const minTpPct = clampMinTpPct(opts.minTpPct);

  if (
    !(entry > 0) ||
    !(origSl > 0) ||
    !(origTp > 0) ||
    !Number.isFinite(entry) ||
    !Number.isFinite(origSl) ||
    !Number.isFinite(origTp) ||
    (minSlPct === 0 && minTpPct === 0)
  ) {
    return { sl: origSl, tp: origTp, rr: origRr, slAdjusted: false, tpAdjusted: false, adjusted: false };
  }

  let sl = origSl;
  let tp = origTp;
  let slAdjusted = false;
  let tpAdjusted = false;

  const origSlDist = Math.abs(entry - origSl);
  const origTpDist = Math.abs(origTp - entry);

  if (minSlPct > 0) {
    const minSlDist = entry * (minSlPct / 100);
    if (origSlDist + 1e-12 < minSlDist) {
      sl = side === "long" ? Math.max(entry * 0.02, entry - minSlDist) : entry + minSlDist;
      const newSlDist = Math.abs(entry - sl);
      const scaledTpDist = Math.max(origTpDist, origRr * newSlDist);
      tp = side === "long" ? entry + scaledTpDist : Math.max(entry * 0.02, entry - scaledTpDist);
      slAdjusted = true;
      if (Math.abs(tp - origTp) > 1e-12) tpAdjusted = true;
    }
  }

  if (minTpPct > 0) {
    const minTpDist = entry * (minTpPct / 100);
    const curTpDist = Math.abs(tp - entry);
    if (curTpDist + 1e-12 < minTpDist) {
      tp = side === "long" ? entry + minTpDist : Math.max(entry * 0.02, entry - minTpDist);
      tpAdjusted = true;
    }
  }

  const finalSlDist = Math.abs(entry - sl);
  const finalTpDist = Math.abs(tp - entry);
  const rr = finalSlDist > 0 ? Math.round((finalTpDist / finalSlDist) * 10000) / 10000 : origRr;

  return {
    sl,
    tp,
    rr,
    slAdjusted,
    tpAdjusted,
    adjusted: slAdjusted || tpAdjusted,
  };
}
