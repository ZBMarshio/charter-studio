// Run with Node 24: node web/src/engine/headProjection.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { DEFAULT_AVATAR_PARAMS, DEFAULT_STAGE_OPTIONS } from '../shared/types.ts';
import { HeadMotion, aimAtPointer } from './HeadMotion.ts';
import {
  PoseSpringBuffer,
  createHeadWarpGrid,
  evalBezier4x4,
  populateHeadWarp,
  createEyeSocket,
  projectEyePoint,
  sampleHeadTurn,
  projectHeadPoint,
  softKneeSigned,
} from './BezierFFD.ts';

test('softKneeSigned is linear inside sweet spot, C2-smooth at knee, and bounded at extremes', () => {
  assert.equal(softKneeSigned(0, 0.52, 0.82), 0);
  assert.equal(softKneeSigned(0.4, 0.52, 0.82), 0.4);
  assert.equal(softKneeSigned(-0.4, 0.52, 0.82), -0.4);

  // Numerical C1 & C2 continuity check across knee = 0.52
  const eps = 1e-4;
  const fMinus = softKneeSigned(0.52 - eps, 0.52, 0.82);
  const fAt = softKneeSigned(0.52, 0.52, 0.82);
  const fPlus = softKneeSigned(0.52 + eps, 0.52, 0.82);
  const slopeLeft = (fAt - fMinus) / eps;
  const slopeRight = (fPlus - fAt) / eps;
  assert.ok(Math.abs(slopeLeft - 1) < 1e-6);
  assert.ok(Math.abs(slopeRight - 1) < 1e-5);
  assert.ok(Math.abs(slopeRight - slopeLeft) / eps < 1e-2, 'second derivative continuous at knee');

  const full = softKneeSigned(1.0, 0.52, 0.82);
  assert.ok(full > 0.78 && full < 0.82, `expected ~0.80 cushioned yaw, got ${full}`);
  assert.equal(softKneeSigned(-1.0, 0.52, 0.82), -full);
});

function loadSkin(path, cheekLeftX, cheekRightX, cheekY) {
  const url = new URL('../../../assets/' + path + 'layers/rig_config.json', import.meta.url);
  const rig = JSON.parse(readFileSync(url, 'utf8'));
  const layer = id => rig.layers.find(l => l.id === id);
  const { bbox: b, pivot } = layer('head_base');
  const scale = rig.canvas.width / 864;
  const radius = b.width / 2;
  const y = b.y + b.height * .96;
  const out = new Float32Array(2);
  const warp = createHeadWarpGrid();
  const delta = [0, 0];

  function project(rawYaw, pitch = 0, roll = 0, smile = 0, open = 0) {
    const ax = softKneeSigned(rawYaw);
    const ay = softKneeSigned(pitch, .58, .86) - ax * ax * .042;
    const ctx = {
      headPivotX: pivot.x, headPivotY: y, headCenterY: b.y + b.height * .58,
      faceRxPx: radius, faceRyPx: b.height * .52, deformedHeadX: pivot.x, deformedHeadY: y,
      turn: sampleHeadTurn(ax, radius), ax, ay, totalHeadRot: roll, scale,
    };
    populateHeadWarp(warp, ax, ay, open, smile, scale, ctx.turn);
    function skin(x, y) {
      // SoftMesh adds four transparent pixels on every side.
      evalBezier4x4((x - b.x + 4) / (b.width + 8), (y - b.y + 4) / (b.height + 8), warp, delta);
      projectHeadPoint(x + delta[0], y + delta[1], .36, .32, .05, ctx, out, 0);
      return [...out];
    }
    function eye(side) {
      const lid = layer(side < 0 ? 'eyelid_L' : 'eyelid_R').bbox;
      const cx = lid.x + lid.width / 2, cy = lid.y + lid.height / 2;
      const socket = createEyeSocket(cx, cy, lid.width / 2, side, ctx);
      function point(t) {
        projectEyePoint(cx + t * lid.width / 2, cy, socket, ctx, out, 0);
        return out[0];
      }
      return { point, width: (point(1) - point(-1)) / lid.width, offset: point(0) - cx };
    }
    function lip(x) {
      projectHeadPoint(x, layer('mouth_closed').pivot.y, .76, .7, .06, ctx, out, 0);
      return out[0];
    }
    return { skin, eye, lip };
  }
  return { project, b, radius, center: pivot.x, cheekLeftX, cheekRightX, cheekY };
}

const skins = [loadSkin('models/winter_coat/', 861, 1201, 475), loadSkin('models/chibi/', 451, 1608, 1420)];

test('centerline stays smooth and both rigs retain the outer-lash safety margin', () => {
  for (const { project, center, cheekLeftX, cheekRightX, cheekY } of skins) {
    for (const yaw of [-1, -.75, -.5, .5, .75, 1]) {
      for (const pitch of [-.5, 0, .5]) {
        const { skin, eye, lip } = project(yaw, pitch);
        const slopeChange = (lip(center + .5) + lip(center - .5) - 2 * lip(center)) / .5;
        assert.ok(Math.abs(slopeChange) < .002);
        const side = Math.sign(yaw);
        const cheek = skin(side > 0 ? cheekRightX : cheekLeftX, cheekY)[0];
        const margin = side * (cheek - eye(side).point(side));
        assert.ok(margin > 12, `lash margin ${margin} at yaw ${yaw} pitch ${pitch}`);
      }
    }
  }
});

test('both skins retain neutral artwork, separate nose/lips/chin depth and round far eyes', () => {
  for (const { project, center, b, radius } of skins) {
    const neutral = project(0);
    assert.equal(neutral.lip(center), center);
    for (const side of [-1, 1]) {
      assert.equal(neutral.eye(side).width, 1);
      const { eye, lip, skin } = project(side);
      const nose = side * (skin(center, b.y + .74 * b.height)[0] - center);
      const mouth = side * (lip(center) - center);
      const chin = side * (skin(center, b.y + .99 * b.height)[0] - center);
      assert.ok(nose > mouth + .025 * radius && mouth > chin + .025 * radius);
      assert.ok(mouth / radius > .24 && mouth / radius < .29);
      assert.ok(eye(side).width > .72 && eye(side).width < .80);
      assert.ok(eye(-side).width >= 1 && eye(-side).width < 1.06);
      let previous = 0;
      for (let i = 1; i <= 100; i++) {
        const far = project(side * i / 100).eye(side);
        const offset = side * far.offset;
        assert.ok(offset >= previous && offset - previous < radius * .005);
        assert.ok(far.point(-1) < far.point(0) && far.point(0) < far.point(1));
        previous = offset;
      }
    }
  }
});

test('no folded head triangles through pitch, roll and expression combinations', () => {
  function area([x, y], [u, v], [s, t]) { return (u - x) * (t - y) - (v - y) * (s - x); }
  for (const { project, b } of skins) {
    for (let i = -20; i <= 20; i++) {
      for (const pitch of [-1, 0, 1]) {
        for (const smile of [0, 1.15]) {
          const { skin } = project(i / 20, pitch, i * .015, smile, 1);
          let previous;
          for (let row = 0; row <= 18; row++) {
            const points = Array.from({ length: 21 }, (_, col) =>
              skin(b.x - 4 + (b.width + 8) * col / 20, b.y - 4 + (b.height + 8) * row / 18));
            if (previous) for (let j = 1; j <= 20; j++) {
              assert.ok(area(previous[j - 1], previous[j], points[j - 1]) > 0);
              assert.ok(area(previous[j], points[j], points[j - 1]) > 0);
            }
            previous = points;
          }
        }
      }
    }
  }
});

test('mouse reaches 90% in 180–240 ms, brakes on reversal and leads the shoulder', () => {
  for (const hz of [30, 60, 120]) {
    const motion = new HeadMotion();
    const target = { ...DEFAULT_AVATAR_PARAMS };
    const pose = { ...target };
    const options = { ...DEFAULT_STAGE_OPTIONS, trackingMode: 'mouse' };
    aimAtPointer(target, { x: 1, y: 0 });
    let response;
    for (let i = 1; i <= hz; i++) {
      motion.step(target, pose, options, 1 / hz);
      if (i === 1) {
        assert.ok(softKneeSigned(pose.headYaw) > motion.neckYaw);
        assert.equal(pose.bodySway, 0);
      }
      if (softKneeSigned(pose.headYaw) >= .9 * softKneeSigned(target.headYaw)) response ??= i / hz;
    }
    assert.ok(response >= .18 && response <= .24);
    assert.ok(pose.bodySway > 0 && pose.bodySway < .16);
    motion.reset();
    for (let i = 0; i < hz / 12; i++) motion.step(target, pose, options, 1 / hz);
    const before = pose.headYaw;
    aimAtPointer(target, { x: -1, y: 0 });
    for (let i = 0; i < hz / 4; i++) {
      motion.step(target, pose, options, 1 / hz);
      assert.ok(pose.headYaw < before + .04 && pose.headYaw >= -.83);
    }
    assert.ok(pose.headYaw < -.7);
  }
});

test('PoseSpringBuffer provides zero-jump S-curve ease-in and smooth cushioned settle without oscillation', () => {
  const spring = new PoseSpringBuffer(0);
  const dt = 1 / 60;
  const firstStep = spring.step(1.0, dt, 2.5, 0.92);
  // 2nd-order ease-in: first 16ms displacement is gentle (< 0.05), unlike 1st-order lerp jump (~0.24)
  assert.ok(firstStep > 0 && firstStep < 0.06, `expected gentle ease-in start, got ${firstStep}`);

  let maxVal = firstStep;
  for (let i = 0; i < 90; i++) {
    maxVal = Math.max(maxVal, spring.step(1.0, dt, 2.5, 0.92));
  }
  assert.ok(Math.abs(spring.value - 1.0) < 0.005, `expected settle to 1.0, got ${spring.value}`);
  assert.ok(maxVal < 1.01, `expected near-critical cushion without wild overshoot, got ${maxVal}`);
});
