// Run with Node 24: node web/src/engine/physicsAndPointer.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { DampedSpring1D } from './DoublePendulum.ts';
import { PointerFollowFilter, evaluateLocalSensingZone } from './PointerFollow.ts';
import { computeMouthBlend, MOUTH_LAYER_IDS } from './MouthBlend.ts';

test('DampedSpring1D continuous drive impulse is framerate-independent across 30/60/120/165Hz', () => {
  const results = [];
  for (const hz of [30, 60, 120, 165]) {
    const spring = new DampedSpring1D(2.1, 0.34, 0.45);
    const dt = 1 / hz;
    let peak = 0;
    // Apply a steady continuous velocity drive for 0.20s (exact integer frames at 30/60/120/165Hz), then release
    const driveSteps = Math.round(0.2 * hz);
    const settleSteps = Math.round(0.6 * hz);
    for (let i = 0; i < driveSteps; i++) {
      const v = spring.step(0, dt, 0.35);
      peak = Math.max(peak, v);
    }
    let finalVal = 0;
    for (let i = 0; i < settleSteps; i++) {
      finalVal = spring.step(0, dt, 0);
      peak = Math.max(peak, finalVal);
    }
    results.push({ hz, peak, finalVal });
  }

  const ref = results.find((r) => r.hz === 60);
  assert.ok(ref && ref.peak > 0.08, `expected noticeable spring excursion, got ${ref?.peak}`);
  for (const r of results) {
    assert.ok(
      Math.abs(r.peak - ref.peak) / ref.peak < 0.08,
      `${r.hz}Hz peak ${r.peak.toFixed(4)} diverged from 60Hz ${ref.peak.toFixed(4)}`
    );
    assert.ok(
      Math.abs(r.finalVal - ref.finalVal) < 0.03,
      `${r.hz}Hz settle ${r.finalVal.toFixed(4)} diverged from 60Hz ${ref.finalVal.toFixed(4)}`
    );
  }
});

test('PointerFollowFilter ramps in gently on sudden entry, caps fast flicks, and returns smoothly on exit', () => {
  const filter = new PointerFollowFilter();
  const dt = 1 / 60;

  // Sudden entry at far left of zone
  filter.setTarget(-1, -0.5, true);
  const first = filter.step(dt);
  // First 16ms must NOT snap abruptly
  assert.ok(Math.abs(first.x) < 0.02, `expected gentle entry reaction, got x=${first.x}`);

  // After ~0.25s, should be partway into turning toward the cursor (noticeable reaction curve)
  let mid = first;
  for (let i = 1; i < 15; i++) mid = filter.step(dt);
  assert.ok(mid.x < -0.15 && mid.x > -0.75, `expected smooth mid-transition at 250ms, got x=${mid.x}`);

  // After ~1.0s, settled near target
  let settled = mid;
  for (let i = 0; i < 45; i++) settled = filter.step(dt);
  assert.ok(Math.abs(settled.x - -1) < 0.05 && Math.abs(settled.y - -0.5) < 0.05, `expected settled target, got (${settled.x}, ${settled.y})`);

  // Rapid reversal flick across the zone must obey velocity cap (no single-frame teleport)
  filter.setTarget(1, 0.5, true);
  const prevX = settled.x;
  const afterFlick = filter.step(dt);
  assert.ok(Math.abs(afterFlick.x - prevX) < 0.06, `expected speed-capped pursuit, jumped by ${afterFlick.x - prevX}`);

  // Leaving the zone returns smoothly to neutral (0, 0)
  filter.setTarget(0, 0, false);
  const justLeft = filter.step(dt);
  assert.ok(Math.hypot(justLeft.x, justLeft.y) > 0.3, 'should not snap instantly to center on exit');

  let rested = justLeft;
  for (let i = 0; i < 90; i++) rested = filter.step(dt);
  assert.ok(Math.hypot(rested.x, rested.y) < 0.01, `expected smooth return to (0,0), got (${rested.x}, ${rested.y})`);
});

test('evaluateLocalSensingZone stays under 1/4 screen area for face/half widgets and uses border hysteresis', () => {
  // User display: 2560x1600 @ 175% DPI => 1463x915 DIP workArea, default face widget 204x296
  const base = {
    stageX: 1239,
    stageY: 611,
    stageW: 204,
    stageH: 296,
    workAreaWidth: 1463,
    workAreaHeight: 915,
  };

  // Center of widget => active, near (0, 0)
  const center = evaluateLocalSensingZone({
    ...base,
    cursorX: 1239 + 102,
    cursorY: 611 + 296 * 0.45,
    wasInZone: false,
  });
  assert.equal(center.inZone, true);
  assert.ok(Math.abs(center.nx) < 1e-4 && Math.abs(center.ny) < 1e-4);

  // Full ellipse area strictly < 25% of screen area
  const ellipseArea = Math.PI * center.zoneRx * center.zoneRy;
  const screenArea = base.workAreaWidth * base.workAreaHeight;
  assert.ok(ellipseArea / screenArea < 0.25, `zone area ${(ellipseArea / screenArea * 100).toFixed(1)}% should be < 25%`);

  // Far side of screen => inactive
  const far = evaluateLocalSensingZone({ ...base, cursorX: 200, cursorY: 200, wasInZone: true });
  assert.equal(far.inZone, false);
  assert.equal(far.nx, 0);
  assert.equal(far.ny, 0);

  // Border hysteresis: 1.04 * rx is outside when entering, but stays inside when already active
  const borderX = base.stageX + base.stageW * 0.5 - center.zoneRx * 1.04;
  const borderY = base.stageY + base.stageH * 0.45;
  const entering = evaluateLocalSensingZone({ ...base, cursorX: borderX, cursorY: borderY, wasInZone: false });
  const staying = evaluateLocalSensingZone({ ...base, cursorX: borderX, cursorY: borderY, wasInZone: true });
  assert.equal(entering.inZone, false);
  assert.equal(staying.inZone, true);
});

test('computeMouthBlend preserves partition-of-unity and differentiates 2D speaking vowels across 7-mouth & legacy 4-mouth rigs', () => {
  const fullAvail = {
    hasSmile: true,
    hasTinyU: true,
    hasSmallO: true,
    hasHalfE: true,
    hasMidA: true,
    hasOpenFang: true,
  };
  const legacyAvail = {
    hasSmile: true,
    hasTinyU: false,
    hasSmallO: true,
    hasHalfE: false,
    hasMidA: false,
    hasOpenFang: true,
  };

  for (const avail of [fullAvail, legacyAvail]) {
    for (const open of [0, 0.06, 0.15, 0.28, 0.45, 0.65, 0.85, 1]) {
      for (const smile of [-0.8, -0.35, 0, 0.3, 0.8]) {
        const res = computeMouthBlend(open, smile, 0.8, avail);
        const sum = MOUTH_LAYER_IDS.reduce((acc, id) => acc + res[id].alpha, 0);
        assert.ok(
          Math.abs(sum - 1) < 1e-5,
          `alpha sum ${sum.toFixed(6)} != 1 at open=${open}, smile=${smile}`
        );
      }
    }
  }

  // Soft speaking differentiates round 'u' vs wide 'i/e'
  const softU = computeMouthBlend(0.14, -0.25, 0.7, fullAvail);
  const softE = computeMouthBlend(0.16, 0.35, 0.7, fullAvail);
  assert.ok(softU.mouth_tiny_u.alpha > 0.7, `expected tiny_u dominant for puckered soft speech, got ${softU.mouth_tiny_u.alpha}`);
  assert.ok(softE.mouth_half_e.alpha > 0.8, `expected half_e dominant for smiling soft speech, got ${softE.mouth_half_e.alpha}`);

  // Mid speaking differentiates round 'o' vs neutral 'a'
  const midO = computeMouthBlend(0.45, -0.35, 0.7, fullAvail);
  const midA = computeMouthBlend(0.52, 0.05, 0.7, fullAvail);
  assert.ok(midO.mouth_small_o.alpha > 0.8, `expected small_o dominant for round mid speech, got ${midO.mouth_small_o.alpha}`);
  assert.ok(midA.mouth_mid_a.alpha > 0.8, `expected mid_a dominant for neutral mid speech, got ${midA.mouth_mid_a.alpha}`);

  // Wide open differentiates joyful fang (restrained petite scale!) vs neutral 'a'
  const laugh = computeMouthBlend(0.74, 0.82, 1.0, fullAvail);
  const shoutA = computeMouthBlend(0.85, -0.05, 0.7, fullAvail);
  assert.ok(laugh.mouth_open_fang.alpha > 0.9, `expected open_fang dominant for fang_smile preset, got ${laugh.mouth_open_fang.alpha}`);
  assert.ok(laugh.mouth_open_fang.sx <= 0.42 && laugh.mouth_open_fang.sy <= 0.4, `expected petite fang scale, got sx=${laugh.mouth_open_fang.sx}, sy=${laugh.mouth_open_fang.sy}`);
  assert.ok(shoutA.mouth_mid_a.alpha > 0.75, `expected mid_a dominant for neutral wide open, got ${shoutA.mouth_mid_a.alpha}`);
});
