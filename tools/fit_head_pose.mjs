// Node 24: node tools/fit_head_pose.mjs [--write] [--scale=0.62]
// All coordinates are master pixels. No camera, gaze, body motion or neck lag.
import { readFileSync, writeFileSync } from 'node:fs';
import { skullOffset, projectKnitHair, fringePolygon, traceCheek } from '../web/src/engine/HeadOcclusion.ts';
import { inflateSync } from 'node:zlib';
import assert from 'node:assert/strict';
import {
  clamp, softKneeSigned, sampleHeadTurn, createHeadWarpGrid, populateHeadWarp,
  evalBezier4x4, createEyeSocket, projectHeadPoint, projectEyePoint, scleraY, scleraSmileLift,
  smoothstep01, eyelidY,
} from '../web/src/engine/BezierFFD.ts';
import {
  computeHeadRigRevision, validateHeadPoseCalibration, CompiledHeadPoseCalibration,
  HEAD_POSE_PART_IDS,
} from '../web/src/engine/HeadPoseCalibration.ts';

const file = path => new URL('../assets/models/casual_knit/' + path, import.meta.url);
const json = path => JSON.parse(readFileSync(file(path), 'utf8'));
const rig = json('layers/rig_config.json');
const meta = json('sheets/head_turn/head_turn_meta.json');
const N = meta.landmarks28MasterRaw.neutral;
const layer = id => rig.layers.find(l => l.id === id);
const head = layer('head_base').bbox, scale = rig.canvas.width / 864;
const W = N.contour[4][0] - N.contour[0][0], H = N.contour[2][1] - head.y;
const pivot = { x: layer('head_base').pivot.x, y: head.y + head.height*.96 };
const sides = ['L','R'];
const landmarks = Object.entries(N).flatMap(([key, points]) => points.map(([x,y], i) => ({
  key, i, x, y, id: ['contour','nose'].includes(key) ? 'head_base' : key,
})));
assert.equal(landmarks.length, 28);
assert.equal(meta.skinId, 'casual_knit');

// Only decode the alpha channel of this rig's non-interlaced RGBA8 PNGs.
function alpha(id) {
  const data = readFileSync(file('layers/' + layer(id).file));
  const w = data.readUInt32BE(16), h = data.readUInt32BE(20);
  assert.deepEqual([w,h,...data.subarray(24,29)], [rig.canvas.width,rig.canvas.height,8,6,0,0,0]);
  const chunks = [];
  for (let p=8; p<data.length;) {
    const n = data.readUInt32BE(p);
    if (data.toString('ascii',p+4,p+8)==='IDAT') chunks.push(data.subarray(p+8,p+8+n));
    p += n+12;
  }
  const raw = inflateSync(Buffer.concat(chunks)), a = new Uint8Array(w*h);
  for (let y=0; y<h; y++) {
    const row = y*(4*w+1), f = raw[row];
    assert.ok(f<=4);
    for (let x=0; x<w; x++) {
      const k=y*w+x, l=x?a[k-1]:0, u=y?a[k-w]:0, d=x&&y?a[k-w-1]:0;
      const dl=Math.abs(u-d), du=Math.abs(l-d), dd=Math.abs(l+u-2*d);
      const paeth=dl<=du&&dl<=dd?l:du<=dd?u:d;
      a[k]=raw[row+4*x+4]+(f===0?0:f===1?l:f===2?u:f===3?(l+u)>>1:paeth);
    }
  }
  return (x,y) => a[y*w+x];
}

const faceAlpha = alpha('head_base'), lipAlpha = alpha('mouth_closed');
const lip = layer('mouth_closed').bbox;
const lipRows = Array.from({length:lip.height}, (_,i)=>lip.y+i).filter(y =>
  Array.from({length:lip.width}, (_,i)=>lipAlpha(lip.x+i,y)).some(a=>a>=64));
const anchorY = (lipRows[0]+lipRows.at(-1))/2;
assert.ok(Number.isFinite(anchorY));
// At eye height KnitFringe leaves head_base intact. Track the connected skin
// run through the center, avoiding stray pixels and detached neck outlines.
const cheek = sides.map((_,s)=>Array.from({length:221}, (_,i)=>{
  const y=350+i, sign=s?1:-1;
  let x=Math.floor(pivot.x);
  while (faceAlpha(x,y)>=128) x+=sign;
  return [x+(s?0:1),y+.5];
}));
if (import.meta.main) console.log('rest cheeks at y=478', cheek.map(c=>c[128]), 'lip Y', anchorY);

function pose(t, pitch=0, roll=0, smile=0, open=0, cal=null, blink=1) {
  const ax=t*softKneeSigned(1), ay=softKneeSigned(pitch,.58,.86)-ax*ax*.042;
  const turn=sampleHeadTurn(ax,head.width/2);
  cal?.prepareFrame(turn.t,clamp(softKneeSigned(pitch,.58,.86)/softKneeSigned(1,.58,.86),-1,1));
  const ctx={headPivotX:pivot.x,headPivotY:pivot.y,headCenterY:head.y+head.height*.58,
    faceRxPx:head.width/2,faceRyPx:head.height*.52, deformedHeadX:pivot.x,
    deformedHeadY:pivot.y-ay*2.8*scale, ax,ay,totalHeadRot:roll,scale,turn,calibration:cal};
  const sockets=sides.map((side,s)=>{
    const b=layer('eyelid_'+side).bbox;
    return createEyeSocket(b.x+b.width/2,b.y+b.height/2,b.width/2,s?1:-1,ctx);
  });
  const warp=createHeadWarpGrid();
  populateHeadWarp(warp,ax,ay,open,clamp(smile*(.55+.65*(1-clamp(blink,0,1))),0,1.15),scale,turn);
  return {ctx,sockets,warp};
}

const tmp=[0,0];
function project(p,id,x,y,out,k=0) {
  if (id==='head_base') {
    evalBezier4x4((x-head.x+4)/(head.width+8),(y-head.y+4)/(head.height+8),p.warp,tmp);
    projectHeadPoint(x+tmp[0],y+tmp[1],.36,.32,.05,p.ctx,out,k,id,x,y);
  } else if (id==='mouth') {
    projectHeadPoint(x,y,.76,.7,.06,p.ctx,out,k,id,x,anchorY);
  } else {
    projectEyePoint(x,y,p.sockets[Number(id.endsWith('R'))],p.ctx,out,k,id);
  }
}
function point(p,l) {
  const out=new Float32Array(2);
  project(p,l.id,l.x,l.y,out);
  return out;
}

// Solve both coordinate channels with the same pivoted normal matrix.
function solve(a) {
  const n=a.length;
  for (let i=0;i<n;i++) {
    let best=i;
    for (let j=i+1;j<n;j++) if (Math.abs(a[j][i])>Math.abs(a[best][i])) best=j;
    [a[i],a[best]]=[a[best],a[i]];
    const pivot=a[i][i];
    assert.ok(Math.abs(pivot)>1e-10);
    for (let k=i;k<n+2;k++) a[i][k]/=pivot;
    for (let j=0;j<n;j++) if (j!==i) {
      const f=a[j][i];
      for (let k=i;k<n+2;k++) a[j][k]-=f*a[i][k];
    }
  }
  return a.map(row=>row.slice(n));
}

function fitGrid(id, samples, pitch=false) {
  const base=id==='head_base', cols=base?5:3, rows=base?5:2, n=rows*cols;
  const bounds=base?{x:head.x,y:290,width:head.width,height:390}:
    id==='mouth'?lip:layer(id.replace('eye_', 'eyelid_')).bbox;
  const a=Array.from({length:n},()=>Array(n+2).fill(0));
  function add(terms,weight,x=0,y=0) {
    for (const [i,u] of terms) {
      for (const [j,v] of terms) a[i][j]+=weight*u*v;
      a[i][n]+=weight*u*x;
      a[i][n+1]+=weight*u*y;
    }
  }
  for (const {x,y,dx,dy,key} of samples) {
    const u=clamp((x-bounds.x)/bounds.width,0,1)*(cols-1);
    const v=clamp(((id==='mouth'?anchorY:y)-bounds.y)/bounds.height,0,1)*(rows-1);
    const c=Math.min(cols-2,Math.floor(u)), r=Math.min(rows-2,Math.floor(v));
    const i=r*cols+c, f=u-c, g=v-r;
    add([[i,(1-f)*(1-g)],[i+1,f*(1-g)],[i+cols,(1-f)*g],[i+cols+1,f*g]],
      key==='nose'?4:1,dx,dy);
  }
  const edges=[];
  for (let i=0;i<n;i++) {
    const c=i%cols, r=Math.floor(i/cols);
    // Separate neck: lock the crown, softly tether lower corners, leave chin mobile.
    const corner = r===4 && (c===0 || c===4);
    add([[i,1]],base ? (r===0 ? 1e5 : corner ? .12 : .002) : .0001);
    for (const [stride,k,size,step] of [[1,c,cols,bounds.width/(cols-1)],[cols,r,rows,bounds.height/(rows-1)]]) {
      if (k>0 && k<size-1) add([[i-stride,1],[i,-2],[i+stride,1]],base ? .035 : .25);
      if (!k) continue;
      add([[i,1],[i-stride,-1]],base ? .008 : stride===1 ? .012 : pitch && id.startsWith("eye") ? .06 : .35);
      edges.push([i,i-stride,step*(base ? .52 : .36)]);
    }
  }
  const d=solve(a);
  if (base) for (let i=0;i<cols;i++) d[i]=[0,0];
  // Uniform damping preserves the smooth field and zero anchors.
  let gain=1;
  for (const [i,j,limit] of edges)
    gain=Math.min(gain,limit/Math.hypot(d[i][0]-d[j][0],d[i][1]-d[j][1]));
  return {bounds,cols,rows,values:d.flatMap(([x,y])=>[gain*x/W,gain*y/H])};
}

function build(amount,shape=amount,support=0,down=.90,up=1) {
  const parts={}, targets=[];
  for (const [s,side] of sides.entries()) {
    const name='yaw_'+side, p=pose(s?1:-1);
    const Q=meta.landmarks28MasterRaw[name];
    const [ox,oy]=meta.alignmentIn1024Crop[name].framingNormalizationMasterPx;
    const data=landmarks.map(l=>{
      const [qx,qy]=Q[l.key][l.i], [px,py]=point(p,l);
      let tx=l.x+amount*(qx+ox-l.x);
      const ty=l.y+amount*(qy+oy-l.y);
      if (l.id.startsWith('eye') || l.id.startsWith('brow')) {
        const center=pts=>pts.reduce((a,b)=>a+b[0],0)/pts.length;
        tx+=(shape-amount)*(qx-center(Q[l.key])-l.x+center(N[l.key]));
      }
      return {...l,tx,ty,dx:tx-px,dy:ty-py};
    });
    targets.push(data);
    for (const id of HEAD_POSE_PART_IDS) {
      const constraints=data.filter(l=>l.id===id);
      // The left eye is closer to the edge. Bias the cheek at eye height
      // outward relative to c0, without changing the scored target.
      if (id==='head_base' && support) {
        const [x,y]=cheek[s][128];
        const c=constraints[s?4:0];
        constraints.push({x,y,dx:c.dx+(s?10:-support),dy:c.dy});
      }
      const {values,...spec}=fitGrid(id,constraints);
      // Keep the far lash silhouette inside the cheek without widening the socket.
      if (support && (id==='eye_'+side || id==='brow_'+side)) {
        const inset=id.startsWith('eye') ? (s?-2:9) : (s?0:7);
        for(let k=0;k<values.length;k+=2) values[k]+=inset/W;
      }
      parts[id]??={...spec,poses:Array.from({length:9},()=>values.map(()=>0))};
      parts[id].poses[3+s*2]=values;
    }
  }
  const pitchTargets=[];
  for (const [name,pitch,slot,gain] of [['pitch_down',-1,1,down],['pitch_up',1,7,up]]) {
    const p=pose(0,pitch), Q=meta.landmarks28MasterRaw[name];
    const [ox,oy]=meta.alignmentIn1024Crop[name].framingNormalizationMasterPx;
    const data=landmarks.map(l=>{
      const [qx,qy]=Q[l.key][l.i], [px,py]=point(p,l);
      const tx=l.x+gain*(qx+ox-l.x), ty=l.y+gain*(qy+oy-l.y);
      return {...l,tx,ty,dx:tx-px,dy:ty-py};
    });
    pitchTargets.push({name,pitch,gain,data});
    for(const id of HEAD_POSE_PART_IDS) {
      const samples=data.filter(l=>l.id===id);
      // The down reference narrows the right cheek. Support the skin under
      // the outer lashes where additive yaw would otherwise expose the edge.
      if (pitch<0 && id==='head_base') {
        const [x,y]=cheek[1][118];
        samples.push({x,y,dx:8,dy:samples[4].dy});
        const [lx,ly]=cheek[0][118];
        samples.push({x:lx,y:ly,dx:-5,dy:samples[0].dy});
      }
      const values=fitGrid(id,samples,true).values;
      if(id==='eye_R' && pitch>0) {
        for(const i of [4,10]) values[i]-=2/W;
      }
      parts[id].poses[slot]=values;
    }
  }
  const config={version:'1.0.0',skinId:meta.skinId,rigRevision:computeHeadRigRevision(rig),
    referenceAnglesDeg:meta.estimatedVisualAngleDeg,
    frame:{neckRoot:pivot,faceWidth:W,faceHeight:H,canvasWidth:rig.canvas.width,canvasHeight:rig.canvas.height},
    yawKeys:[-1,0,1],pitchKeys:[-1,0,1],parts,
    missingCorners:[0,2,6,8].map(i=>({yawIndex:i%3,pitchIndex:Math.floor(i/3)})),
    occlusion:{enabled:true,clipStartYaw:.20,clipFullYaw:.78,contourInsetPx:1.5,
      layerSwitchEnterYaw:.20,layerSwitchExitYaw:.14}};
  const check=validateHeadPoseCalibration(config,{expectedSkinId:'casual_knit',
    expectedRigRevision:computeHeadRigRevision(rig),expectedCanvasWidth:rig.canvas.width,expectedCanvasHeight:rig.canvas.height});
  assert.ok(check.ok,check.reason);
  return {config,targets,pitchTargets,cal:new CompiledHeadPoseCalibration(config)};
}

// Mirror SoftMesh's four-pixel padding and Pixi's top-right/bottom-left diagonal.
function mesh(id,nx,ny) {
  const b=layer(id).bbox, xy=new Float32Array(nx*ny*2);
  const x0=b.x-4,y0=b.y-4,w=b.width+8,h=b.height+8;
  const vertices=[];
  for (let j=0;j<ny;j++) for (let i=0;i<nx;i++) {
    const u=i/(nx-1),v=j/(ny-1);
    vertices.push([x0+u*w,y0+v*h,u,v].map(Math.fround));
  }
  function at(x,y) {
    const u=(x-x0)*(nx-1)/w,v=(y-y0)*(ny-1)/h;
    const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,k=2*(j*nx+i);
    return [0,1].map(d=>{
      const m=k+d;
      return a+b<=1 ? xy[m]*(1-a-b)+xy[m+2]*a+xy[m+2*nx]*b :
        xy[m+2]*(1-b)+xy[m+2*nx]*(1-a)+xy[m+2*nx+2]*(a+b-1);
    });
  }
  function area(i,j,k) {
    return (xy[j]-xy[i])*(xy[k+1]-xy[i+1])-(xy[j+1]-xy[i+1])*(xy[k]-xy[i]);
  }
  function minArea() {
    let min=Infinity;
    for (let j=1;j<ny;j++) for (let i=1;i<nx;i++) {
      const k=2*(j*nx+i), m=k-2*nx;
      min=Math.min(min,area(m-2,m,k-2),area(m,k,k-2));
    }
    return min/2;
  }
  return {b,vertices,xy,at,minArea,id};
}
const face=mesh('head_base',21,19);
const eyes=sides.map(side=>['eye_white','eyelid','iris','eyelid_closed','eyelid_happy'].map(
  name=>mesh(name+'_'+side,name==='iris'?9:11,name==='iris'?9:name.startsWith('eyelid_')?5:7)));
function deform(p,m,smile=0,blink=1) {
  const {id,b,xy,vertices}=m, s=Number(id.endsWith('R')), socket=p.sockets[s];
  const eyeH=eyes[s][0].b.height;
  for (let i=0;i<vertices.length;i++) {
    let [x,y,u,v]=vertices[i];
    if (m===face) {
      evalBezier4x4(u,v,p.warp,tmp);
      projectHeadPoint(x+tmp[0],y+tmp[1],.36,.32,.05,p.ctx,xy,2*i,'head_base',x,y);
      continue;
    }
    if (id.startsWith('eye_white')) {
      const opening=.03+Math.max(.01,blink)*.97;
      y=scleraY(y,u,v,b.y+b.height*.68,opening,scleraSmileLift(smile,scale,opening,b.height));
    }
    else if (id.startsWith('iris')) {
      const cx=b.x+b.width/2, cy=b.y+b.height/2;
      const shrink=blink>1.03 ? 1-(blink-1.03)*.18 : 1;
      x=cx+(x-cx)*shrink/Math.sqrt(socket.width);
      y=cy+(y-cy)*shrink;
    } else if (id.startsWith('eyelid_happy')) {
      x=socket.centerX+(x-socket.centerX)*.94;
      y+=16;
    } else if (!id.startsWith('eyelid_closed')) {
      y=eyelidY(y,u,v,blink,smile,scale,eyeH,b.height+8);
    }
    projectEyePoint(x,y,socket,p.ctx,xy,2*i);
  }
  return m.minArea();
}

function margin(s) {
  const [x,y]=eyes[s][1].at(...N['eye_'+sides[s]][s?3:0]);
  let min=Infinity, inside=false, prev;
  for (const pt of cheek[s]) {
    const q=face.at(...pt);
    if (prev) {
      const [a,b]=prev, dx=q[0]-a,dy=q[1]-b;
      const f=clamp(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy),0,1);
      min=Math.min(min,Math.hypot(x-a-f*dx,y-b-f*dy));
      if (b<=y && y<=q[1]) inside=(a+dx*(y-b)/dy-x)*(s?1:-1)>0;
    }
    prev=q;
  }
  return inside?min:-min;
}

const round=x=>Number(x.toFixed(3));
function report({cal,targets}) {
  return sides.map((side,s)=>{
    const p=pose(s?1:-1,0,0,0,0,cal);
    deform(p,face);
    for (const e of eyes) for(const m of e) deform(p,m);
    const features = {};
    for (const id of ['brow_L','brow_R','mouth']) {
      const m=mesh(id==='mouth'?'mouth_closed':id,9,id==='mouth'?7:5);
      m.vertices.forEach(([x,y],i)=>project(p,id,x,y,m.xy,2*i));
      features[id]=m;
    }
    const errors=targets[s].map(l=>{
      const [x,y]=l.id==='head_base'?face.at(l.x,l.y):l.id.startsWith('eye')?
        eyes[Number(l.id.endsWith('R'))][1].at(l.x,l.y):features[l.id].at(l.x,l.y);
      return {name:l.key+l.i,e:Math.hypot(x-l.tx,y-l.ty)};
    }).sort((a,b)=>a.e-b.e);
    const width=i=>{
      const a=N['eye_'+sides[i]];
      return round(eyes[i][1].at(...a[3])[0]-eyes[i][1].at(...a[0])[0]);
    };
    const centers=eyes.map((group,i)=>{
      const pts=N['eye_'+sides[i]];
      return (group[1].at(...pts[0])[0]+group[1].at(...pts[3])[0])/2;
    });
    return {side,ink:clearance(p,s).map(round),gap:round(margin(s)),far:width(s),near:width(1-s),spacing:round(centers[1]-centers[0]),
      medianPct:round(50*(errors[13].e+errors[14].e)/W),maxPct:round(100*errors[27].e/W),
      worst:errors[27].name,axis:[N.nose[0],N.mouth[1],N.contour[2]].map(([x,y],i)=>
        round((i===1?features.mouth.at(x,y):face.at(x,y))[0]-x))};
  });
}

// Signed horizontal clearance to the projected skin at each ink row.
const ink = sides.map((side,s)=>['eyelid','brow','eyelid_closed','eyelid_happy'].map(name=>{
  const id=name+'_'+side, a=alpha(id);
  const m=name==='brow'?mesh(id,9,5):eyes[s].find(m=>m.id===id);
  const {x,y,width,height}=m.b, edge=[];
  for(let j=y;j<y+height;j++) for(let i=0;i<width;i++) {
    const px=s?x+width-1-i:x+i;
    if(a(px,j)>=1) { edge.push([px+s,j+.5]); break; }
  }
  assert.ok(edge.length);
  return {m,edge};
}));

function clearance(p,s) {
  const line=cheek[s].map(([x,y])=>face.at(x,y));
  return ink[s].map(({m,edge},index)=>{
    if(index===1) m.vertices.forEach(([x,y],i)=>project(p,m.id,x,y,m.xy,i*2));
    let gap=Infinity;
    for(const [rx,ry] of edge) {
      const [x,y]=m.at(rx,ry);
      let lo=0,hi=line.length-1;
      while(hi-lo>1) {
        const mid=(lo+hi)>>1;
        if(line[mid][1]<y) lo=mid; else hi=mid;
      }
      const [a,b]=line[lo], [c,d]=line[hi];
      assert.ok(b<=y && y<=d && d>b);
      gap=Math.min(gap,(x-a-(c-a)*(y-b)/(d-b))*(s?-1:1));
    }
    return gap;
  });
}

function pitchReport({cal,pitchTargets}) {
  for(const {name,pitch,gain,data} of pitchTargets) {
    const p=pose(0,pitch,0,0,0,cal);
    deform(p,face);
    const meshes={head_base:face};
    for(const [s,side] of sides.entries()) {
      deform(p,eyes[s][1]);
      meshes['eye_'+side]=eyes[s][1];
    }
    for(const id of ['brow_L','brow_R','mouth']) {
      const m=mesh(id==='mouth'?'mouth_closed':id,9,id==='mouth'?7:5);
      m.vertices.forEach(([x,y],i)=>project(p,id,x,y,m.xy,i*2));
      meshes[id]=m;
    }
    const errors={}, shifts={}, all=[];
    for(const l of data) {
      const [x,y]=meshes[l.id].at(l.x,l.y);
      const key=l.key==='contour' && l.i===2 ? 'chin' : l.key.split('_')[0];
      const e=Math.hypot(x-l.tx,y-l.ty);
      (errors[key]??=[]).push(e);
      (shifts[key]??=[]).push(y-l.y);
      all.push(e);
    }
    const mean=a=>round(a.reduce((x,y)=>x+y,0)/a.length);
    all.sort((a,b)=>a-b);
    const followY=[[-1,.75],[1,.75],[0,.85],[0,.55]].map(([side,gain])=>{
      skullOffset(p.ctx,side,gain,tmp);
      return round(tmp[1]);
    });
    const grid=cal.config.parts.head_base.poses[pitch<0?1:7];
    assert.ok(grid.slice(0,10).every(x=>x===0));
    console.log(name,{gain,median:mean(all.slice(13,15)),max:round(all.at(-1)),followY,
      bottomY:grid.slice(-10).filter((_,i)=>i%2).map(v=>round(v*H))});
    console.table(Object.fromEntries(Object.keys(errors).map(k=>[k,{
      meanError:mean(errors[k]),maxError:round(Math.max(...errors[k])),dy:mean(shifts[k])
    }])));
  }
}

// C and R are co-tessellated. The bow only adds translation along each row.
// Check both ribbon extremes, also when the calibration is at a diagonal.
const sheets=['L','C','C'].map(k=>mesh('hair_front_'+k,23,31));
function checkHair(p) {
  const offset=[0,0];
  skullOffset(p.ctx,0,.85,offset);
  let min=Infinity;
  for(const m of sheets) {
    const left=m===sheets[0], bow=m===sheets[2], pivot=layer(m.id).pivot;
    evalBezier4x4((pivot.x-head.x)/head.width,(pivot.y-head.y)/head.height,p.warp,tmp);
    for(const drive of [-1,0,1]) {
      for(let i=0;i<m.vertices.length;i++) {
        const [x,y,,v]=m.vertices[i];
        projectKnitHair(x,y,v,left,p.ctx,tmp[0],tmp[1],offset[0],offset[1],
          drive*(left ? .30:.28),drive*(left ? .375:.35),-.35*drive,.45*drive,true,
          bow ? .32*drive:0,bow ? .40*drive:0,m.xy,i*2);
      }
      min=Math.min(min,m.minArea());
    }
  }
  return min;
}

export function verify({cal},stride=5) {
  let minFace=Infinity,minEye=Infinity,minHair=Infinity,count=0;
  const gaps=[Infinity,Infinity], inkGaps=[[Infinity,Infinity],[Infinity,Infinity]];
  const corners={};
  // Roll is rigid. Measure horizontal ink margins in the unrolled frame.
  for(let i=-100;i<=100;i+=stride) for(let j=-4;j<=4;j++) {
    const s=Number(i>0), corner=Math.abs(i)===100 && Math.abs(j)===4;
    const stats={face:Infinity,eye:Infinity,hair:Infinity,lash:Infinity,brow:Infinity};
    if(corner) corners[[i/100,j/4]]=stats;
    for(const roll of [0,-.35,.35]) for(const smile of [0,.5,1,1.15])
      for(const blink of [0,.1,.14,.5,1,1.15]) for(const open of [0,.5,1]) {
        const p=pose(i/100,j/4,roll,smile,open,cal,blink);
        stats.face=Math.min(stats.face,deform(p,face));
        // The mouth only drives the face FFD, not socket or lash geometry.
        if(!open) for(const group of eyes) for(const m of group)
          stats.eye=Math.min(stats.eye,deform(p,m,smile,blink));
        // Root glue has v=0 except for L (v=.004); check both extremes.
        if((!smile && !blink && !open) || (smile===1.15 && !blink && open===1))
          stats.hair=Math.min(stats.hair,checkHair(p));
        if(!roll && (corner || blink===1)) {
          gaps[s]=Math.min(gaps[s],margin(s));
          if(Math.abs(i)>=50) {
            const [lash,brow,closed,happy]=clearance(p,s);
            if(blink===1) {
              inkGaps[s][0]=Math.min(inkGaps[s][0],lash);
              inkGaps[s][1]=Math.min(inkGaps[s][1],brow);
            }
            stats.lash=Math.min(stats.lash,lash,closed,happy);
            stats.brow=Math.min(stats.brow,brow);
          }
        }
        count++;
      }
    minFace=Math.min(minFace,stats.face);
    minEye=Math.min(minEye,stats.eye);
    minHair=Math.min(minHair,stats.hair);
  }
  const result={count,minFace,minEye,minHair,gaps,inkGaps,corners};
  if(import.meta.main) console.log(result);
  assert.ok(inkGaps.flat().every(g=>g>0),'open lash or brow outside skin at |t| >= .5');
  assert.ok(Object.values(corners).every(c=>c.lash>0 && c.brow>0),'diagonal ink clearance');
  assert.ok(minFace>0 && minEye>0 && minHair>0,'non-positive triangle area');
  assert.ok(gaps.every(g=>g>=8),'far corner less than 8 px from skin edge');
  return result;
}

// Static pixel-center diagnostic. Permit contact with the upper iris, but
// count central pupil hits separately. Use the same cropped lock masks as Pixi.
export function verifyFringe(cal,pitch=0) {
  const offset=[0,0], frontAlpha=['L','C','R'].map(k=>alpha('hair_front_'+k));
  const irisAlpha=sides.map(side=>alpha('iris_'+side));
  const front=['L','C','C'].map(k=>mesh('hair_front_'+k,23,31));
  const frame={x:head.x-4,y:head.y-4,width:head.width+8,height:head.height+8};
  const traces=[-1,1].map(side=>traceCheek(frame,21,19,side,(x,y)=>{
    x+=frame.x; y+=frame.y;
    return y<640 && (y<619 || Math.abs(x-1032)<52) ? faceAlpha(x,y) : 0;
  }));
  let minArea=Infinity;
  const overlaps=[],core=[];
  for(let step=-20; step<=20; step++) {
    const t=step/20, s=Number(t>0);
    const p=pose(t,pitch,0,0,0,cal);
    skullOffset(p.ctx,0,.85,offset);
    for(const m of front) {
      const left=m===front[0], pivot=layer(m.id).pivot;
      evalBezier4x4((pivot.x-head.x)/head.width,(pivot.y-head.y)/head.height,p.warp,tmp);
      m.vertices.forEach(([x,y,u,v],i)=>{
        projectKnitHair(x,y,v,left,p.ctx,tmp[0],tmp[1],offset[0],offset[1],
          0,0,0,0,false,0,0,m.xy,i*2);
      });
      minArea=Math.min(minArea,m.minArea());
    }
    if(!step || step%10) continue;
    const iris=eyes[s][2], b=iris.b, pixels=new Set(), center=new Set();
    deform(p,iris);
    deform(p,face);
    const cfg=cal.occlusion;
    const strength=smoothstep01((Math.abs(t)-cfg.clipStartYaw)/(cfg.clipFullYaw-cfg.clipStartYaw));
    const poly=fringePolygon(traces[s],face.xy,s?1:-1,strength,0,rig.canvas.width,cfg.contourInsetPx);
    const key=(x,y)=>Math.round(x)+4096*Math.round(y);
    for(let y=b.y;y<b.y+b.height;y++) for(let x=b.x;x<b.x+b.width;x++) {
      if(irisAlpha[s](x,y)<=32) continue;
      const k=key(...iris.at(x+.5,y+.5));
      pixels.add(k);
      if(Math.hypot(x+.5-b.x-b.width/2,y+.5-b.y-b.height/2)<=6) center.add(k);
    }
    const hits=new Set(), central=new Set();
    for(let i=0;i<3;i++) for(let y=410;y<550;y++) for(let x=800;x<1250;x++) {
      let a=frontAlpha[i](x,y);
      if(i===1) {
        const fade=smoothstep01((y-325-95*smoothstep01((x-875)/52))/205);
        a*=1-fade*(1-smoothstep01((x-935)/48));
      }
      if(i===2) a*=smoothstep01((x-1172+Math.max(0,y-510)*.29)/39)*smoothstep01((y-338)/175);
      if(a<=32) continue;
      const [px,py]=front[i].at(x+.5,y+.5);
      const k=key(px,py);
      if(!pixels.has(k)) continue;
      if(i===s*2) {
        let j=2;
        while(j<poly.length-4 && poly[j+1]<py) j+=2;
        const edge=poly[j-2]+(poly[j]-poly[j-2])*(py-poly[j-1])/(poly[j+1]-poly[j-1]);
        if((px-edge)*(s?1:-1)<0) continue;
      }
      hits.add(k);
      if(center.has(k)) central.add(k);
    }
    overlaps.push(hits.size);
    core.push(central.size);
  }
  assert.ok(minArea>0,'front hair fold');
  return {minArea,overlaps,core};
}

if (import.meta.main) {
for (const amount of [.50,.62,.72,1]) {
  console.log('uniform',amount,report(build(amount)).map(r=>r.gap));
}
const amount=Number(process.argv.find(a=>a.startsWith('--scale='))?.slice(8)??.60);
assert.ok(amount>0 && amount<=1);
const fit=build(amount,.72,14);
console.log('translation',amount,'eye/brow shape',.72,'W',W,report(fit));
pitchReport(fit);
verify(fit);
for(const pitch of [-1,0,1]) console.log('fringe',pitch,verifyFringe(fit.cal,pitch));
const blinkAreas=eyes.map(group=>deform(pose(0),group[1],1,.5));
console.log('L/R lash minimum areas at 50% blink + full smile',blinkAreas);
assert.ok(blinkAreas.every(a=>a>0),'half blink lash fold');
if (process.argv.includes('--write')) {
  writeFileSync(file('layers/head_pose.json'), JSON.stringify(fit.config,null,2)+'\n');
  console.log('Exported',fit.config.rigRevision);
}
}
