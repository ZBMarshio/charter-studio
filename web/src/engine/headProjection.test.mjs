// Run with Node 24: node web/src/engine/headProjection.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PoseSpringBuffer,
  createHeadWarpGrid,
  evalBezier4x4,
  populateHeadWarp,
  projectEyeTurnX,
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

test('projectHeadPoint has zero centerline slope crease and keeps 2K & Chibi far eyes strictly inside far cheek', () => {
  const rigs = [
    {
      name: '2K default',
      scale: 2048 / 864,
      headBbox: { x: 857, y: 195, width: 355, height: 446 },
      headPivotX: 1034.5,
      cheekLeftX: 861,
      cheekRightX: 1201,
      cheekSampleY: 475,
      eyeL: { socketCx: 937.5, halfW: 58.5, outerX: 879, y: 473 },
      eyeR: { socketCx: 1123.5, halfW: 58.5, outerX: 1182, y: 471 },
    },
    {
      name: 'Chibi',
      scale: 2048 / 864,
      headBbox: { x: 446, y: 664, width: 1165, height: 1158 },
      headPivotX: 1028.5,
      cheekLeftX: 451,
      cheekRightX: 1608,
      cheekSampleY: 1420,
      eyeL: { socketCx: 740, halfW: 166, outerX: 574, y: 1415 },
      eyeR: { socketCx: 1318, halfW: 166, outerX: 1484, y: 1415 },
    },
  ];

  const out = new Float32Array(2);
  const warp = createHeadWarpGrid();
  const vec = [0, 0];

  for (const rig of rigs) {
    const headPivotY = rig.headBbox.y + rig.headBbox.height * 0.96;
    const headCenterY = rig.headBbox.y + rig.headBbox.height * 0.58;
    const faceRxPx = rig.headBbox.width * 0.5;
    const faceRyPx = rig.headBbox.height * 0.52;

    // 1. Check C1 smoothness across rawLx = 0 at extreme yaw
    const axTest = softKneeSigned(1.0);
    const ctxCenter = {
      headPivotX: rig.headPivotX,
      headPivotY,
      headCenterY,
      faceRxPx,
      faceRyPx,
      deformedHeadX: rig.headPivotX + axTest * 1.8 * rig.scale,
      deformedHeadY: headPivotY,
      ax: axTest,
      ay: 0,
      totalHeadRot: 0,
      scale: rig.scale,
    };
    const h = 0.5;
    projectHeadPoint(rig.headPivotX - h, headCenterY, 0.76, 0.7, 0.08, ctxCenter, out, 0);
    const xMinus = out[0];
    projectHeadPoint(rig.headPivotX, headCenterY, 0.76, 0.7, 0.08, ctxCenter, out, 0);
    const xZero = out[0];
    projectHeadPoint(rig.headPivotX + h, headCenterY, 0.76, 0.7, 0.08, ctxCenter, out, 0);
    const xPlus = out[0];
    const dLeft = (xZero - xMinus) / h;
    const dRight = (xPlus - xZero) / h;
    assert.ok(Math.abs(dRight - dLeft) < 2e-3, `${rig.name}: centerline slope kink ${dLeft} vs ${dRight}`);

    // 2. Check across full yaw sweep [-1..+1] and pitch [-0.6..+0.6] that far outer eyelash stays well inside far cheek
    for (const rawYaw of [-1, -0.75, -0.5, 0.5, 0.75, 1]) {
      for (const rawPitch of [-0.5, 0, 0.5]) {
        const ax = softKneeSigned(rawYaw);
        const ay = softKneeSigned(rawPitch, 0.58, 0.86);
        const ctx = {
          headPivotX: rig.headPivotX,
          headPivotY,
          headCenterY,
          faceRxPx,
          faceRyPx,
          deformedHeadX: rig.headPivotX + ax * 1.8 * rig.scale,
          deformedHeadY: headPivotY - ay * 2.8 * rig.scale,
          ax,
          ay,
          totalHeadRot: 0,
          scale: rig.scale,
        };
        populateHeadWarp(warp, ax, ay, 0, 0, rig.scale);

        if (rawYaw > 0) {
          // Turning screen-right: right eye & right cheek are FAR side
          const u = (rig.cheekRightX - rig.headBbox.x) / rig.headBbox.width;
          const v = (rig.cheekSampleY - rig.headBbox.y) / rig.headBbox.height;
          evalBezier4x4(u, v, warp, vec);
          projectHeadPoint(rig.cheekRightX + vec[0], rig.cheekSampleY + vec[1], 0.36, 0.32, 0.11, ctx, out, 0);
          const farCheekX = out[0];

          const eyePreX = projectEyeTurnX(rig.eyeR.outerX, rig.eyeR.socketCx, rig.eyeR.halfW, 1, ax);
          projectHeadPoint(eyePreX, rig.eyeR.y, 0.8, 0.76, 0.08, ctx, out, 0);
          const farLashX = out[0];

          assert.ok(
            farLashX < farCheekX - 12,
            `${rig.name} yaw=${rawYaw} pitch=${rawPitch}: far right lash (${farLashX.toFixed(1)}) must stay >12px inside far cheek (${farCheekX.toFixed(1)})`
          );
        } else {
          // Turning screen-left: left eye & left cheek are FAR side
          const u = (rig.cheekLeftX - rig.headBbox.x) / rig.headBbox.width;
          const v = (rig.cheekSampleY - rig.headBbox.y) / rig.headBbox.height;
          evalBezier4x4(u, v, warp, vec);
          projectHeadPoint(rig.cheekLeftX + vec[0], rig.cheekSampleY + vec[1], 0.36, 0.32, 0.11, ctx, out, 0);
          const farCheekX = out[0];

          const eyePreX = projectEyeTurnX(rig.eyeL.outerX, rig.eyeL.socketCx, rig.eyeL.halfW, -1, ax);
          projectHeadPoint(eyePreX, rig.eyeL.y, 0.8, 0.76, 0.08, ctx, out, 0);
          const farLashX = out[0];

          assert.ok(
            farLashX > farCheekX + 12,
            `${rig.name} yaw=${rawYaw} pitch=${rawPitch}: far left lash (${farLashX.toFixed(1)}) must stay >12px inside far cheek (${farCheekX.toFixed(1)})`
          );
        }
      }
    }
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
