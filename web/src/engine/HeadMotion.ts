import type { AvatarParams, StageOptions, Vec2 } from '../shared/types';
import { clamp, PoseSpringBuffer, softKneeSigned } from './BezierFFD.ts';

/** One input sample passes through one pose spring. In particular the mouse
 * target should not get a second low-pass filter before it reaches the head. */
export function aimAtPointer(target: AvatarParams, pointer: Vec2): void {
  const x = clamp(pointer.x, -1, 1);
  const y = clamp(pointer.y, -1, 1);
  target.eyeBallX = x;
  target.eyeBallY = -y * .95;
  target.headYaw = x * .82;
  target.headPitch = -y * .45;
  target.headRoll = x * .075;
  target.headShiftX = 0;
  target.headShiftY = 0;
  target.bodySway = 0;
}

export class HeadMotion {
  private readonly yaw = new PoseSpringBuffer();
  private readonly pitch = new PoseSpringBuffer();
  private readonly roll = new PoseSpringBuffer();
  private readonly lateral = new PoseSpringBuffer();
  private readonly vertical = new PoseSpringBuffer();
  private readonly sway = new PoseSpringBuffer();
  private readonly neck = new PoseSpringBuffer();
  private readonly shoulder = new PoseSpringBuffer();

  get neckYaw(): number { return this.neck.value; }

  reset(): void {
    for (const spring of [this.yaw, this.pitch, this.roll, this.lateral, this.vertical, this.sway, this.neck, this.shoulder]) {
      spring.reset(0);
    }
  }

  step(target: AvatarParams, pose: AvatarParams, options: StageOptions, dt: number): void {
    const webcam = options.trackingMode === 'webcam';
    const mouse = options.trackingMode === 'mouse';
    const frequency = webcam ? 4.8 : mouse ? 2.65 : 2.45;
    const damping = webcam ? .96 : .90;
    // Brake only when moving away from the new target. This keeps very fast
    // left-right reversals responsive without snapping the rendered position.
    if ((target.headYaw - this.yaw.value) * this.yaw.velocity < 0) {
      this.yaw.velocity *= Math.exp(-32 * dt);
    }
    pose.headYaw = this.yaw.step(target.headYaw, dt, frequency, damping);
    pose.headPitch = this.pitch.step(target.headPitch, dt, frequency, damping);
    pose.headRoll = this.roll.step(target.headRoll, dt, webcam ? 4.2 : 2.15, damping);
    pose.headShiftX = this.lateral.step(target.headShiftX, dt, webcam ? 4 : 2.55, .96);
    pose.headShiftY = this.vertical.step(target.headShiftY, dt, webcam ? 4 : 2.55, .96);

    this.neck.step(softKneeSigned(pose.headYaw), dt, webcam ? 3.4 : 2.2, .93);
    // Keep the clavicle quiet during small glances. Start the shoulder from
    // the filtered neck pose so it cannot anticipate a quick look or reversal.
    const excess = Math.max(0, Math.abs(this.neckYaw) - .34);
    const follow = Math.sign(this.neckYaw) * excess * excess * .66;
    const shoulder = this.shoulder.step(options.physicsEnabled ? follow : 0, dt, 1.75, .94);
    const sway = this.sway.step(target.bodySway, dt, webcam ? 2.65 : 1.65, damping);
    pose.bodySway = clamp(sway + (options.physicsEnabled ? shoulder : 0), -1, 1);
  }
}
