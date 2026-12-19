import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { buildTail, traceTailSpine } from './TailSpineMesh.ts';

function decode(path, frame) {
  const png = readFileSync(new URL('../../../assets/' + path + 'layers/01_tail.png', import.meta.url));
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  assert.deepEqual([...png.subarray(24, 29)], [8, 6, 0, 0, 0]);
  const chunks = [];
  for (let i = 8; i < png.length;) {
    const size = png.readUInt32BE(i);
    if (png.toString('ascii', i + 4, i + 8) === 'IDAT') chunks.push(png.subarray(i + 8, i + 8 + size));
    i += size + 12;
  }
  const data = inflateSync(Buffer.concat(chunks));
  const alpha = new Uint8Array(frame.width * frame.height);
  const stride = width * 4 + 1;
  for (let y = 0; y < height; y++) {
    const filter = data[y * stride];
    assert.ok(filter <= 4);
    for (let x = 0, i = y * stride + 1; x < width * 4; x++, i++) {
      const a = x >= 4 ? data[i - 4] : 0;
      const b = y ? data[i - stride] : 0;
      const c = y && x >= 4 ? data[i - stride - 4] : 0;
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      data[i] += filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : paeth;
      if (x % 4 !== 3 || data[i] <= 16) continue;
      const u = (x >> 2) - frame.x, v = y - frame.y;
      if (u < 0 || u >= frame.width || v < 0 || v >= frame.height) throw Error('outside crop');
      alpha[v * frame.width + u] = data[i];
    }
  }
  return alpha;
}

function fixture(path, x, y, width, height, pivot, bellRange) {
  const frame = { x, y, width, height };
  const alpha = decode(path, frame);
  const spine = traceTailSpine(alpha, frame, pivot);
  assert.ok(spine);
  const rig = buildTail(alpha, frame, pivot, { bellRange });
  assert.ok(rig);

  const times = [];
  for (let j = 0; j < 25; j++) {
    const now = performance.now();
    buildTail(alpha, frame, pivot, { bellRange });
    times.push(+(performance.now() - now).toFixed(2));
  }
  assert.ok(times.sort((a, b) => a - b)[12] < 5);
  return { rig, frame, alpha, pivot };
}
const skins = [
  fixture('models/winter_coat/', 450, 1270, 651, 1039, { x: 999.15, y: 1430.05 }, [.66, .78]),
  fixture('models/chibi/', 312, 2278, 513, 447, { x: 743.85, y: 2349.25 }, [.46, .58])
];

function coverage({ rig: { positions: p, indices }, alpha, frame }) {
  const covered = new Uint8Array(alpha.length);
  for (let i = 0; i < indices.length; i += 3) {
    const v = [...indices.slice(i, i + 3)];
    const x = v.map(k => p[k * 2] - frame.x - .5), y = v.map(k => p[k * 2 + 1] - frame.y - .5);
    for (let b = Math.max(0, Math.ceil(Math.min(...y))); b <= Math.min(frame.height - 1, Math.max(...y)); b++)
      for (let a = Math.max(0, Math.ceil(Math.min(...x))); a <= Math.min(frame.width - 1, Math.max(...x)); a++)
        if (v.every((_, j) => {
          const k = (j + 1) % 3;
          return (x[k] - x[j]) * (b - y[j]) >= (y[k] - y[j]) * (a - x[j]);
        })) covered[b * frame.width + a] = 1;
  }
  let total = 0, missing = 0;
  for (let i = 0; i < alpha.length; i++) if (alpha[i] > 20) {
    total++;
    if (!covered[i]) {
      missing++;
    }
  }
  assert.ok(total > 100000);
  return missing;
}

function input({ pivot }) {
  return {
    pivot, dtSec: 1 / 120, elapsedSec: 0, tailMode: 'manual', physicsEnabled: false,
    tailSwing: 0, tailTipCurl: 1, velYaw: 0, velSway: 0, velRoll: 0, bodySway: 0, mouthSmile: 0,
    scale: 1, headYaw: 0, breathWave: 0,
    transformBodyPoint(x, y, out, j) { out[j] = x; out[j + 1] = y; }
  };
}
const center = i => 10 * i + 4;
function distance(p, a, b) { return Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1]); }
function angle(p, i) {
  const j = center(i);
  return Math.atan2(p[j + 11] - p[j + 1], p[j + 10] - p[j]);
}
const wrap = x => Math.atan2(Math.sin(x), Math.cos(x));
function positive({ positions: p, indices }) {
  for (let j = 0; j < indices.length; j += 3) {
    const a = 2 * indices[j], b = 2 * indices[j + 1], c = 2 * indices[j + 2];
    const cross = (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]);
    if (!(cross > 0)) assert.fail('triangle ' + j / 3 + ' area ' + cross);
  }
}

test('两套原图逐像素覆盖与等弧长左上尾尖', () => {
  for (const skin of skins) {
    const { rig, frame } = skin;
    const { restX, restY, segLen } = rig;
    assert.equal(restX.length, 33);
    const mean = segLen.reduce((a, b) => a + b) / 32;
    for (let i = 0; i < 32; i++) assert.ok(Math.abs(segLen[i] / mean - 1) < .02);
    assert.ok(restX[32] < frame.x + .32 * frame.width);
    assert.ok(restY[32] < Math.max(...restY) - .14 * frame.height);
    positive(rig);
    assert.equal(coverage(skin), 0);
  }
});

test('默认姿态与 UV 逐顶点重合', () => {
  for (const skin of skins) {
    const { rig, frame } = skin;
    rig.reset();
    rig.update(input(skin));
    rig.positions.forEach((v, j) => assert.ok(Math.abs(v - (j % 2 ? frame.y + rig.uvs[j] * frame.height : frame.x + rig.uvs[j] * frame.width)) < .001));
  }
});

test('摆角两端与中位保长', () => {
  for (const skin of skins) {
    const { rig } = skin;
    rig.reset();
    for (const tailSwing of [-1, 0, 1]) {
      rig.update({ ...input(skin), tailSwing });
      positive(rig);
      let length = 0;
      for (let i = 0; i < 32; i++) length += distance(rig.positions, center(i), center(i + 1));
      assert.ok(Math.abs(length / rig.segLen.reduce((a, b) => a + b) - 1) < .015);
    }
  }
});

test('卷尾与舒展下垂平滑弹簧过渡且不翻面', () => {
  for (const skin of skins) {
    const { rig } = skin, state = input(skin);
    rig.reset();
    rig.update(state);
    const p = rig.positions, original = p.slice();
    assert.ok(p[324] < p[4]);
    for (const goal of [0, 1]) {
      state.tailTipCurl = goal;
      for (let i = 0; i < 120; i++) {
        const before = rig.curlState;
        rig.update(state);
        assert.ok(Math.abs(rig.curlState - before) < .09);
        positive(rig);
        for (let j = 6; j < 320; j += 10) for (const a of [j, j + 2])
          assert.ok(distance(p, a, a + 10) < 2 * distance(original, a, a + 10));
      }
      assert.ok(Math.abs(rig.curlState - goal) < .002);
      let elbowRightX = -Infinity;
      for (let k = 8; k <= 24; k++) {
        elbowRightX = Math.max(elbowRightX, p[center(k)]);
      }
      if (goal === 1) {
        assert.ok(p[324] < elbowRightX - 90, 'curled pose places tip well left of shaft');
      }
      if (goal === 0) {
        const tipAng = angle(p, 31);
        assert.ok(tipAng > Math.PI / 2 && tipAng < Math.PI / 2 + 1.0, 'relaxed tip drapes naturally downward-left');
        let maxMeshY = 0;
        for (let yIdx = 1; yIdx < p.length; yIdx += 2) maxMeshY = Math.max(maxMeshY, p[yIdx]);
        assert.ok(maxMeshY < 2875, `expected tail mesh above floor 2875, got ${maxMeshY}`);
      }
    }
  }
});

test('针织常服斜长尾：原图覆盖、卷曲切换及四种摆动下尾身不鼓包', () => {
  const path = 'models/casual_knit/';
  const config = JSON.parse(readFileSync(new URL('../../../assets/' + path + 'layers/rig_config.json', import.meta.url)));
  const { bbox, pivot } = config.layers.find(layer => layer.id === 'tail');
  const frame = { x: bbox.x - 6, y: bbox.y - 6, width: bbox.width + 12, height: bbox.height + 12 };
  const alpha = decode(path, frame);
  const rig = buildTail(alpha, frame, pivot);
  assert.ok(rig);
  assert.equal(coverage({ rig, frame, alpha }), 0);
  const p = rig.positions;
  // Only the component perpendicular to the local spine measures visible thickness.
  function thickness(i) {
    const a = center(i), theta = angle(p, i);
    return Math.abs((p[a + 5] - p[a - 3]) * Math.cos(theta) -
      (p[a + 4] - p[a - 4]) * Math.sin(theta));
  }
  const original = Array.from({ length: 24 }, (_, i) => thickness(i));
  for (const tailMode of ['manual', 'idle', 'happy', 'impatient']) {
    rig.reset();
    const state = { ...input({ pivot }), tailMode, physicsEnabled: true };
    for (let i = 0; i < 480; i++) {
      state.elapsedSec = i / 120;
      state.tailSwing = Math.sin(i / 30);
      state.tailTipCurl = Math.floor(i / 120) % 2;
      if (i === 240) rig.triggerFlick();
      rig.update(state);
      positive(rig);
      for (let j = 10; j < 24; j++) {
        const ratio = thickness(j) / original[j];
        assert.ok(Math.abs(ratio - 1) < .12, tailMode + ' section ' + j + ' width ratio ' + ratio);
      }
    }
  }
});

test('银铃铛区曲率变化和截面比例', () => {
  const skin = skins[0], { rig } = skin, state = input(skin);
  rig.reset();
  rig.update(state);
  const p = rig.positions, rest = p.slice();
  for (const goal of [0, 1]) {
    state.tailTipCurl = goal;
    for (let j = 0; j < 120; j++) {
      rig.update(state);
      let bell = 0, tip = 0;
      for (let i = 22; i <= 31; i++) {
        const change = Math.abs(wrap(angle(p, i) - angle(p, i - 1) - rig.restDeltaTheta[i]));
        if (i <= 24) {
          bell += change;
          const ratio = q => distance(q, i * 10, i * 10 + 8) / distance(q, center(i), center(i + 1));
          assert.ok(Math.abs(ratio(p) / ratio(rest) - 1) < .04);
        } else tip += change;
      }
      if (tip > .001) assert.ok(bell / 3 < .25 * tip / 7, String(bell / 3 / (tip / 7)));
    }
  }
});

test('间歇快抽与单次双甩的角速度、横向速度和停顿', () => {
  for (const skin of skins) for (const mode of ['impatient', 'manual']) {
    const { rig } = skin, state = input(skin), p = rig.positions;
    rig.reset();
    rig.update(state);
    state.tailMode = mode;
    if (mode === 'manual') rig.triggerFlick();
    let root = 0, tip = 0, vRoot = 0, vTip = 0, pause = 0, longest = 0, peaks = 0, above = false;
    for (let i = 0; i < 456; i++) {
      const a = angle(p, 3), b = angle(p, 31), x = p[44], y = p[324];
      state.elapsedSec = i / 120;
      rig.update(state);
      positive(rig);
      root = Math.max(root, Math.abs(wrap(angle(p, 3) - a)));
      const speed = Math.abs(wrap(angle(p, 31) - b)) * 120;
      tip = Math.max(tip, speed / 120);
      vRoot = Math.max(vRoot, Math.abs(p[44] - x));
      vTip = Math.max(vTip, Math.abs(p[324] - y));
      pause = speed < .05 ? pause + 1 : 0;
      longest = Math.max(pause, longest);
      const high = wrap(angle(p, 31) - angleFromRest(rig, 31)) > .3;
      if (high && !above) peaks++;
      above = high;
    }
    assert.ok(root > 0 && tip > 2.5 * root && vTip > 2.2 * vRoot);
    assert.ok(longest > 95);
    assert.equal(peaks, mode === 'manual' ? 2 : 5);
    if (mode === 'manual') assert.ok(pause > 300);
    // Exercise overlapping impulses, live pivot edits and curl under tracking.
    state.physicsEnabled = true;
    state.velSway = 2;
    state.pivot = { x: skin.pivot.x + 8, y: skin.pivot.y - 4 };
    for (const drive of ['idle', 'happy', 'impatient']) {
      state.tailMode = drive;
      rig.triggerFlick();
      for (let i = 0; i < 240; i++) {
        state.elapsedSec = i / 120;
        state.tailSwing = Math.sin(i / 45);
        state.tailTipCurl = i < 120 ? 0 : 1;
        rig.update(state);
        positive(rig);
      }
    }
  }
});
function angleFromRest({ restX: x, restY: y }, i) {
  return Math.atan2(y[i + 1] - y[i], x[i + 1] - x[i]);
}
