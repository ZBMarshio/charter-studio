import test from 'node:test';
import { FringeGate, traceCheek, fringePolygon, skullOffset, projectKnitHair, rightLockWeight } from './HeadOcclusion.ts';
import { verify, verifyFringe } from '../../../tools/fit_head_pose.mjs';
import knitPose from '../../../assets/models/casual_knit/layers/head_pose.json' with {type:'json'};
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CompiledHeadPoseCalibration, HeadPoseBinding, HEAD_POSE_PART_IDS,
  computeHeadRigRevision, validateHeadPoseCalibration,
} from './HeadPoseCalibration.ts';
import {
  createEyeSocket, createHeadWarpGrid, evalBezier4x4, populateHeadWarp,
  projectEyePoint, projectHeadPoint, sampleHeadTurn, scleraY, softKneeSigned,
  eyelidY, evalBezier1D, smoothstep01,
} from './BezierFFD.ts';

const skins = ['winter_coat', 'chibi', 'casual_knit'];
function readRig(id) {
  const url = new URL('../../../assets/models/' + id + '/layers/rig_config.json', import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8'));
}
const knit = readRig('casual_knit');
test('first launch resolves knit rig, calibration and camera presets from the manifest', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../../assets/avatar_manifest.json', import.meta.url)));
  const skin = manifest.skins.find(s => s.id === manifest.defaultSkinId);
  assert.equal(skin.id, 'casual_knit');
  assert.equal(skin.rigUrl, '/assets/models/casual_knit/layers/rig_config.json');
  assert.equal(skin.headPoseUrl, '/assets/models/casual_knit/layers/head_pose.json');
  assert.ok(skin.outfits.some(o => o.id === skin.defaultOutfitId));
  for (const id of ['full','half','face']) assert.ok(skin.cameraPresets.some(p => p.id === id));
  assert.ok(manifest.skins.some(s => s.id === 'default' && s.rigUrl.includes('/winter_coat/')));
});
const head = rig => rig.layers.find(l => l.id === 'head_base');
const ctx = {
  expectedSkinId: 'casual_knit', expectedRigRevision: computeHeadRigRevision(knit),
  expectedCanvasWidth: knit.canvas.width, expectedCanvasHeight: knit.canvas.height,
};

// Powers of two keep reference deltas exact in the Float32 grid.
function config(twoD = true, rig = knit, skinId = 'casual_knit') {
  const yawKeys = [-1, 0, 1], pitchKeys = twoD ? yawKeys : [0];
  const parts = {};
  HEAD_POSE_PART_IDS.forEach((id, index) => {
    const poses = pitchKeys.flatMap(p => yawKeys.map(t => {
      const a = (index + 1) * t + 2 * p + 4 * t * p;
      return [a, -a, 2*a, -a, a, -2*a, 3*a, -2*a].map(n => n / 256);
    }));
    parts[id] = { cols: 2, rows: 2, bounds: head(rig).bbox, poses };
  });
  return {
    version: '1.0.0', skinId, rigRevision: computeHeadRigRevision(rig), yawKeys, pitchKeys, parts,
    frame: { neckRoot: head(rig).pivot, faceWidth: 256, faceHeight: 512,
      canvasWidth: rig.canvas.width, canvasHeight: rig.canvas.height },
  };
}

test('revision is stable across ordering, sensitive to head geometry and files', () => {
  const copy = structuredClone(knit);
  copy.layers.reverse();
  assert.equal(computeHeadRigRevision(copy), ctx.expectedRigRevision);
  for (const id of ['neck', 'iris_L', 'eyelid_closed_R', 'eyelid_happy_L', 'head_base']) {
    const rig = structuredClone(knit);
    rig.layers.find(l => l.id === id).file += '.new';
    assert.notEqual(computeHeadRigRevision(rig), ctx.expectedRigRevision);
  }
  head(copy).bbox.width++;
  assert.notEqual(computeHeadRigRevision(copy), ctx.expectedRigRevision);
});

test('reject invalid metadata, grids, neutral pose, axial gaps and hysteresis', () => {
  assert.ok(validateHeadPoseCalibration(config(), ctx).ok);
  for (const mutate of [
    c => c.version = '2', c => c.skinId = 'chibi', c => c.rigRevision = 'old',
    c => c.frame.canvasWidth++, c => c.frame.canvasHeight--,
    c => c.parts.eye_L.poses[4][0] = .01, c => c.parts.mouth.poses.pop(),
    c => c.parts.head_base.poses[0][0] = 2.51, c => c.parts.eye_R.poses[0][1] = NaN,
    c => c.missingCorners = [{ yawIndex: 1, pitchIndex: 0 }],
    c => c.missingCorners = [{ yawIndex: 2, pitchIndex: 1 }],
    ...[.4, .5].map(exit => c => c.occlusion = {
      enabled: true, layerSwitchEnterYaw: .4, layerSwitchExitYaw: exit,
    }),
  ]) {
    const c = config();
    mutate(c);
    assert.equal(validateHeadPoseCalibration(c, ctx).ok, false, String(mutate));
  }
});

test('binding reuses outfits, discards late responses and warns once per failure', async t => {
  const b = new HeadPoseBinding(), id = ctx.expectedSkinId;
  const warn = t.mock.method(console, 'warn', () => {});
  const response = () => Response.json(config());
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => response());
  const load = (rig = knit, url = '/pose') => b.load(b.begin(id), rig, id, url);
  b.current = await load();
  assert.ok(b.current instanceof CompiledHeadPoseCalibration);
  assert.equal(await load(), b.current);
  assert.equal(fetchMock.mock.callCount(), 1);
  const changed = structuredClone(knit);
  head(changed).pivot.x += 10;
  for (let i = 0; i < 2; i++) {
    assert.equal(await load(changed), null);
    assert.equal(await load(knit, ''), null);
  }
  assert.equal(warn.mock.callCount(), 2);
  b.begin('chibi');
  assert.equal(b.current, null);
  for (const bad of [Response.json({}), new Response('', { status: 404 }), new Response('{')]) {
    fetchMock.mock.mockImplementationOnce(async () => bad);
    assert.equal(await load(), null);
  }
  const pending = Promise.withResolvers();
  fetchMock.mock.mockImplementationOnce(() => pending.promise);
  const old = b.begin(id);
  const late = b.load(old, knit, id, '/pose');
  b.begin('chibi');
  b.current = await load();
  pending.resolve(response());
  assert.equal(await late, null);
  assert.equal(b.isCurrent(old), false);
  assert.equal(b.current.skinId, id);
});

test('1D and 2D pose weights, spatial bilinear interpolation and diagonal synthesis', () => {
  const { x, y, width, height } = head(knit).bbox;
  function check(c, yaw, pitch, a) {
    assert.ok(validateHeadPoseCalibration(c, ctx).ok);
    const cal = new CompiledHeadPoseCalibration(c), out = [0, 0];
    cal.prepareFrame(yaw, pitch);
    cal.samplePartDelta('head_base', x + width / 2, y + height / 2, out);
    assert.deepEqual(out, [1.75*a, -3*a]);
    cal.samplePartDelta('head_base', x + width + 2, y - 1, out);
    assert.deepEqual(out, [2*a, -2*a]);
    cal.prepareFrame(0, 0);
    cal.samplePartDelta('head_base', x, y, out);
    assert.deepEqual(out, [0, 0]);
  }
  check(config(false), -.5, 1, -.5);
  check(config(false), 2, -1, 1);
  check(config(), .5, .25, 1.5);
  const c = config();
  c.missingCorners = [{ yawIndex: 2, pitchIndex: 2 }];
  check(c, 1, 1, 3);
  check(c, .5, .25, 1);
});

function context(rig, yaw, pitch, roll, calibration) {
  const { bbox: b, pivot } = head(rig);
  const ax = softKneeSigned(yaw), ay = softKneeSigned(pitch, .58, .86) - ax*ax*.042;
  const turn = sampleHeadTurn(ax, b.width/2);
  calibration?.prepareFrame(turn.t, softKneeSigned(pitch, .58, .86)/softKneeSigned(1, .58, .86));
  return {
    headPivotX: pivot.x, headPivotY: b.y + b.height*.96, headCenterY: b.y + b.height*.58,
    faceRxPx: b.width/2, faceRyPx: b.height*.52, scale: rig.canvas.width/864,
    deformedHeadX: pivot.x + 17, deformedHeadY: pivot.y - 8, ax, ay, turn,
    totalHeadRot: roll, calibration,
  };
}

function point(c, id, x, y, sx = x, sy = y, out = new Float32Array(2), offset = 0) {
  if (id.startsWith('eye') || id.startsWith('brow')) {
    const side = id.endsWith('L') ? -1 : 1;
    const socket = createEyeSocket(c.headPivotX + side*c.faceRxPx*.5, c.headCenterY, 60, side, c);
    projectEyePoint(x, y, socket, c, out, offset, id.startsWith('eye') ? undefined : id);
  } else if (id === 'mouth') {
    projectHeadPoint(x, y, .76, .7, .06, c, out, offset, id, sx, sy);
  } else {
    projectHeadPoint(x, y, .36, .32, .05, c, out, offset, id, sx, sy);
  }
  return out;
}

test('rest head, eye side, brow override and fixed lip line hit pre-roll targets', () => {
  const cal = new CompiledHeadPoseCalibration(config(false));
  const { x, y, width, height } = head(knit).bbox;
  for (const roll of [0, .33]) {
    const c = context(knit, 1, .6, roll, cal);
    assert.equal(c.turn.t, 1);
    HEAD_POSE_PART_IDS.forEach((id, i) => {
      const sx = x + width/2, sy = y + height/2;
      const args = [id, sx + (id === 'head_base' ? 14 : 0),
        sy + (id === 'mouth' || id === 'head_base' ? 40 : 0), sx, sy];
      const base = point({ ...c, calibration: null }, ...args);
      const q = point(c, ...args);
      const dx = 1.75*(i+1), dy = -3*(i+1);
      assert.ok(Math.abs(q[0]-base[0]-dx*Math.cos(roll)+dy*Math.sin(roll)) < .0002, id);
      assert.ok(Math.abs(q[1]-base[1]-dx*Math.sin(roll)-dy*Math.cos(roll)) < .0002, id);
    });
  }
});

test('blink and smile keep iris stencil aligned with sclera in both sockets', () => {
  const c = context(knit, -.85, .55, .25, new CompiledHeadPoseCalibration(config()));
  for (const id of ['eye_L', 'eye_R']) {
    const b = knit.layers.find(l => l.id === 'eye_white_' + id.at(-1)).bbox;
    for (const open of [0, .25, .7, 1]) for (const lift of [0, 7]) {
      for (const u of [.25, .5, .75]) for (const v of [0, .75, 1]) {
        const x = b.x + u*b.width, y = b.y + v*b.height;
        const line = b.y + .68*b.height, scale = .03 + Math.max(.01, open)*.97;
        const mesh = point(c, id, x, scleraY(y, u, v, line, scale, lift));
        const stencil = new Float32Array(6);
        const expectedY = line + (y-line)*scale - lift*3*u*(1-u)*Math.max(0, 2*v-1);
        point(c, id, x, expectedY, x, expectedY, stencil, 2);
        assert.deepEqual(mesh, stencil.subarray(2, 4));
      }
    }
  }
});

for (const id of skins) test(id + ': zero and neutral match baseline bit for bit', () => {
  const rig = readRig(id), cfg = config(true, rig, id);
  assert.match(cfg.rigRevision, /^hr1-[0-9a-f]{8}$/);
  const nonzero = new CompiledHeadPoseCalibration(cfg);
  for (const part of Object.values(cfg.parts)) for (const p of part.poses) p.fill(0);
  const zero = new CompiledHeadPoseCalibration(cfg);
  nonzero.prepareFrame(1, 1);
  for (const yaw of [-1, -.5, 0, .5, 1]) for (const pitch of [-1, 0, 1]) {
    const base = context(rig, yaw, pitch, .24);
    const c = context(rig, yaw, pitch, .24, yaw || pitch ? zero : nonzero);
    for (const part of HEAD_POSE_PART_IDS) {
      const b = rig.layers.find(l => l.id === (part === 'mouth' ? 'mouth_closed' :
        part.replace('eye_', 'eye_white_'))).bbox;
      for (const u of [0, .5, 1]) for (const v of [0, .5, 1]) {
        const args = [part, b.x + b.width*u, b.y + b.height*v];
        assert.deepEqual(point(c, ...args), point(base, ...args));
      }
    }
  }
});

test('21x19 head FFD stays oriented across yaw, pitch, roll and expression', () => {
  const cal = new CompiledHeadPoseCalibration(config());
  const b = head(knit).bbox, warp = createHeadWarpGrid(), d = [0, 0];
  const pts = new Float32Array(21*19*2);
  function area(a, b, c) {
    return (pts[b]-pts[a])*(pts[c+1]-pts[a+1]) - (pts[b+1]-pts[a+1])*(pts[c]-pts[a]);
  }
  for (let i = -40; i <= 40; i++) for (const pitch of [-1, -.5, 0, .5, 1]) {
    for (const roll of [-.35, 0, .35]) for (const [open, smile] of [[0,0], [1,0], [0,1], [1,1]]) {
      const c = context(knit, i/40, pitch, roll, cal);
      populateHeadWarp(warp, c.ax, c.ay, open, smile, c.scale, c.turn);
      for (let row = 0; row < 19; row++) for (let col = 0; col < 21; col++) {
        const u = col/20, v = row/18, k = (row*21+col)*2;
        const x = b.x + b.width*u, y = b.y + b.height*v;
        evalBezier4x4(u, v, warp, d);
        projectHeadPoint(x+d[0], y+d[1], .36, .32, .05, c, pts, k, 'head_base', x, y);
        if (row && col && !(area(k-44,k-42,k-2) > 0 && area(k-2,k-42,k) > 0)) {
          assert.fail(JSON.stringify({ i, pitch, roll, open, smile, row, col }));
        }
      }
    }
  }
});

test('far fringe hysteresis survives threshold jitter, resets on disable and skin change', () => {
  const gate = new FringeGate();
  const cfg = knitPose.occlusion;
  assert.equal(cfg.enabled, true);
  for (const [yaw,side] of [[-.19,0],[-.21,-1],[-.19,-1],[-.15,-1],[-.13,0],
    [.3,1],[1,1],[-1,-1],[0,0]]) {
    gate.update(yaw,cfg);
    assert.equal(gate.side,side);
    if (Math.abs(yaw) <= .2) assert.equal(gate.strength,0);
    if (Math.abs(yaw) === 1) assert.equal(gate.strength,1);
  }
  for (const disabled of [null,{enabled:false}]) {
    gate.update(-1,cfg);
    gate.update(-1,disabled);
    assert.equal(gate.side,0);
    assert.equal(gate.strength,0);
    gate.update(-.16,cfg);
    assert.equal(gate.side,0);
  }
});

test('positive stencil retains outer lock, crown and ends; follows projected vertices and roll', () => {
  function inside(poly,x,y) {
    let odd=false;
    for(let i=0,j=poly.length-2; i<poly.length; j=i,i+=2) {
      const a=poly[i],b=poly[i+1],c=poly[j],d=poly[j+1];
      if ((b>y)!==(d>y) && x<a+(y-b)*(c-a)/(d-b)) odd=!odd;
    }
    return odd;
  }
  for (const side of [-1,1]) for (const roll of [0,.3,-.3]) {
    const frame={x:0,y:0,width:200,height:400};
    const trace=traceCheek(frame,3,3,side,(x,y)=>x>=30 && x<170 && y<360 ? 255 : 0);
    assert.ok(trace);
    const rotate=(x,y)=>[x*Math.cos(roll)-y*Math.sin(roll)+47,x*Math.sin(roll)+y*Math.cos(roll)];
    const xy=Float32Array.from(Array.from({length:9},(_,i)=>rotate(i%3*100,Math.floor(i/3)*200)).flat());
    const poly=fringePolygon(trace,xy,side,1,roll,2048,1);
    assert.ok(inside(poly,...rotate(100+side*78,220)));
    assert.ok(inside(poly,...rotate(100,205)), 'keep bangs above the eyes');
    assert.ok(!inside(poly,...rotate(100+side*60,270)));
    assert.ok(inside(poly,...rotate(100,50)));
    assert.ok(inside(poly,...rotate(100,600)));
    const released=fringePolygon(trace,xy,side,0,roll,2048,1);
    assert.ok(inside(released,...rotate(100,220)));
  }
});

test('knit attachment offset rotates once, stays zero at rest and when disabled', () => {
  const cal=new CompiledHeadPoseCalibration(knitPose), out=[0,0];
  for (const yaw of [-1,1]) {
    skullOffset(context(knit,yaw,0,0,cal),0,.85,out);
    const [x,y]=out;
    assert.ok(x*yaw>15);
    skullOffset(context(knit,yaw,0,Math.PI/2,cal),0,.85,out);
    assert.ok(Math.abs(out[0]+y)<1e-6 && Math.abs(out[1]-x)<1e-6);
    skullOffset(context(knit,yaw,0,0,null),0,.85,out);
    assert.deepEqual(out,[0,0]);
  }
  skullOffset(context(knit,0,0,0,cal),0,.85,out);
  assert.deepEqual(out,[0,0]);
});

test('knit 3x3: authored axes, additive corner previews and exact neutral after pitch', () => {
  assert.deepEqual(knitPose.yawKeys,[-1,0,1]);
  assert.deepEqual(knitPose.pitchKeys,[-1,0,1]);
  assert.deepEqual(knitPose.missingCorners.map(c=>c.pitchIndex*3+c.yawIndex),[0,2,6,8]);
  const cal=new CompiledHeadPoseCalibration(knitPose);
  for (const id of HEAD_POSE_PART_IDS) {
    const {bounds,poses,cols,rows}=knitPose.parts[id];
    assert.equal(poses.length,9);
    assert.ok(poses[4].every(d=>d===0));
    for(const i of [1,3,5,7]) assert.ok(poses[i].some(d=>d!==0));
    const out=[0,0];
    for(const {yawIndex:x,pitchIndex:y} of knitPose.missingCorners) {
      cal.prepareFrame(x-1,y-1);
      for(let node=0;node<cols*rows;node++) {
        cal.samplePartDelta(id,bounds.x+(node%cols)*bounds.width/(cols-1),
          bounds.y+Math.floor(node/cols)*bounds.height/(rows-1),out);
        for(let k=0;k<2;k++) {
          const j=2*node+k;
          const unit=k ? knitPose.frame.faceHeight : knitPose.frame.faceWidth;
          const expected=(poses[3+x][j]+poses[3*y+1][j])*unit;
          assert.ok(Math.abs(out[k]-expected)<.00002,id);
        }
      }
    }
    for(const pitch of [-1,1]) {
      const c=context(knit,0,pitch,0,cal);
      const x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
      assert.ok((point(c,id,x,y)[1]-y)*pitch<0,id);
      const rest=context(knit,0,0,0,cal);
      cal.samplePartDelta(id,x,y,out);
      assert.deepEqual(out,[0,0]);
      assert.deepEqual(point(rest,id,x,y),point({...rest,calibration:null},id,x,y));
    }
  }
});

test('shipped knit pose keeps actual lash and brow ink inside skin at half/full turns', () => {
  assert.ok(validateHeadPoseCalibration(knitPose,ctx).ok);
  const cal=new CompiledHeadPoseCalibration(knitPose);
  const result=verify({cal},25);
  assert.ok(result.minFace>0 && result.minEye>0 && result.minHair>0);
  assert.equal(Object.keys(result.corners).length,4);
  for(const c of Object.values(result.corners)) {
    assert.ok(c.face>0 && c.eye>0 && c.hair>0 && c.lash>0 && c.brow>0);
  }
  assert.ok(result.inkGaps.flat().every(g=>g>0));
  const fringe=verifyFringe(cal);
  assert.ok(fringe.minArea>0);
  assert.deepEqual(fringe.core,[0,0,0,0]);
  assert.ok(fringe.overlaps.every(n => n < 250));
});

test('right lock wraps from temple, knot follows through the entire attachment band', () => {
  assert.equal(rightLockWeight(1090,420),0);
  assert.equal(rightLockWeight(1150,390),1);
  assert.equal(rightLockWeight(1120,420),.5);
  const cal=new CompiledHeadPoseCalibration(knitPose);
  for(const t of [-1,0,1]) {
    const c=context(knit,t,.5,.3,cal);
    for(const y of [390,410,430,460,480,640]) {
      const at=(rib,upper=0)=>{
        const out=new Float32Array(2);
        projectKnitHair(1210,y,(y-148)/548,false,c,0,0,15,2,upper,.3,.2,.4,true,rib,rib,out,0);
        return out;
      };
      if(y<=480) assert.deepEqual(at(.32),at(0));
      else assert.notDeepEqual(at(.32),at(0));
      if(y===460) assert.ok(Math.abs(at(0,.28)[0]-at(0,-.28)[0])>3);
    }
  }
});

// Frozen pre-fix formula for the comparison and the fully-open invariant.
function oldLashY(y,u,v,open,smile,scale,h) {
  const upper=1-smoothstep01((v-.58)/.22);
  const arch=evalBezier1D(u,.48,1.12,1.12,.48);
  const drop=Math.max(0,1-open)*Math.max(26,h*.62)*arch-Math.max(0,open-1)*Math.max(16,h*.3)*arch;
  return y+drop*upper-smile*3.5*scale*(1-upper)*evalBezier1D(u,.1,1,1,.1);
}

function minLashArea(xy) {
  function area(a,b,c) {
    return ((xy[b]-xy[a])*(xy[c+1]-xy[a+1])-(xy[b+1]-xy[a+1])*(xy[c]-xy[a]))/2;
  }
  let min=Infinity;
  for(let row=1;row<7;row++) for(let col=1;col<11;col++) {
    const k=2*(row*11+col);
    min=Math.min(min,area(k-24,k-22,k-2),area(k-22,k,k-2));
  }
  return min;
}

for (const id of skins) test(id + ': both eyelids stay ordered through blink, smile and pose', t => {
  const rig=readRig(id), scale=rig.canvas.width/864;
  // Winter and chibi have no shipped calibration. Exercise nonzero 2D deltas too.
  const cal=new CompiledHeadPoseCalibration(id==='casual_knit' ? knitPose : config(true,rig,id));
  const before=new Float32Array(154), after=new Float32Array(154);
  for (const side of ['L','R']) {
    const box=name=>rig.layers.find(l=>l.id===name+'_'+side).bbox;
    const b=box('eyelid'), h=box('eye_white').height;
    const samples=[];
    for(const open of [.14,.2,.25,.3,.4,.5,.6,.7,.8,.9,.95,1,1.05,1.1,1.15]) {
      for(const smile of [0,.25,.5,.75,1,1.15]) {
        const points=[];
        for(let j=0;j<7;j++) for(let i=0;i<11;i++) {
          const u=Math.fround(i/10),v=Math.fround(j/6);
          const x=Math.fround(b.x-4+i/10*(b.width+8)),y=Math.fround(b.y-4+j/6*(b.height+8));
          const oldY=oldLashY(y,u,v,open,smile,scale,h);
          const newY=eyelidY(y,u,v,open,smile,scale,h,b.height+8);
          if(open>=1 || j>=5) assert.equal(Math.fround(newY),Math.fround(oldY));
          points.push({x,oldY,newY});
        }
        samples.push({open,smile,points});
      }
    }
    for(const calibration of [null,cal]) {
      let oldMin=Infinity,newMin=Infinity;
      for(let yaw=-5;yaw<=5;yaw++) for(const pitch of [-1,0,1]) for(const roll of [-.35,0,.35]) {
        const c=context(rig,yaw/5,pitch,roll,calibration);
        const socket=createEyeSocket(b.x+b.width/2,b.y+b.height/2,b.width/2,side==='L'?-1:1,c);
        for(const {open,smile,points} of samples) {
          for(let i=0;i<points.length;i++) {
            const {x,oldY,newY}=points[i];
            projectEyePoint(x,oldY,socket,c,before,2*i);
            projectEyePoint(x,newY,socket,c,after,2*i);
          }
          oldMin=Math.min(oldMin,minLashArea(before));
          newMin=Math.min(newMin,minLashArea(after));
          if(!(newMin>0)) assert.fail(JSON.stringify({side,open,smile,yaw,pitch,roll,newMin}));
        }
      }
      assert.ok(oldMin<0);
      t.diagnostic(JSON.stringify({id,side,enabled:!!calibration,oldMin,newMin}));
    }
  }
});

test('knit meshes preserve orientation under extreme opposing spring drives', t => {
  const cal=new CompiledHeadPoseCalibration(knitPose), warp=createHeadWarpGrid();
  const xy=new Float32Array(23*31*2), glue=[0,0], follow=[0,0];
  function area(i,j,k) {
    return ((xy[j]-xy[i])*(xy[k+1]-xy[i+1])-(xy[j+1]-xy[i+1])*(xy[k]-xy[i]))/2;
  }
  for(const which of ['L','C/R','bow']) {
    const left=which==='L', ribbon=which==='bow';
    const {bbox:b,pivot}=knit.layers.find(l=>l.id===(left?'hair_front_L':'hair_front_C'));
    let min=Infinity, count=0, worst;
    for(let yaw=-10;yaw<=10;yaw++) for(const pitch of [-1,0,1]) for(const roll of [-.35,0,.35]) {
      const c=context(knit,yaw/10,pitch,roll,cal);
      skullOffset(c,0,.85,follow);
      populateHeadWarp(warp,c.ax,c.ay,0,0,c.scale,c.turn);
      const h=head(knit).bbox;
      evalBezier4x4((pivot.x-h.x)/h.width,(pivot.y-h.y)/h.height,warp,glue);
      for(let drive=0;drive<16;drive++) {
        const upper=(drive&1?1:-1)*(left ? .30 : .28);
        const lower=(drive&2?1:-1)*(left ? .375 : .35);
        const bangs=drive&4 ? .35 : -.35, bounce=drive&8 ? .45 : -.45;
        count++;
        for(let row=0;row<31;row++) for(let col=0;col<23;col++) {
          const k=2*(row*23+col);
          const x=Math.fround(b.x-4+col/22*(b.width+8)), y=Math.fround(b.y-4+row/30*(b.height+8));
          projectKnitHair(x,y,Math.fround(row/30),left,c,glue[0],glue[1],follow[0],follow[1],
            upper,lower,bangs,bounce,true,ribbon?Math.sign(bangs)*.32:0,ribbon?Math.sign(bounce)*.4:0,xy,k);
          if(!row || !col) continue;
          const a=Math.min(area(k-48,k-46,k-2),area(k-46,k,k-2));
          assert.ok(Number.isFinite(a));
          if(a<min) {min=a;worst={yaw,pitch,roll,drive,row,col};}
        }
      }
    }
    t.diagnostic(JSON.stringify({which,count,min,worst}));
    assert.ok(min>0);
  }
});
