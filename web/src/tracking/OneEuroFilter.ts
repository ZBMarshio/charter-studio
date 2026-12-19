import type { TrackedParams } from './blendshapeMapper';

const fastChannels = new Set<keyof TrackedParams>([
  'eyeOpenL', 'eyeOpenR', 'eyeBallX', 'eyeBallY', 'mouthOpen',
]);

type Channel = { raw: number; value: number; velocity: number };

function alpha(dt: number, cutoff: number): number {
  const s = 2 * Math.PI * dt * cutoff;
  return s / (1 + s);
}

/** Independent One-Euro state per parameter, with one clock for the whole video frame. */
export class OneEuroFilter {
  private readonly channels = new Map<keyof TrackedParams, Channel>();
  private lastTime = 0;

  reset(): void {
    this.channels.clear();
    this.lastTime = 0;
  }

  filter(input: TrackedParams, timeMs: number, smoothing: number): TrackedParams {
    const dt = Math.max((timeMs - this.lastTime) / 1000, 0.001);
    this.lastTime = timeMs;
    const velocityAlpha = alpha(dt, 1);
    const minCutoff = 0.8 + (1 - smoothing) * 3.4;
    const beta = 0.03 + (1 - smoothing) * 0.16;
    const output = { ...input };

    for (const key of Object.keys(input) as (keyof TrackedParams)[]) {
      const raw = input[key];
      const channel = this.channels.get(key);
      if (!channel) {
        this.channels.set(key, { raw, value: raw, velocity: 0 });
        continue;
      }
      const derivative = (raw - channel.raw) / dt;
      channel.raw = raw;
      channel.velocity += velocityAlpha * (derivative - channel.velocity);
      const fast = fastChannels.has(key);
      // Leave the resting cutoff unchanged. A deliberate turn or lean can
      // pass through faster without amplifying small stationary jitter.
      const movingHead = key === 'headYaw' || key === 'headShiftX' || key === 'headShiftY';
      const speedGain = fast ? 2.2 : movingHead ? 3.2 : 1;
      const cutoff = minCutoff * (fast ? 1.8 : 1) + beta * speedGain * Math.abs(channel.velocity);
      channel.value += alpha(dt, cutoff) * (raw - channel.value);
      output[key] = channel.value;
    }
    return output;
  }
}
