import { clamp, projectHeadPoint, smooth5, smoothstep01, type HeadProjectionCtx } from './BezierFFD.ts';
import { OcclusionHysteresis, type HeadPoseOcclusionConfig } from './HeadPoseCalibration.ts';
import type { Rect } from '../shared/types.ts';

export class FringeGate {
  private readonly latch = new OcclusionHysteresis();
  side: -1 | 0 | 1 = 0;
  strength = 0;

  update(t: number, cfg?: HeadPoseOcclusionConfig | null) {
    if (!cfg?.enabled || !t) {
      this.latch.reset();
      this.side = 0;
      this.strength = 0;
      return;
    }
    const start = cfg.clipStartYaw ?? .2;
    const end = cfg.clipFullYaw ?? .78;
    this.side = this.latch.update(t, cfg.layerSwitchEnterYaw ?? start, cfg.layerSwitchExitYaw ?? start*.7);
    this.strength = this.side ? smoothstep01((Math.abs(t)-start)/Math.max(.001,end-start)) : 0;
  }
}

// The crown grid is deliberately pinned. Use the mobile forehead below it.
// Rotate the displacement once, without projecting it through the dome again.
export function skullOffset(ctx: HeadProjectionCtx, side: number, gain: number, out: [number,number]) {
  if (!ctx.calibration) { out[0]=out[1]=0; return; }
  ctx.calibration.samplePartDelta('head_base',ctx.headPivotX+side*ctx.faceRxPx*.40,
    ctx.headCenterY-ctx.faceRyPx*.18,out);
  const x=out[0]*gain, y=out[1]*gain;
  const c=Math.cos(ctx.totalHeadRot), s=Math.sin(ctx.totalHeadRot);
  out[0]=x*c-y*s;
  out[1]=x*s+y*c;
}

type TracePoint = { index: number; u: number; v: number; weight: number };

// C, R and the ribbon use identical rest vertices and master-space parameters.
// The right lock starts at the temple; below the bangs all of C is side hair.
export function rightLockWeight(x: number, y: number) {
  const temple = smoothstep01((x - 1090) / 60) * smoothstep01((y - 300) / 65);
  return temple + (1 - temple) * smoothstep01((y - 455) / 100);
}

export function projectKnitHair(
  x: number, y: number, v: number, left: boolean, ctx: HeadProjectionCtx,
  glueX: number, glueY: number, followX: number, followY: number,
  upper: number, lower: number, bangs: number, bounce: number, gravity: boolean,
  ribbonUpper: number, ribbonLower: number, out: Float32Array, idx: number
) {
  const w = left ? 1 : rightLockWeight(x,y);
  const sign = left ? -1 : 1;
  const turn = sign * ctx.turn.t;
  const far = Math.max(0, turn), near = Math.max(0, -turn);
  const flex = smoothstep01((y - 360) / (left ? 650 : 330));
  const bend = w * flex;
  const root = 1 - smooth5(v / .24);
  const fringe = (1-w) * Math.pow(clamp((v-.16)/.65,0,1),1.65);
  const ribbon = smoothstep01((y - 480) / 200);
  const { scale } = ctx;
  let px = x + glueX * root * .35;
  let py = y + glueY * root * .25;

  // Compress around the temple, then curve the free ends back out.
  const radius = sign*(x - ctx.headPivotX) - ctx.faceRxPx*.82;
  const wrap = w * smoothstep01((y-300)/125);
  px += sign * wrap * ((.035*near-.105*far)*radius - far*7*Math.sin(Math.PI*flex));
  px += scale * (bangs*13.5*fringe + bend*(upper*22*(1-flex) + lower*(left?40:34)*flex));
  py += scale * ((-Math.abs(bangs)*2.4+bounce*8.5)*fringe +
    bend*(bounce*10-Math.abs(lower)*6));
  if (gravity) {
    const length = Math.max(0,y-360);
    const free = length < 140 ? length*length/280 : length-70;
    const angle = ctx.totalHeadRot * (left ? .78 : .58);
    px += Math.sin(angle)*free;
    py += (Math.cos(angle)-1)*free;
  }
  // The knot and its neighbouring triangles stay exactly on the lock.
  px += ribbon * scale * (ribbonUpper*8 + ribbonLower*14);
  py -= ribbon * scale * Math.abs(ribbonLower)*4;
  const depth = smoothstep01((v-.12)/.35);
  const sideDepth = .52 + sign*ctx.ax*(turn>=0 ? .07 : .1);
  projectHeadPoint(px,py,.42+depth*(.38+w*(sideDepth-.8)),
    .36+depth*(.4-.16*w),.06,ctx,out,idx);
  const follow = 1 - .36*bend;
  out[idx] += followX*follow;
  out[idx+1] += followY*follow;
}

export type CheekTrace = { points: TracePoint[]; polygon: number[]; stride: number };

// Sample the connected cheek in the already cropped texture. Store barycentric
// coordinates on Pixi PlaneGeometry's actual triangles, including mesh padding.
export function traceCheek(frame: Rect, nx: number, ny: number, side: number,
  alpha: (x:number,y:number)=>number): CheekTrace | undefined {
  const points: TracePoint[]=[];
  const w=frame.width, h=frame.height;
  for(let row=Math.floor(h*.33); row<h; row+=8) {
    let col=Math.floor(w*.5);
    if(alpha(col,row)<128) continue;
    while(col>=0 && col<w && alpha(col,row)>=128) col+=side;
    const x=clamp(col+(side>0?0:1),0,w)*(nx-1)/w;
    const y=(row+.5)*(ny-1)/h;
    const i=Math.min(nx-2,Math.floor(x)), j=Math.min(ny-2,Math.floor(y));
    const weight=smoothstep01((row/h-.52)/.12)*(1-smoothstep01((row/h-.78)/.12));
    points.push({index:2*(j*nx+i),u:x-i,v:y-j,weight});
  }
  if(points.length<5) return;
  return {points,polygon:new Array<number>(2*points.length+8),stride:2*nx};
}

function interpolate(a: Float32Array,k:number,stride:number,u:number,v:number) {
  return u+v<=1 ? a[k]*(1-u-v)+a[k+2]*u+a[k+stride]*v :
    a[k+2]*(1-v)+a[k+stride]*(1-u)+a[k+stride+2]*(u+v-1);
}

// Positive stencil: extend the visible half plane outwards in head-local
// coordinates. Above the temple and below the jaw retain the entire strand.
export function fringePolygon(trace: CheekTrace, xy: Float32Array, side: number,
  strength: number, roll: number, width: number, inset: number) {
  const {points,polygon:a,stride}=trace;
  const c=Math.cos(roll),s=Math.sin(roll), reach=width*3;
  let k=2;
  for(const p of points) {
    const x=interpolate(xy,p.index,stride,p.u,p.v);
    const y=interpolate(xy,p.index+1,stride,p.u,p.v);
    const shift=-side*(inset+width*.17*(1-strength*p.weight)**3);
    a[k++]=x+c*shift;
    a[k++]=y+s*shift;
  }
  a[0]=a[2]+s*reach; a[1]=a[3]-c*reach;
  a[k]=a[k-2]-s*reach; a[k+1]=a[k-1]+c*reach;
  a[k+2]=a[k]+side*c*reach; a[k+3]=a[k+1]+side*s*reach;
  a[k+4]=a[0]+side*c*reach; a[k+5]=a[1]+side*s*reach;
  return a;
}
