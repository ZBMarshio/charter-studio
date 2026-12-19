// Run from web/ with Node 24. No camera, network requests or test dependencies.
import assert from 'node:assert/strict';
import test from 'node:test';
import { FaceLandmarker } from '@mediapipe/tasks-vision';
import { DEFAULT_WEBCAM_SETTINGS as defaults } from '../shared/trackingTypes.ts';
import { createWebcamTracker } from './index.ts';
import { mapBlendshapes, readFace } from './blendshapeMapper.ts';
import { OneEuroFilter } from './OneEuroFilter.ts';

const zero = { yaw: 0, pitch: 0, roll: 0, jawOpen: 0, noseX: 0.5 };
const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ≠ ${expected}`);
const map = (bs, mirrored = true) => mapBlendshapes(
  { pose: { ...zero, jawOpen: bs.jawOpen ?? 0 }, bs }, zero, { ...defaults, mirrored },
);

function frame(bs = {}, noseX = 0.5) {
  const points = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  points[1].x = noseX;
  points[263].x = 0.8;
  points[33].x = 0.3;
  const categories = Object.entries(bs).map(([categoryName, score]) => ({ categoryName, score }));
  const [yaw, pitch, roll] = [14, 6, 13].map(deg => deg * Math.PI / 180);
  const data = [Math.cos(roll), -Math.sin(roll), 0, 0, 0, 1, 0, 0,
    Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch), 0, 0, 0, 0, 1];
  return { faceLandmarks: [points], faceBlendshapes: [{ categories }], facialTransformationMatrixes: [{ data }] };
}

test('column-major pose, gaze, eye and ear sides follow the screen convention', () => {
  const sample = readFace(frame({ eyeBlinkLeft: 0.62, eyeWideRight: 1, eyeLookOutLeft: 0.4, eyeLookUpRight: 0.6 }, 0.6));
  for (const mirrored of [true, false]) {
    const p = mapBlendshapes(sample, zero, { ...defaults, mirrored });
    const sign = mirrored ? -1 : 1;
    closeTo(p.headYaw, 0.5 * sign);
    closeTo(p.headPitch, 0.25);
    closeTo(p.headRoll, 0.5 * sign);
    closeTo(p.bodySway, -0.05 * sign);
    closeTo(p.eyeBallX, 0.35 * sign);
    closeTo(p.eyeBallY, 0.435);
    assert.deepEqual([p.eyeOpenL, p.eyeOpenR], mirrored ? [0, 1.15] : [1.15, 0]);
    assert.deepEqual([p.earTwitchL, p.earTwitchR], mirrored ? [0, 0.18] : [0.18, 0]);
    assert.ok(!('breath' in p || 'tailSwing' in p));
  }
  assert.equal(map({ eyeBlinkRight: 0.12 }).eyeOpenR, 1);
  assert.equal(map({ eyeBlinkRight: 0.9 }).eyeOpenR, 0);
  // Gentle held eye closure (blendshape plateau ~0.44 or low geometric EAR) stays cleanly closed (< 0.14)
  assert.ok(map({ eyeBlinkLeft: 0.44 }).eyeOpenL < 0.08);
  const heldClosed = mapBlendshapes(
    { pose: { ...zero, earL: 0.11, earR: 0.29 }, bs: { eyeBlinkLeft: 0.22, eyeBlinkRight: 0.05 } },
    { ...zero, earL: 0.28, earR: 0.28 },
    { ...defaults, mirrored: true },
  );
  assert.ok(heldClosed.eyeOpenL < 0.08, `held closed EAR should close eye, got ${heldClosed.eyeOpenL}`);
  assert.equal(heldClosed.eyeOpenR, 1);

  // Glasses + smaller eyes: relaxed non-zero baseline (~0.25 blink, ~0.15 EAR) stays crisp 1.00 open,
  // while genuine closure snaps cleanly to 0.00
  const glassesCal = { ...zero, blinkL: 0.25, blinkR: 0.24, earL: 0.15, earR: 0.15 };
  const glassesRelaxed = mapBlendshapes(
    { pose: { ...zero, blinkL: 0.32, blinkR: 0.31, earL: 0.125, earR: 0.128 }, bs: { eyeBlinkLeft: 0.32, eyeBlinkRight: 0.31 } },
    glassesCal,
    { ...defaults, mirrored: true },
  );
  assert.equal(glassesRelaxed.eyeOpenL, 1);
  assert.equal(glassesRelaxed.eyeOpenR, 1);
  const glassesClosed = mapBlendshapes(
    { pose: { ...zero, blinkL: 0.54, blinkR: 0.36, earL: 0.068, earR: 0.066 }, bs: { eyeBlinkLeft: 0.54, eyeBlinkRight: 0.36 } },
    glassesCal,
    { ...defaults, mirrored: true },
  );
  assert.equal(glassesClosed.eyeOpenL, 0);
  assert.equal(glassesClosed.eyeOpenR, 0);

  // Tilting head UP while still watching the monitor lowers upper lids, foreshortens EAR, and leaks slight jawOpen;
  // eyes must stay 1.00 open, mouth closed, and ears upright!
  const headTiltedUp = mapBlendshapes(
    {
      pose: { ...zero, pitch: 20, jawOpen: 0.07, earL: 0.088, earR: 0.088 },
      bs: { eyeBlinkLeft: 0.46, eyeBlinkRight: 0.45, eyeLookDownLeft: 0.45, eyeLookDownRight: 0.45, mouthPucker: 0.4 },
    },
    glassesCal,
    { ...defaults, mirrored: true },
  );
  assert.equal(headTiltedUp.eyeOpenL, 1);
  assert.equal(headTiltedUp.eyeOpenR, 1);
  assert.equal(headTiltedUp.mouthOpen, 0);
  assert.equal(headTiltedUp.earFlatten, 0);

  // Strong side head turn (yaw +26 deg): physical LEFT eye is occluded far eye behind nose/glasses;
  // near RIGHT eye is open -> must NOT cause involuntary far-eye wink!
  const sideTurn = mapBlendshapes(
    {
      pose: { ...zero, yaw: 26, earL: 0.09, earR: 0.15 },
      bs: { eyeBlinkLeft: 0.62, eyeBlinkRight: 0.24, browDownLeft: 0.55, browDownRight: 0.28 },
    },
    { ...glassesCal, browDown: 0.28 },
    { ...defaults, mirrored: true },
  );
  assert.equal(sideTurn.eyeOpenL, 1);
  assert.equal(sideTurn.eyeOpenR, 1);
  assert.ok(sideTurn.earFlatten < 0.15, `side turn should not flatten ears, got ${sideTurn.earFlatten}`);

  // Resting glasses-rim browDown baseline keeps eyebrows calm neutral (0.00) instead of permanently furrowed
  const calmBrows = mapBlendshapes(
    { pose: zero, bs: { browDownLeft: 0.28, browDownRight: 0.28 } },
    { ...zero, browDown: 0.28 },
    { ...defaults, mirrored: true },
  );
  assert.equal(calmBrows.browY, 0);
  assert.equal(calmBrows.browForm, 0);

  // Airplane ears: resting face with high glasses-rim browDown/frown baseline stays strictly 0.00 upright,
  // while deliberate pout, cheek puff, or extra frown above baseline cleanly flattens ears
  const glassesRestingCal = { ...zero, browDown: 0.3, mouthFrown: 0.22, mouthPucker: 0.1 };
  const resting = mapBlendshapes(
    { pose: zero, bs: { browDownLeft: 0.34, browDownRight: 0.34, mouthFrownLeft: 0.25, mouthFrownRight: 0.25, mouthPucker: 0.14 } },
    glassesRestingCal,
    { ...defaults, mirrored: true },
  );
  assert.equal(resting.earFlatten, 0);
  assert.ok(map({ mouthPucker: 0.35, jawOpen: 0.25 }).earFlatten < 0.1);
  assert.ok(map({ mouthPucker: 0.74 }).earFlatten >= 0.75);
  assert.ok(map({ cheekPuff: 0.46 }).earFlatten >= 0.75);
  const deliberateFrown = mapBlendshapes(
    { pose: zero, bs: { browDownLeft: 0.72, browDownRight: 0.72 } },
    glassesRestingCal,
    { ...defaults, mirrored: true },
  );
  assert.ok(deliberateFrown.earFlatten >= 0.5);
  // Looking down causes strong phantom mouthPucker + browDown + mouthFrown; must stay strictly 0.00
  const lookingDown = mapBlendshapes(
    {
      pose: { ...zero, pitch: -16 },
      bs: { mouthPucker: 0.85, browDownLeft: 0.65, browDownRight: 0.65, mouthFrownLeft: 0.48, mouthFrownRight: 0.48 },
    },
    glassesRestingCal,
    { ...defaults, mirrored: true },
  );
  assert.equal(lookingDown.earFlatten, 0);
});

test('closed, smiling, small-O and open-fang mouth ranges', () => {
  const closed = map({ jawOpen: 0.03 });
  const smile = map({ mouthSmileLeft: 0.3, mouthSmileRight: 0.2 });
  const small = map({ jawOpen: 0.15 });
  const open = map({ jawOpen: 0.3, mouthSmileLeft: 1, mouthSmileRight: 1 });
  assert.ok(closed.mouthOpen < 0.08 && closed.mouthSmile < 0.35);
  assert.ok(smile.mouthOpen < 0.08 && smile.mouthSmile >= 0.35);
  closeTo(smile.mouthFang, 0.7 + 0.4125 * 0.3);
  assert.ok(small.mouthOpen >= 0.10 && small.mouthOpen <= 0.45);
  closeTo(small.mouthOpen, 0.258);
  assert.ok(open.mouthOpen > 0.48 && open.mouthFang === 1);
  closeTo(map({ mouthPucker: 0.2, mouthFrownRight: 0.5 }).mouthSmile, -0.41);
});

test('temple translation stays independent of yaw, camera distance and calibration', () => {
  function sample(cx, cy, span, noseX) {
    const result = frame({}, noseX);
    const points = result.faceLandmarks[0];
    points[234] = { x: cx - span / 2, y: cy };
    points[454] = { x: cx + span / 2, y: cy };
    return readFace(result, .75);
  }
  for (const span of [.2, .4]) {
    const center = sample(.5, .5, span, .5).pose;
    const turn = sample(.5, .5, span * .85, .61);
    const rotated = mapBlendshapes(turn, { ...center, yaw: 0 }, defaults);
    closeTo(rotated.headYaw, -.5);
    closeTo(rotated.headShiftX, 0);
    closeTo(rotated.headShiftY, 0);
    closeTo(rotated.bodySway, 0);
    const lean = sample(.5 + span / 4, .5 - span / 6, span, .58);
    for (const mirrored of [true, false]) {
      const p = mapBlendshapes(lean, center, { ...defaults, mirrored });
      closeTo(p.headYaw, 0);
      closeTo(p.headShiftX, mirrored ? .6 : -.6);
      closeTo(p.headShiftY, -.3);
      closeTo(p.bodySway, p.headShiftX * .64);
      const reset = mapBlendshapes(lean, lean.pose, { ...defaults, mirrored });
      closeTo(reset.headShiftX, 0);
      closeTo(reset.headShiftY, 0);
    }
    const partial = mapBlendshapes(readFace(frame({}, .7)), center, defaults);
    closeTo(partial.headShiftX, 0);
    closeTo(partial.headShiftY, 0);
    closeTo(partial.bodySway, 0);
  }
});

test('One-Euro fast channels follow a wink and reset without stale values', () => {
  const filter = new OneEuroFilter();
  const idle = map({});
  const wink = { ...map({ eyeBlinkLeft: 1, jawOpen: 1 }), headYaw: 1 };
  filter.filter(idle, 0, defaults.smoothing);
  const first = filter.filter(wink, 1000 / 30, defaults.smoothing);
  assert.ok(first.mouthOpen > first.headYaw && first.mouthOpen < 1);
  filter.filter(wink, 2000 / 30, defaults.smoothing);
  assert.ok(filter.filter(wink, 100, defaults.smoothing).eyeOpenL < 0.14);
  filter.reset();
  assert.deepEqual(filter.filter(idle, 110, 1), idle);
});

test('60 Hz animation callbacks process 30 distinct video frames per second', async t => {
  const { tracker, video, tick, events, model, writes } = simulatedCamera(t);
  await tracker.start(video);
  for (let i = 1; i <= 60; i++) tick(i * 1000 / 60, Math.floor((i - 1) / 2) / 30);
  assert.equal(model.detectForVideo.mock.callCount(), 30);
  assert.equal(writes.length, 30);
  assert.deepEqual(events.slice(2).map(event => event.fps), [30, 30, 30, 30, 30]);
  tick(1200, video.currentTime);
  assert.equal(tracker.getTelemetry().fps, 0);
  assert.equal(tracker.getTelemetry().faceDetected, false);
});

function simulatedCamera(t) {
  let now = 0;
  const queue = new Map();
  const events = [], writes = [], delegates = [], strokes = [];
  const track = Object.assign(new EventTarget(), { stop: t.mock.fn() });
  const stream = { getTracks: () => [track] };
  const video = { readyState: 2, videoWidth: 640, videoHeight: 480, currentTime: 0,
    style: { visibility: '' }, play: async () => {}, pause() {} };
  const canvas = { getContext: () => ctx };
  const ctx = { canvas, clearRect() {}, fillRect() { this.background = this.fillStyle; },
    beginPath() { this.x = undefined; }, moveTo(x) { this.x ??= x; }, lineTo() {},
    stroke() { strokes.push([this.strokeStyle, this.x]); } };
  const model = { detectForVideo: t.mock.fn(() => frame({ eyeBlinkLeft: 1, jawOpen: 0.1 }, 0.6)), close: t.mock.fn() };
  const devices = { getUserMedia: t.mock.fn(async () => stream) };
  const create = t.mock.method(FaceLandmarker, 'createFromOptions', async (fileset, options) => {
    assert.ok(fileset.wasmBinaryPath.startsWith('/mediapipe/wasm/'));
    assert.equal(options.baseOptions.modelAssetPath, '/mediapipe/face_landmarker.task');
    assert.equal(options.runningMode, 'VIDEO');
    assert.equal(options.numFaces, 1);
    assert.ok(options.outputFaceBlendshapes && options.outputFacialTransformationMatrixes);
    delegates.push(options.baseOptions.delegate);
    if (options.baseOptions.delegate === 'GPU') throw new Error('GPU unavailable');
    return model;
  });
  t.mock.method(performance, 'now', () => now);
  navigator.mediaDevices = devices;
  globalThis.requestAnimationFrame = callback => { queue.set(callback, callback); return callback; };
  globalThis.cancelAnimationFrame = id => queue.delete(id);
  const tracker = createWebcamTracker({ setParams: p => writes.push(p) }, { onTelemetry: e => events.push(e) });
  t.after(() => {
    tracker.destroy();
    delete navigator.mediaDevices;
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  });
  function tick(timeMs, videoTime) {
    now = timeMs;
    video.currentTime = videoTime;
    assert.equal(queue.size, 1);
    const callback = queue.keys().next().value;
    queue.delete(callback);
    callback();
  }
  return { tracker, video, canvas, ctx, model, track, stream, devices, create, tick, queue, strokes, events, writes, delegates };
}

test('offline CPU fallback, privacy, frame deduplication, calibration, telemetry and cleanup', async t => {
  const { tracker, video, canvas, ctx, track, tick, queue, strokes, model, events, writes, devices, delegates } = simulatedCamera(t);
  tracker.setSettings({ privacyMode: true, showOverlay: false });
  await tracker.start(video, canvas);
  assert.deepEqual(devices.getUserMedia.mock.calls[0].arguments[0], {
    video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user', frameRate: { ideal: 30 } }, audio: false,
  });
  assert.deepEqual(delegates, ['GPU', 'CPU']);
  assert.equal(tracker.getTelemetry().delegate, 'CPU');
  assert.equal(ctx.background, '#1c2541');
  assert.equal(video.style.visibility, 'hidden');
  video.readyState = 1;
  tick(10, 0);
  video.readyState = 2;
  video.videoWidth = 0;
  tick(20, 0);
  video.videoWidth = 640;
  tick(30, 0);
  tick(40, 0);
  assert.equal(model.detectForVideo.mock.callCount(), 1);
  assert.equal(writes[0].eyeOpenL, 0);
  closeTo(writes[0].bodySway, -0.17);
  assert.deepEqual(strokes.map(([color]) => color), ['#6382d6', '#e09f35', '#3cb0e5', '#e57c8d']);
  closeTo(strokes[1][1], 0.2 * 640);
  assert.deepEqual(events.map(e => e.status), ['loading', 'running']);
  tick(200, 0.1);
  assert.equal(events.at(-1).fps, 10);
  assert.equal(events.at(-1).faceDetected, true);
  tracker.calibrate();
  tick(220, 0.2);
  closeTo(writes.at(-1).headYaw, 0);
  closeTo(writes.at(-1).bodySway, 0);
  closeTo(writes.at(-1).mouthOpen, 0.005 * 2.15);
  assert.equal(tracker.getTelemetry().calibrated, true);
  tracker.resetCalibration();
  tracker.setSettings({ mirrored: false, privacyMode: false, showOverlay: true });
  tick(255, 0.3);
  assert.equal(video.style.visibility, '');
  closeTo(strokes.at(-3)[1], 0.3 * 640);
  assert.equal(writes.at(-1).eyeOpenR, 0);
  closeTo(writes.at(-1).headYaw, 0.5);
  model.detectForVideo.mock.mockImplementationOnce(() => ({ faceLandmarks: [], facialTransformationMatrixes: [], faceBlendshapes: [] }));
  tick(400, 0.4);
  tracker.calibrate();
  assert.equal(tracker.getTelemetry().faceDetected, false);
  assert.equal(tracker.getTelemetry().calibrated, false);
  const stale = queue.keys().next().value;
  tracker.stop();
  stale();
  assert.equal(queue.size, 0);
  assert.equal(writes.length, 4);
  assert.equal(track.stop.mock.callCount(), 1);
  assert.equal(video.srcObject, null);
  assert.equal(tracker.getTelemetry().status, 'idle');
  await tracker.start(video);
  assert.equal(delegates.length, 2);
  tracker.destroy();
  assert.equal(model.close.mock.callCount(), 1);
});

test('camera errors, retry and unplug report Chinese diagnostics', async t => {
  const { tracker, video, devices, create, track, model, queue } = simulatedCamera(t);
  for (const [name, message] of [['NotAllowedError', /权限/], ['NotFoundError', /未检测到/], ['NotReadableError', /占用/]]) {
    devices.getUserMedia.mock.mockImplementationOnce(async () => { throw new DOMException('', name); });
    await tracker.start(video);
    assert.equal(tracker.getTelemetry().status, 'error');
    assert.match(tracker.getTelemetry().errorMessage, message);
  }
  create.mock.mockImplementationOnce(async () => model);
  await tracker.start(video);
  assert.equal(tracker.getTelemetry().delegate, 'GPU');
  track.dispatchEvent(new Event('ended'));
  assert.equal(tracker.getTelemetry().status, 'error');
  assert.equal(video.srcObject, null);
  assert.equal(queue.size, 0);
});

test('a stream already disconnected on arrival is released before playback', async t => {
  const { tracker, video, track, create, queue } = simulatedCamera(t);
  track.readyState = 'ended';
  await tracker.start(video);
  assert.equal(tracker.getTelemetry().status, 'error');
  assert.match(tracker.getTelemetry().errorMessage, /中断/);
  assert.equal(track.stop.mock.callCount(), 1);
  assert.equal(video.srcObject, null);
  assert.equal(create.mock.callCount(), 0);
  assert.equal(queue.size, 0);
});

test('stop during permission and destroy during model loading release late resources', async t => {
  const { tracker, video, devices, stream, track, create, model, queue, writes } = simulatedCamera(t);
  const permission = Promise.withResolvers();
  devices.getUserMedia.mock.mockImplementationOnce(() => permission.promise);
  const earlier = tracker.start(video);
  tracker.stop();
  permission.resolve(stream);
  await earlier;
  assert.equal(track.stop.mock.callCount(), 1);
  const loading = Promise.withResolvers(), started = Promise.withResolvers();
  create.mock.mockImplementationOnce(() => { started.resolve(); return loading.promise; });
  const later = tracker.start(video);
  await started.promise;
  tracker.destroy();
  loading.resolve(model);
  await later;
  assert.equal(model.close.mock.callCount(), 1);
  assert.equal(track.stop.mock.callCount(), 2);
  assert.equal(tracker.getTelemetry().status, 'idle');
  assert.equal(queue.size + writes.length, 0);
});

test('GPU and CPU failure release the camera, and a retry can start a fresh model', async t => {
  const { tracker, video, track, create, model, tick, queue } = simulatedCamera(t);
  // The default mock rejects GPU. Fail its CPU fallback on the second call as well.
  create.mock.mockImplementationOnce(async () => { throw new Error('Model unavailable'); }, 1);
  await tracker.start(video);
  assert.deepEqual(create.mock.calls.map(call => call.arguments[1].baseOptions.delegate), ['GPU', 'CPU']);
  assert.equal(tracker.getTelemetry().status, 'error');
  assert.match(tracker.getTelemetry().errorMessage, /模型/);
  assert.equal(track.stop.mock.callCount(), 1);
  assert.equal(video.srcObject, null);
  assert.equal(queue.size, 0);

  await tracker.start(video);
  assert.equal(tracker.getTelemetry().status, 'running');
  assert.equal(tracker.getTelemetry().errorMessage, undefined);
  model.detectForVideo.mock.mockImplementationOnce(() => { throw new Error('Inference failed'); });
  tick(20, 0);
  assert.equal(tracker.getTelemetry().status, 'error');
  assert.equal(track.stop.mock.callCount(), 2);
  assert.equal(video.srcObject, null);
  assert.equal(queue.size, 0);
  tracker.destroy();
  assert.equal(model.close.mock.callCount(), 1);
});

test('a permission result from a previous start cannot interrupt a newer capture', async t => {
  const { tracker, video, devices, stream, track, tick, writes } = simulatedCamera(t);
  const previous = Promise.withResolvers();
  const lateTrack = { stop: t.mock.fn() };
  devices.getUserMedia.mock.mockImplementationOnce(() => previous.promise);
  const pending = tracker.start(video);
  tracker.stop();
  await tracker.start(video);
  previous.resolve({ getTracks: () => [lateTrack] });
  await pending;
  assert.equal(lateTrack.stop.mock.callCount(), 1);
  assert.equal(track.stop.mock.callCount(), 0);
  assert.equal(video.srcObject, stream);
  assert.equal(tracker.getTelemetry().status, 'running');
  tick(50, 0);
  assert.equal(writes.length, 1);
});
