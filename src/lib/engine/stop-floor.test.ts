import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyStopTargetFloor, clampMinSlPct, clampMinTpPct } from "./stop-floor.ts";

describe("stop-floor", () => {
  it("clamps minSlPct and minTpPct safely", () => {
    assert.equal(clampMinSlPct(undefined), 0);
    assert.equal(clampMinSlPct(-1), 0);
    assert.equal(clampMinSlPct(0), 0);
    assert.equal(clampMinSlPct(1), 1);
    assert.equal(clampMinSlPct(1.25), 1.25);
    assert.equal(clampMinSlPct(50), 25);
    assert.equal(clampMinTpPct(-5), 0);
    assert.equal(clampMinTpPct(2.5), 2.5);
    assert.equal(clampMinTpPct(200), 95);
  });

  it("returns style SL and TP untouched when both floors are 0 (off)", () => {
    const res = applyStopTargetFloor({
      side: "long",
      entry: 100,
      sl: 99.6,
      tp: 100.6,
      rr: 1.5,
      minSlPct: 0,
      minTpPct: 0,
    });
    assert.equal(res.sl, 99.6);
    assert.equal(res.tp, 100.6);
    assert.equal(res.rr, 1.5);
    assert.equal(res.adjusted, false);
  });

  it("widens long SL < 1% to 1% and scales TP proportionally by style R:R", () => {
    const res = applyStopTargetFloor({
      side: "long",
      entry: 100,
      sl: 99.6, // 0.4% < 1%
      tp: 100.8, // 2R = 0.8%
      rr: 2.0,
      minSlPct: 1,
      minTpPct: 0,
    });
    assert.equal(res.slAdjusted, true);
    assert.equal(res.tpAdjusted, true);
    assert.ok(Math.abs(res.sl - 99) < 1e-9);
    assert.ok(Math.abs(res.tp - 102) < 1e-9);
    assert.equal(res.rr, 2);
  });

  it("widens short SL < 1% to 1% and scales TP proportionally by style R:R", () => {
    const res = applyStopTargetFloor({
      side: "short",
      entry: 200,
      sl: 200.6, // 0.3% < 1%
      tp: 199.1, // 1.5R = 0.45%
      rr: 1.5,
      minSlPct: 1,
      minTpPct: 0,
    });
    assert.equal(res.slAdjusted, true);
    assert.equal(res.tpAdjusted, true);
    assert.ok(Math.abs(res.sl - 202) < 1e-9);
    assert.ok(Math.abs(res.tp - 197) < 1e-9);
    assert.equal(res.rr, 1.5);
  });

  it("keeps style SL and TP untouched when SL distance is already >= minSlPct", () => {
    const longRes = applyStopTargetFloor({
      side: "long",
      entry: 100,
      sl: 98.5, // 1.5% > 1%
      tp: 103, // 3%
      rr: 2.0,
      minSlPct: 1,
      minTpPct: 0,
    });
    assert.equal(longRes.adjusted, false);
    assert.equal(longRes.sl, 98.5);
    assert.equal(longRes.tp, 103);

    const exactRes = applyStopTargetFloor({
      side: "short",
      entry: 100,
      sl: 101, // exactly 1%
      tp: 98.2, // 1.8R
      rr: 1.8,
      minSlPct: 1,
      minTpPct: 0,
    });
    assert.equal(exactRes.adjusted, false);
    assert.equal(exactRes.sl, 101);
    assert.equal(exactRes.tp, 98.2);
  });

  it("enforces minTpPct floor independently without shrinking wider TPs", () => {
    const tightTp = applyStopTargetFloor({
      side: "long",
      entry: 100,
      sl: 99.5, // 0.5% SL untouched
      tp: 101.0, // 1% < 2%
      rr: 2.0,
      minSlPct: 0,
      minTpPct: 2,
    });
    assert.equal(tightTp.slAdjusted, false);
    assert.equal(tightTp.tpAdjusted, true);
    assert.equal(tightTp.sl, 99.5);
    assert.ok(Math.abs(tightTp.tp - 102) < 1e-9);
    assert.equal(tightTp.rr, 4);

    const wideTp = applyStopTargetFloor({
      side: "short",
      entry: 100,
      sl: 99,
      tp: 96, // 4% >= 2%
      rr: 2.0,
      minSlPct: 0,
      minTpPct: 2,
    });
    assert.equal(wideTp.adjusted, false);
    assert.equal(wideTp.tp, 96);
  });

  it("combines minSlPct and minTpPct cleanly and keeps short TP strictly positive", () => {
    const combined = applyStopTargetFloor({
      side: "long",
      entry: 100,
      sl: 99.7, // 0.3% -> 1%
      tp: 100.45, // 1.5R -> scaled 1.5% -> minTpPct 2.5%
      rr: 1.5,
      minSlPct: 1,
      minTpPct: 2.5,
    });
    assert.equal(combined.slAdjusted, true);
    assert.equal(combined.tpAdjusted, true);
    assert.ok(Math.abs(combined.sl - 99) < 1e-9);
    assert.ok(Math.abs(combined.tp - 102.5) < 1e-9);
    assert.equal(combined.rr, 2.5);

    const shortFloor = applyStopTargetFloor({
      side: "short",
      entry: 100,
      sl: 102,
      tp: 95,
      rr: 2.5,
      minSlPct: 25,
      minTpPct: 95,
    });
    assert.ok(shortFloor.tp > 0);
  });
});
