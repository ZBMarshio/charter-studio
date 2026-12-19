import { Mesh, MeshGeometry, Rectangle, Texture } from 'pixi.js';
import type { Rect, Vec2 } from '../shared/types';
import type { TailSpineRigHandle, TailSpineRigOptions, TailSpineStepInput } from './tailSpineTypes';

const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
function smooth(x: number) {
  x = clamp(x);
  return x * x * (3 - 2 * x);
}
const wrap = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));

// Work on a coarse lattice for the path only. Keep a zero border for the
// two chamfer sweeps and the eight-neighbour shortest-path search.
export function traceTailSpine(alpha: Uint8Array, f: Rect, pivot: Vec2, n = 32) {
  const h = Math.max(1, Math.floor(Math.min(f.width, f.height) / 36));
  const w = Math.ceil(f.width / h) + 2, rows = Math.ceil(f.height / h) + 2;
  const size = w * rows, d = new Float32Array(size);
  const X = (i: number) => f.x + (i % w - 1) * h + .5;
  const Y = (i: number) => f.y + (Math.floor(i / w) - 1) * h + .5;
  const diag = Math.SQRT2;
  for (let y = 0; y < f.height; y += h) {
    for (let x = 0, i = (y / h + 1) * w + 1; x < f.width; x += h, i++) {
      if (alpha[y * f.width + x] > 16)
        d[i] = Math.min(d[i - 1] + 1, d[i - w] + 1, d[i - w - 1] + diag, d[i - w + 1] + diag);
    }
  }
  let max = 0, seed = 0, nearest = Infinity;
  for (let i = size - w - 1; i >= w; i--) {
    if (!d[i]) continue;
    d[i] = Math.min(d[i], d[i + 1] + 1, d[i + w] + 1, d[i + w + 1] + diag, d[i + w - 1] + diag);
    max = Math.max(max, d[i]);
    if ((d[i] >= d[i - 1] && d[i] >= d[i + 1]) || (d[i] >= d[i - w] && d[i] >= d[i + w])) {
      const score = (X(i) - pivot.x) ** 2 + (Y(i) - pivot.y) ** 2;
      if (score < nearest) { seed = i; nearest = score; }
    }
  }
  if (!seed) return null;
  const cost = new Float64Array(size).fill(Infinity), length = new Float64Array(size);
  const prev = new Int32Array(size), heap = new Int32Array(size), slot = new Int32Array(size);
  const offsets = [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1];
  let count = 1, tip = seed;
  heap[1] = seed;
  cost[seed] = 0;
  while (count) {
    const i = heap[1], last = heap[count--];
    slot[i] = -1;
    if (length[i] > length[tip]) tip = i;
    if (count) {
      let p = 1;
      while (2 * p <= count) {
        let q = 2 * p;
        if (q < count && cost[heap[q + 1]] < cost[heap[q]]) q++;
        if (cost[last] <= cost[heap[q]]) break;
        slot[heap[p] = heap[q]] = p;
        p = q;
      }
      heap[p] = last;
      slot[last] = p;
    }
    for (let j = 0; j < 8; j++) {
      const k = i + offsets[j];
      if (!d[k] || slot[k] < 0) continue;
      const step = j < 4 ? 1 : diag;
      const next = cost[i] + step / (.15 + (d[k] / max) ** 2);
      if (next >= cost[k]) continue;
      cost[k] = next;
      length[k] = length[i] + step;
      prev[k] = i;
      let p = slot[k] || ++count;
      while (p > 1 && cost[heap[p >> 1]] > next) {
        slot[heap[p] = heap[p >> 1]] = p;
        p >>= 1;
      }
      heap[p] = k;
      slot[k] = p;
    }
  }
  const path: number[] = [];
  for (let i = tip; i; i = prev[i]) path.push(i);
  if (path.length < 6) return null;
  path.reverse();
  // Discard the final boundary-seeking spur on a broad, rounded tip.
  path.length = Math.max(6, path.length - Math.round(max * .9));
  // Smooth the medial path with repeated moving averages, extrapolating
  // both caps along the local tangent instead of rounding them inward.
  const end = path.length - 1;
  const radius = Math.max(2, Math.round(end * .055));
  function filter(coord: (i: number) => number) {
    let a = path.map(coord);
    for (let pass = 0; pass < 3; pass++) {
      const b = [];
      for (let i = 0; i <= end; i++) {
        let sum = 0;
        for (let j = i - radius; j <= i + radius; j++)
          sum += j < 0 ? 2 * a[0] - a[-j] : j > end ? 2 * a[end] - a[2 * end - j] : a[j];
        b.push(sum / (2 * radius + 1));
      }
      a = b;
    }
    return a;
  }
  const x = filter(X), y = filter(Y);
  const inside = (x: number, y: number) => x >= f.x && y >= f.y && x < f.x + f.width && y < f.y + f.height &&
    alpha[Math.floor(y - f.y) * f.width + Math.floor(x - f.x)] > 16;
  for (const i of [0, end]) {
    const j = i ? end - radius : radius;
    const a = Math.atan2(y[i] - y[j], x[i] - x[j]);
    let pad = 0;
    while (inside(x[i] + pad * Math.cos(a), y[i] + pad * Math.sin(a))) pad++;
    x[i] += (pad + 22) * Math.cos(a);
    y[i] += (pad + 22) * Math.sin(a);
  }
  const arc = [0];
  for (let i = 1; i <= end; i++) arc.push(arc[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]));
  const restX = [], restY = [];
  for (let k = 0, j = 1; k <= n; k++) {
    const s = arc[end] * k / n;
    while (j < end && arc[j] < s) j++;
    const t = (s - arc[j - 1]) / (arc[j] - arc[j - 1]);
    restX.push(x[j - 1] + t * (x[j] - x[j - 1]));
    restY.push(y[j - 1] + t * (y[j] - y[j - 1]));
  }
  return { restX, restY, inside };
}

export function buildTail(alpha: Uint8Array, frame: Rect, pivot: Vec2, options: TailSpineRigOptions = {}) {
  const n = options.spineSegments ?? 32, m = options.crossColumns ?? 5;
  if (n < 3 || m < 2 || !Number.isInteger(n) || !Number.isInteger(m)) return null;
  const path = traceTailSpine(alpha, frame, pivot, n);
  if (!path) return null;
  const { restX: x, restY: y, inside } = path;
  const array = () => new Float64Array(n + 1);
  const segLen = array(), rest = array(), restDeltaTheta = array(), widthLeft = array(), widthRight = array();
  for (let i = 0; i < n; i++) {
    segLen[i] = Math.hypot(x[i + 1] - x[i], y[i + 1] - y[i]);
    rest[i] = Math.atan2(y[i + 1] - y[i], x[i + 1] - x[i]);
    if (i) {
      restDeltaTheta[i] = wrap(rest[i] - rest[i - 1]);
      rest[i] = rest[i - 1] + restDeltaTheta[i];
    }
  }
  function tangent(a: Float64Array, i: number) {
    return i === 0 ? a[0] : i === n ? a[n - 1] : (a[i - 1] + a[i]) * .5;
  }

  // On thick hooks, spread the section fan over the arc to avoid
  // converging inside opaque fur. Segment angles are already unwrapped.
  // Measure the shaft, not the canvas bounds: a diagonal slim tail can
  // occupy a nearly square frame. Avoid the bell and the recurved tip.
  const arcLength = segLen.reduce((sum, length) => sum + length, 0);
  let diameterSum = 0;
  for (const s of [.25, .32, .39]) {
    const i = Math.round(s * n);
    const a = tangent(rest, i), nx = -Math.sin(a), ny = Math.cos(a);
    for (const sign of [-1, 1]) {
      for (let r = 0; inside(x[i] + sign * r * nx, y[i] + sign * r * ny); r += 2)
        diameterSum += 2;
    }
  }
  const broad = diameterSum / 3 > arcLength * .17;
  // Keep the original asymmetric swing limits for tails already spanning
  // the legs. Their horizontal reach is independent of their thickness.
  const wideStance = frame.width / frame.height > .9;
  const diagonal = wideStance && !broad;
  const windowSize = Math.round(.22 * n);
  function normalAngle(a: Float64Array, i: number) {
    if (!broad) return tangent(a, i);
    let sum = 0;
    for (let k = -windowSize; k <= windowSize; k++) sum += tangent(a, clamp(i + k, 0, n));
    const average = sum / (2 * windowSize + 1);
    const linear = a[0] + (a[n - 1] - a[0]) * i / n;
    return average + .65 * (linear - average);
  }
  const restTx = array(), restTy = array(), restNx = array(), restNy = array();
  // Bridge short alpha gaps in the fluffy silhouette, then include a
  // transparent margin. Adjacent samples also cover both rounded caps.
  for (let i = 0; i <= n; i++) {
    const a = normalAngle(rest, i);
    restTx[i] = restNy[i] = Math.cos(a);
    restTy[i] = Math.sin(a);
    restNx[i] = -restTy[i];
    for (const sign of [-1, 1]) {
      let r = 0;
      const nx = sign * restNx[i], ny = sign * restNy[i];
      for (let t = 0; t <= r + 26; t += 2) if (inside(x[i] + t * nx, y[i] + t * ny)) r = t + 1;
      (sign < 0 ? widthLeft : widthRight)[i] = r + 10;
    }
  }

  const positions = new Float32Array((n + 1) * m * 2), uvs = new Float32Array(positions.length);
  const indices = new Uint32Array(n * (m - 1) * 6);
  for (let i = 0, j = 0; i < n * m; i++) {
    if (i % m !== m - 1) {
      indices.set([i, i + m, i + 1, i + 1, i + m, i + m + 1], j);
      j += 6;
    }
  }
  const angles = array(), section = array(), left = array(), right = array(), stiffness = array();
  const range = options.bellRange;
  const bellLock = broad ? .38 : .86;
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    stiffness[i] = range?.length ? 1 - bellLock * smooth(1 + Math.min(s - range[0], range[1] - s) / .06) : 1;
  }

  // The exact distance to the intersection of two successive normal rays
  // bounds BOTH corner triangles. Ease into that bound before they meet.
  function limit(r: number, bound: number) {
    const start = .93 * bound;
    return r <= start ? r : start + .06 * bound * Math.tanh((r - start) / (.06 * bound));
  }
  const minArea = new Float32Array(indices.length / 3);
  const centerColOffset = 2 * Math.floor(m / 2);
  // Project signed area constraints along their gradients on BOTH left and right fur sides.
  // Only non-center columns move, leaving the central integrated spine 100% inextensible.
  function guardAreas(init: boolean) {
    const p = positions, stride = 2 * m;
    let error = 0;
    for (let j = 0; j < indices.length; j += 3) {
      const a = 2 * indices[j], b = 2 * indices[j + 1], c = 2 * indices[j + 2];
      const area = (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[a]);
      if (init) { minArea[j / 3] = .18 * area; continue; }
      const deficit = minArea[j / 3] - area;
      if (deficit <= 0) continue;
      error = Math.max(error, deficit);
      const ma = a % stride !== centerColOffset, mb = b % stride !== centerColOffset, mc = c % stride !== centerColOffset;
      const ax = ma ? p[b + 1] - p[c + 1] : 0, ay = ma ? p[c] - p[b] : 0;
      const bx = mb ? p[c + 1] - p[a + 1] : 0, by = mb ? p[a] - p[c] : 0;
      const cx = mc ? p[a + 1] - p[b + 1] : 0, cy = mc ? p[b] - p[a] : 0;
      const t = deficit / (ax * ax + ay * ay + bx * bx + by * by + cx * cx + cy * cy + 1e-8);
      p[a] += ax * t;
      p[a + 1] += ay * t;
      p[b] += bx * t;
      p[b + 1] += by * t;
      p[c] += cx * t;
      p[c + 1] += cy * t;
    }
    return error;
  }
  const edgeLimit = new Float32Array(positions.length);
  function draw(input?: TailSpineStepInput) {
    for (let i = 0; i <= n; i++) {
      section[i] = normalAngle(angles, i);
      const l = Math.max(0, i - 1), r = Math.min(n, i + 1);
      left[i] = Math.max(widthLeft[l], widthLeft[i], widthLeft[r]);
      right[i] = Math.max(widthRight[l], widthRight[i], widthRight[r]);
    }
    for (let i = 0; i < n; i++) {
      const turn = Math.sin(section[i + 1] - section[i]);
      if (Math.abs(turn) < 1e-6) continue;
      const side = turn > 0 ? right : left;
      const radius = segLen[i] / Math.abs(turn);
      side[i] = limit(side[i], radius * Math.cos(angles[i] - section[i + 1]));
      side[i + 1] = limit(side[i + 1], radius * Math.cos(angles[i] - section[i]));
    }

    const pivotNow = input?.pivot ?? pivot;
    const rotation = angles[0] - rest[0];
    const dx = x[0] - pivotNow.x, dy = y[0] - pivotNow.y;
    let cx = pivotNow.x + dx * Math.cos(rotation) - dy * Math.sin(rotation);
    let cy = pivotNow.y + dx * Math.sin(rotation) + dy * Math.cos(rotation);
    for (let i = 0, j = 0; i <= n; i++) {
      const nx = -Math.sin(section[i]), ny = Math.cos(section[i]);
      for (let col = 0; col < m; col++, j += 2) {
        const w = 2 * col / (m - 1) - 1;
        const r = w * (w < 0 ? left[i] : right[i]);
        const px = cx + nx * r, py = cy + ny * r;
        positions[j] = px;
        positions[j + 1] = py;
        if (!input) {
          uvs[j] = (px - frame.x) / frame.width;
          uvs[j + 1] = (py - frame.y) / frame.height;
        }
      }
      cx += segLen[i] * Math.cos(angles[i]);
      cy += segLen[i] * Math.sin(angles[i]);
    }

    if (!input) return;
    const stride = m * 2;

    // Over-relaxed distance projections on the original concave side.
    // Stop immediately for a pose that already satisfies both constraints.
    for (let pass = 0; pass < 80; pass++) {
      let excess = 0;
      for (let i = 0; i < n; i++) for (let c = Math.floor(m / 2) + 1; c < m; c++) {
        const a = i * stride + c * 2, b = a + stride;
        const dx = positions[b] - positions[a], dy = positions[b + 1] - positions[a + 1];
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len <= edgeLimit[a]) continue;
        excess = Math.max(excess, len - edgeLimit[a]);
        const t = .87 * (len - edgeLimit[a]) / len;
        positions[a] += dx * t;
        positions[a + 1] += dy * t;
        positions[b] -= dx * t;
        positions[b + 1] -= dy * t;
      }
      if (guardAreas(false) < .01 && excess < .001) break;
    }
    for (let j = 0; j < positions.length; j += 2)
      input.transformBodyPoint(positions[j], positions[j + 1], positions, j);
  }
  angles.set(rest);
  draw();
  guardAreas(true);
  for (let i = 0; i < positions.length - 2 * m; i += 2)
    edgeLimit[i] = 1.9 * Math.hypot(positions[i] - positions[i + 2 * m], positions[i + 1] - positions[i + 2 * m + 1]);

  let curlState = 1, velocity = 0, inertia = 0, speed = 0, flick = Infinity;
  function reset(value = 1) {
    curlState = clamp(value, 0, 1);
    velocity = inertia = speed = 0;
    flick = Infinity;
  }
  function triggerFlick() { flick = 0; }
  function whip(time: number, s: number, count: number) {
    const phase = (time - .115 * s) * 3.05;
    if (phase < 0 || phase >= count) return 0;
    const t = phase % 1;
    const pulse = t < .28 ? smooth(t / .28) : t < .78 ? 1 - 1.18 * smooth((t - .28) / .5) : -.18 * (1 - smooth((t - .78) / .22));
    return (.125 + .53 * s * s) * pulse;
  }
  // Estimate natural upper-shaft emergence angle so curl=0 drapes smoothly outside the left leg
  // and comfortably above Chibi's shoes without any reverse-bend kink.
  let shaftSum = 0, shaftCount = 0;
  for (let i = 3; i <= Math.min(10, n - 1); i++) {
    shaftSum += rest[i];
    shaftCount++;
  }
  const naturalShaft = shaftCount ? shaftSum / shaftCount : Math.PI / 2 + .28;
  const drapeAngle = diagonal ? Math.PI / 2 + .47 : broad
    ? Math.min(Math.PI / 2 + .78, Math.max(Math.PI / 2 + .7, naturalShaft + .24))
    : Math.max(Math.PI / 2 + .34, naturalShaft + .06);

  // Redistribute the uncurl angle rejected by the rigid silver bell over the free distal hook.
  const relaxed = array(), hook = array();
  let heading = rest[0], lost = 0, weight = 0;
  for (let i = 0; i < n; i++) {
    const s = i / n;
    heading += restDeltaTheta[i];
    const sweep = diagonal ? .14 * Math.sin((s - .62) * Math.PI * 2) : 0;
    relaxed[i] = (drapeAngle + sweep - heading) * smooth((s - .32) / .36);
    hook[i] = smooth((s - .42) / .56);
    if (i) {
      lost += (relaxed[i] - relaxed[i - 1]) * (1 - stiffness[i]);
      weight += (hook[i] - hook[i - 1]) * stiffness[i];
    }
  }
  function update(input: TailSpineStepInput) {
    const dt = clamp(input.dtSec, 0, .1), time = input.elapsedSec;
    const target = clamp(input.tailTipCurl, 0, 1);
    const force = clamp(-.045 * input.velSway - .02 * input.velYaw - .015 * input.velRoll - .05 * input.bodySway, -.24, .24);
    if (!input.physicsEnabled) inertia = speed = 0;
    for (let remaining = dt; remaining > 0; remaining -= 1 / 120) {
      const h = Math.min(remaining, 1 / 120);
      velocity += h * (121 * (target - curlState) - 17.16 * velocity);
      curlState += velocity * h;
      if (input.physicsEnabled) {
        speed += h * (80 * (force - inertia) - 13 * speed);
        inertia += speed * h;
      }
    }
    const uncurl = 1 - clamp(curlState, 0, 1);
    const bend = (lost * uncurl) / Math.max(.001, weight);
    const swingIn = clamp(input.tailSwing, -1, 1);
    const baseSwing = wideStance
      ? (swingIn < 0 ? -.78 * swingIn : -.14 * swingIn)
      : -.96 * swingIn;
    const leftSideKeep = 1 - smooth((swingIn - .02) / .38);
    const shaftOutward = uncurl * (wideStance ? .08 : .12) * leftSideKeep;
    const cycle = time % 3.8, second = cycle >= 1.85;
    let bias = 0, previous = 0;
    for (let i = 0; i < n; i++) {
      const s = i / n;
      let wave = (baseSwing + shaftOutward) * (.94 + .06 * smooth(s / .1)) + inertia * s;
      switch (input.tailMode) {
        case 'idle':
          wave += .056 * Math.sin(2.388 * time - .87 * s) + .023 * Math.sin(4.461 * time - .87 * s);
          break;
        case 'happy':
          wave += .244 * (1 + .2 * clamp(input.mouthSmile)) * (1 + .32 * s) * Math.sin(6.597 * time - 3.8 * s);
          break;
        case 'impatient':
          wave += whip(second ? cycle - 1.85 : cycle, s, second ? 3 : 2);
          break;
      }
      wave += whip(flick, s, 2);
      // Integrate differences, so a rigid window carries upstream rotation.
      const offset = uncurl * relaxed[i] + bend * hook[i] + wave;
      bias += (offset - previous) * (i ? stiffness[i] : 1);
      previous = offset;
      angles[i] = rest[i] + bias;
    }
    flick += dt;
    draw(input);
  }
  return {
    positions, uvs, indices, segLen, restDeltaTheta, restX: x, restY: y, restTx, restTy, restNx, restNy, widthLeft, widthRight,
    update, reset, triggerFlick, get curlState() { return curlState; }
  };
}

export function createTailSpineRig(fullTexture: Texture, bbox: Rect, pivot: Vec2,
  canvasWidth: number, canvasHeight: number, options?: TailSpineRigOptions): TailSpineRigHandle | null {
  if (typeof document === 'undefined') return null;
  const x = Math.max(0, Math.floor(bbox.x) - 6), y = Math.max(0, Math.floor(bbox.y) - 6);
  const width = Math.min(canvasWidth, Math.ceil(bbox.x + bbox.width) + 6) - x;
  const height = Math.min(canvasHeight, Math.ceil(bbox.y + bbox.height) + 6) - y;
  if (width <= 0 || height <= 0) return null;
  const frame = new Rectangle(x, y, width, height);
  const alpha = new Uint8Array(width * height);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(fullTexture.source.resource as CanvasImageSource, x, y, width, height, 0, 0, width, height);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
  } catch { return null; }
  const rig = buildTail(alpha, frame, pivot, options);
  if (!rig) return null;
  const texture = new Texture({ source: fullTexture.source, frame });
  const geometry = new MeshGeometry({ positions: rig.positions, uvs: rig.uvs, indices: rig.indices });
  const mesh = new Mesh({ geometry, texture });
  mesh.position.set(0, 0);
  const buffer = geometry.getBuffer('aPosition');
  return {
    mesh, reset: rig.reset, triggerFlick: rig.triggerFlick,
    update(input) { rig.update(input); buffer.update(); },
    destroy() { mesh.destroy(); geometry.destroy(); texture.destroy(false); }
  };
}
