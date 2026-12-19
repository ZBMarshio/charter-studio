import type { Vec2 } from '../shared/types';

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

export interface SensingZoneInput {
  cursorX: number;
  cursorY: number;
  stageX: number;
  stageY: number;
  stageW: number;
  stageH: number;
  workAreaWidth: number;
  workAreaHeight: number;
  wasInZone: boolean;
}

export interface SensingZoneResult {
  inZone: boolean;
  nx: number;
  ny: number;
  zoneRx: number;
  zoneRy: number;
}

/**
 * Evaluates a localized elliptical sensing zone around the avatar widget
 * (area kept under ~1/4 of screen workArea for face/half presets) with
 * boundary hysteresis so resting near the border never flickers.
 */
export function evaluateLocalSensingZone(input: SensingZoneInput): SensingZoneResult {
  const { stageX, stageY, stageW, stageH, workAreaWidth, workAreaHeight, cursorX, cursorY, wasInZone } = input;
  const originX = stageX + stageW * 0.5;
  const originY = stageY + stageH * 0.45;

  const maxRx = Math.max(stageW * 0.62, workAreaWidth * 0.25);
  const maxRy = Math.max(stageH * 0.62, workAreaHeight * 0.25);
  const zoneRx = Math.min(maxRx, Math.max(stageW * 0.8 + 88, workAreaWidth * 0.22));
  const zoneRy = Math.min(maxRy, Math.max(stageH * 0.72 + 76, workAreaHeight * 0.22));

  const ux = (cursorX - originX) / Math.max(1, zoneRx);
  const uy = (cursorY - originY) / Math.max(1, zoneRy);
  const dist = Math.hypot(ux, uy);

  const threshold = wasInZone ? 1.08 : 1.0;
  if (dist > threshold) {
    return { inZone: false, nx: 0, ny: 0, zoneRx, zoneRy };
  }

  return {
    inZone: true,
    nx: clamp(ux * 1.04, -1, 1),
    ny: clamp(uy * 1.04, -1, 1),
    zoneRx,
    zoneRy,
  };
}

/**
 * Organic pointer-follow reaction filter:
 * - Soft S-curve engagement ramp on sudden entry (~0.48s) so gaze notices & turns smoothly instead of snapping.
 * - Graceful S-curve return to neutral (~0.68s) when cursor leaves the localized sensing zone.
 * - Speed-capped pursuit inside the zone so rapid mouse flicks stay natural and silky.
 */
export class PointerFollowFilter {
  private rawTarget: Vec2 = { x: 0, y: 0 };
  private current: Vec2 = { x: 0, y: 0 };
  private active = false;
  private engagement = 0;

  public setTarget(nx: number, ny: number, active = true): void {
    this.active = active;
    if (active) {
      this.rawTarget.x = clamp(nx, -1.05, 1.05);
      this.rawTarget.y = clamp(ny, -1.05, 1.05);
    }
  }

  public setActive(active: boolean): void {
    this.active = active;
  }

  public reset(): void {
    this.rawTarget.x = 0;
    this.rawTarget.y = 0;
    this.current.x = 0;
    this.current.y = 0;
    this.active = false;
    this.engagement = 0;
  }

  public get value(): Readonly<Vec2> {
    return this.current;
  }

  public get engagementLevel(): number {
    return this.engagement;
  }

  public step(dtSec: number): Readonly<Vec2> {
    const dt = clamp(dtSec, 0.001, 0.05);

    if (this.active) {
      this.engagement = Math.min(1, this.engagement + dt * 2.1);
    } else {
      this.engagement = Math.max(0, this.engagement - dt * 1.45);
    }

    const w = smoothstep01(this.engagement);
    const goalX = this.rawTarget.x * w;
    const goalY = this.rawTarget.y * w;

    // Gentle exponential pursuit with maximum angular slew-rate cap
    const ease = 1 - Math.exp(-dt * (this.active ? 7.2 : 5.5));
    let stepX = (goalX - this.current.x) * ease;
    let stepY = (goalY - this.current.y) * ease;

    const maxSpeed = (this.active ? 1.35 + 1.35 * w : 1.7) * dt;
    const stepMag = Math.hypot(stepX, stepY);
    if (stepMag > maxSpeed && stepMag > 1e-6) {
      const k = maxSpeed / stepMag;
      stepX *= k;
      stepY *= k;
    }

    this.current.x += stepX;
    this.current.y += stepY;

    if (!this.active && this.engagement <= 0 && Math.hypot(this.current.x, this.current.y) < 1e-4) {
      this.current.x = 0;
      this.current.y = 0;
    }

    return this.current;
  }
}
