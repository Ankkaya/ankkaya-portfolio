import { createSignalInterference } from "./report-interference";
import { clipDepth, panelMatrix, rectangle, type Point, type Vertex } from "./report-plane";
import type { Object3D, PerspectiveCamera, Vector3 } from "three";

type Projector={ship:Object3D;aimProjector:(target:Vector3,now:number,progress:number)=>{x:number;y:number;depth:number;radius:number}};
export type PrepareReport = (id:number,camera:PerspectiveCamera,source:Projector)=>ReturnType<typeof createReportProjection>|undefined;

const tau=2*Math.PI;
const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));

// Fractions of the available travel keep the same composition on viewport resize.
function reportLayout(view:DOMRect,box:DOMRect,slot:Point) {
  const freeX=Math.max(0,view.width-box.width),freeY=Math.max(0,view.height-box.height);
  const padX=Math.min(16,freeX/2),padY=Math.min(16,freeY/2);
  return new DOMRect(view.left+padX+slot.x*(freeX-2*padX),view.top+padY+slot.y*(freeY-2*padY),box.width,box.height);
}

function chooseSlot(host:HTMLElement,area:DOMRect,box:DOMRect,ship:Vector3){
  const view=host.getBoundingClientRect();
  const sx=view.left+(1+ship.x)*view.width/2,sy=view.top+(1-ship.y)*view.height/2;
  const obstacles=[new DOMRect(sx-28,sy-28,56,56),
    ...Array.from(host.parentElement!.querySelectorAll(".atlas-readout"),el=>el.getBoundingClientRect())];
  const desiredGap=.19*Math.min(view.width,view.height);
  let best={x:.5,y:.5},least=Infinity,bestGap=-1;
  const candidates=Array.from({length:36},()=>({x:Math.random(),y:Math.random()}));
  candidates.push({x:0,y:0},{x:1,y:0},{x:0,y:1},{x:1,y:1});
  for(const slot of candidates){
    const r=reportLayout(area,box,slot);
    const overlap=obstacles.reduce((sum,o)=>sum+
      Math.max(0,Math.min(r.right,o.right+8)-Math.max(r.left,o.left-8))*
      Math.max(0,Math.min(r.bottom,o.bottom+8)-Math.max(r.top,o.top-8)),0);
    const gap=Math.hypot(Math.max(0,r.left-sx,sx-r.right),Math.max(0,r.top-sy,sy-r.bottom));
    if(overlap===0 && gap>=desiredGap)return slot;
    if(overlap<least || (overlap===least && gap>bestGap)){best=slot;least=overlap;bestGap=gap;}
  }
  return best;
}

function overlapsViewport(points:Point[],width:number,height:number) {
  if(points.length<3 || points.every(p=>p.x<0) || points.every(p=>p.x>width)
    || points.every(p=>p.y<0) || points.every(p=>p.y>height))return false;
  const area=points.reduce((sum,a,i)=>{
    const b=points[(i+1)%points.length];return sum+a.x*b.y-a.y*b.x;
  },0);
  return points.every((a,i)=>{
    const b=points[(i+1)%points.length];
    const nx=Math.sign(area)*(a.y-b.y),ny=Math.sign(area)*(b.x-a.x);
    return nx*((nx>0 ? width : 0)-a.x)+ny*((ny>0 ? height : 0)-a.y)>=0;
  });
}
// Keep rendering distant or edge-on screens at their true size, but offer a way back
// when the projected face is too small to click reliably.
function isReachable(face:Point[],width:number,height:number){
  const xs=face.map(p=>p.x),ys=face.map(p=>p.y);
  const w=Math.min(width,Math.max(...xs))-Math.max(0,Math.min(...xs));
  const h=Math.min(height,Math.max(...ys))-Math.max(0,Math.min(...ys));
  const area=face.reduce((sum,a,i)=>{
    const b=face[(i+1)%face.length];
    return sum+a.x*b.y-a.y*b.x;
  },0);
  return w>=24 && h>=24 && Math.abs(area)>=2*24*24;
}
// One soft scattering texture per report. Mapping the triangle to each lit side
// keeps the strands anchored to the aperture as the projector or screen moves.
function makeShaftTexture(){
  const texture=document.createElement("canvas");
  const width=texture.width=512,height=texture.height=256;
  const ctx=texture.getContext("2d")!;
  const image=ctx.createImageData(width,height);
  for(let y=0;y<height;y++){
    const depth=(y+.5)/height;
    for(let x=Math.floor((1-depth)*width/2);x<(1+depth)*width/2;x++){
      const u=.5+((x+.5)/width-.5)/depth;
      const edge=clamp(Math.min(u,1-u)*20,0,1);
      const streak=(.5+.5*Math.sin(530*u+3*Math.sin(51*u)))**5;
      const patch=(.5+.5*Math.sin(63*u+depth*6)*Math.cos(137*u-depth*12));
      const broad=.5+.5*Math.cos(29*u+1.6*Math.sin(15*u)-depth*1.8);
      const i=(y*width+x)*4;
      image.data[i]=176;image.data[i+1]=233;image.data[i+2]=252;
      image.data[i+3]=255*edge*(.13*broad+streak*(.09+.39*patch))*(1-.54*depth);
    }
  }
  ctx.putImageData(image,0,0);
  return texture;
}

function bloom(ctx:CanvasRenderingContext2D,x:number,y:number,radius:number,power:number){
  if(radius<=0)return;
  const glow=ctx.createRadialGradient(x,y,0,x,y,radius);
  glow.addColorStop(0,`rgba(237,255,255,${power})`);
  glow.addColorStop(.13,`rgba(191,246,255,${power*.77})`);
  glow.addColorStop(.42,`rgba(125,219,251,${power*.28})`);
  glow.addColorStop(1,"rgba(109,216,250,0)");
  ctx.fillStyle=glow;
  ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
}

// Coordinates are relative to the actual projected side lens. The visible side
// faces end at the receiving edges, leaving the front clear for stars and type.
function drawBeam(ctx:CanvasRenderingContext2D,corners:Point[],axis:Point,lensRadius:number,texture:HTMLCanvasElement){
  const cross=corners.map((a,i)=>{const b=corners[(i+1)%4];return a.x*b.y-a.y*b.x;});
  const winding=Math.sign(cross.reduce((sum,value)=>sum+value,0)) || 1;
  const inside=cross.every(value=>value*winding>=0);
  const hull=new Path2D();
  for(let i=0;i<4;i++){
    const a=corners[i],b=corners[(i+1)%4];
    if(!inside && cross[i]*winding>=0)continue;
    hull.moveTo(0,0);hull.lineTo(a.x,a.y);hull.lineTo(b.x,b.y);hull.closePath();
  }
  const angles=corners.map(p=>Math.atan2(p.y,p.x)).sort((a,b)=>a-b);
  let start=angles[0],largestGap=0;
  for(let i=0;i<4;i++){
    const next=i===3 ? angles[0]+tau : angles[i+1];
    if(next-angles[i]>largestGap){largestGap=next-angles[i];start=next;}
  }
  const span=inside ? tau : tau-largestGap;
  const axisAngle=Math.atan2(axis.y,axis.x);
  const shafts=ctx.createConicGradient(start,0,0);
  for(let i=0;i<=48;i++){
    const u=i/48,angle=span*u;
    const offset=start+angle-axisAngle;
    const nearAxis=Math.exp(-2*(1-Math.cos(offset))/(.012+span*span*.055));
    const strength=inside ? .16 : Math.min(1,u/.04,(1-u)/.04)*(.24+.18*nearAxis);
    shafts.addColorStop(angle/tau,`rgba(163,232,255,${strength})`);
  }
  shafts.addColorStop(1,"rgba(163,232,255,0)");
  ctx.fillStyle=shafts;ctx.fill(hull);
  for(let i=0;i<4;i++){
    const a=corners[i],b=corners[(i+1)%4];
    if(!inside && cross[i]*winding>=0)continue;
    ctx.save();
    if(inside)ctx.globalAlpha=.45;
    ctx.transform((b.x-a.x)/texture.width,(b.y-a.y)/texture.width,
      (a.x+b.x)/(2*texture.height),(a.y+b.y)/(2*texture.height),(a.x-b.x)/2,(a.y-b.y)/2);
    ctx.drawImage(texture,0,0);
    ctx.restore();
  }

  const reach=Math.max(...corners.map(p=>Math.hypot(p.x,p.y)));
  const fade=ctx.createRadialGradient(0,0,0,0,0,reach);
  fade.addColorStop(0,"rgba(0,0,0,1)");fade.addColorStop(.22,"rgba(0,0,0,.88)");
  fade.addColorStop(.58,"rgba(0,0,0,.73)");fade.addColorStop(1,"rgba(0,0,0,.48)");
  ctx.globalCompositeOperation="destination-in";ctx.fillStyle=fade;ctx.fill(hull);

  ctx.globalCompositeOperation="lighter";
  bloom(ctx,0,0,Math.min(reach*.25,lensRadius*7),1);
}

function drawScreen(ctx:CanvasRenderingContext2D,corners:Point[],vertices:Vertex[],lens:Vertex,reach:number,size:number){
  // Sample illumination on the receiving plane before perspective projection.
  const rimColor=(p:Vertex)=>{
    const distance=Math.hypot(p.x-lens.x,p.y-lens.y,p.z-lens.z);
    const light=.18+.24/(1+(distance/reach)**2);
    return `rgba(166,226,244,${light})`;
  };
  ctx.globalCompositeOperation="lighter";
  for(let i=0;i<corners.length;i++){
    const next=(i+1)%corners.length;
    const p=vertices[i],q=vertices[next];
    const alongU=p.u===q.u && (p.u===0 || p.u===1);
    const alongV=p.v===q.v && (p.v===0 || p.v===1);
    if(!alongU && !alongV)continue;
    const a=corners[i],b=corners[next];
    const rim=ctx.createLinearGradient(a.x,a.y,b.x,b.y);
    rim.addColorStop(0,rimColor(p));rim.addColorStop(1,rimColor(q));
    ctx.strokeStyle=rim;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
    ctx.globalAlpha=.14;ctx.lineWidth=Math.min(6,size*.055);ctx.stroke();
    ctx.globalAlpha=1;ctx.lineWidth=Math.min(1.45,size*.018);ctx.stroke();
  }
}

export function createReportProjection(canvas:HTMLCanvasElement, panel:HTMLElement, host:HTMLElement,
  reduced:MediaQueryList,camera:PerspectiveCamera,source:Projector){
  const ctx=canvas.getContext("2d");
  const texture=ctx ? makeShaftTexture() : null;
  const anchor=panel.parentElement!;
  const area=anchor.parentElement!;
  const updateSignal=createSignalInterference(panel);
  camera.updateMatrixWorld();
  const shipPosition=source.ship.getWorldPosition(camera.position.clone());
  const screen=shipPosition.clone().applyMatrix4(camera.matrixWorldInverse);
  const initialDepth=Math.max(camera.near*2,-screen.z*(.28+.12*Math.random()));
  const referenceEye=camera.getWorldPosition(camera.position.clone()).sub(shipPosition);
  const referenceOrientation=camera.getWorldQuaternion(camera.quaternion.clone());
  const worldRight=screen.clone().set(1,0,0).applyQuaternion(referenceOrientation);
  const worldDown=screen.clone().set(0,-1,0).applyQuaternion(referenceOrientation);
  const across=worldRight.clone(),down=worldDown.clone(),origin=screen.clone();
  const initialFocalY=camera.projectionMatrix.elements[5];
  const slot=chooseSlot(host,area.getBoundingClientRect(),anchor.getBoundingClientRect(),shipPosition.clone().project(camera));
  let hitPolygon:Point[]=[];
  function contains(x:number,y:number){
    if(hitPolygon.length<3)return false;
    let positive=false,negative=false;
    for(let i=0;i<hitPolygon.length;i++){
      const a=hitPolygon[i],b=hitPolygon[(i+1)%hitPolygon.length];
      const cross=(b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x);
      positive ||= cross>0;
      negative ||= cross<0;
    }
    return positive!==negative;
  }
  let started:number|undefined,lastGeometry="";
  let closingAt:number|undefined,closeFrom=0,t=0;
  function retract(now:number){
    if(closingAt!==undefined)return;
    closingAt=now;
    closeFrom=t;
    hitPolygon=[];
    panel.inert=true;
  }
  function draw(now:number){
    started??=now;
    if(closingAt===undefined)t=reduced.matches ? 1 : clamp((now-started)/2400,0,1);
    else t=reduced.matches ? 0 : Math.max(0,closeFrom-Math.max(0,now-closingAt)/2000);
    const view=host.getBoundingClientRect();
    if(!view.width || !view.height){hitPolygon=[];return false;}
    const box=anchor.getBoundingClientRect(),layer=canvas.getBoundingClientRect();
    // Lay out the screen in the original observer's frame, carried along by the ship.
    // Resizing can reflow the report without resetting any camera travel.
    const layout=reportLayout(area.getBoundingClientRect(),box,slot);
    const ndcX=2*(layout.left+layout.width/2-view.left)/view.width-1;
    const ndcY=1-2*(layout.top+layout.height/2-view.top)/view.height;
    source.ship.getWorldPosition(shipPosition);
    screen.set(ndcX*initialDepth*view.width/(initialFocalY*view.height),ndcY*initialDepth/initialFocalY,-initialDepth)
      .applyQuaternion(referenceOrientation).add(referenceEye).add(shipPosition);
    camera.updateMatrixWorld();
    const light=source.aimProjector(screen,now,t);
    screen.applyMatrix4(camera.matrixWorldInverse);
    const travel=t*t*(3-2*t);
    const unit=2*initialDepth/(view.height*initialFocalY);
    across.copy(worldRight).transformDirection(camera.matrixWorldInverse).multiplyScalar(unit*travel);
    down.copy(worldDown).transformDirection(camera.matrixWorldInverse).multiplyScalar(unit*travel);
    origin.set(light.x,light.y,-light.depth).lerp(screen,travel);
    const center={x:origin.x,y:origin.y,z:origin.z,u:.5,v:.5};
    origin.addScaledVector(across,-box.width/2).addScaledVector(down,-box.height/2);
    const face=rectangle(origin,across,down,box.width,box.height);
    const near=camera.near,far=camera.far;
    const clipped=clipDepth(face,near,far);
    const focal=view.height*camera.projectionMatrix.elements[5]/2;
    const cx=view.left-layer.left+view.width/2,cy=view.top-layer.top+view.height/2;
    const project=(p:Vertex):Point=>({x:cx-focal*p.x/p.z,y:cy+focal*p.y/p.z});
    const corners=clipped.map(project);
    const onScreen=travel>0 && overlapsViewport(corners,layer.width,layer.height);
    const reachable=onScreen && isReachable(corners,layer.width,layer.height);
    hitPolygon=closingAt===undefined && onScreen && travel>.3 ? corners.map(p=>({x:p.x+layer.left,y:p.y+layer.top})) : [];
    panel.style.visibility=onScreen ? "visible" : "hidden";
    if(t===1 && !panel.hasAttribute("data-projected"))panel.setAttribute("data-projected","");
    updateSignal(now,box.width,box.height,closingAt===undefined && onScreen && t===1 && !reduced.matches && !document.hidden);

    const matrix=panelMatrix(origin,across,down,focal,cx+layer.left-box.left,cy+layer.top-box.top,initialDepth);
    const lens={x:light.x,y:light.y,z:-light.depth,u:.5,v:0};
    const lensVisible=light.depth>=near && light.depth<=far;
    const dpr=Math.min(devicePixelRatio,2);
    const key=[matrix,box.width,box.height,cx,cy,focal,light.x,light.y,light.depth,light.radius,
      near,far,layer.width,layer.height,dpr,t].join("|");
    if(key===lastGeometry)return reachable;
    lastGeometry=key;
    panel.setAttribute("data-projecting","");
    panel.style.transform=matrix;
    panel.style.clipPath=clipped===face || !onScreen ? "none" :
      `polygon(${clipped.map(p=>`${100*p.u}% ${100*p.v}%`).join(",")})`;
    panel.style.opacity=String(clamp((travel-.26)/.64,0,1));
    if(!ctx || !texture)return reachable;
    const width=Math.round(layer.width*dpr),height=Math.round(layer.height*dpr);
    if(canvas.width!==width || canvas.height!==height){canvas.width=width;canvas.height=height;}
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,layer.width,layer.height);
    if(!travel)return false;
    const aperture=lensVisible ? project(lens) : null;
    const lensRadius=lensVisible ? Math.max(.35,light.radius*focal/light.depth) : 0;
    ctx.save();
    if(aperture && clipped===face){
      const relative=corners.map(p=>({x:p.x-aperture.x,y:p.y-aperture.y}));
      ctx.save();ctx.translate(aperture.x,aperture.y);
      const aim=project(center);
      drawBeam(ctx,relative,{x:aim.x-aperture.x,y:aim.y-aperture.y},lensRadius,texture);
      ctx.restore();
    }else{
      // From within the beam its apex can be behind the eye. Clip the four
      // actual shaft walls before projection instead of inventing a 2D apex.
      ctx.fillStyle="rgba(163,232,255,.14)";
      for(let i=0;i<4;i++){
        const wall=clipDepth([lens,face[i],face[(i+1)%4]],near,far).map(project);
        if(!overlapsViewport(wall,layer.width,layer.height))continue;
        ctx.beginPath();
        wall.forEach((p,j)=>{if(j===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y);});
        ctx.closePath();ctx.fill();
      }
      if(aperture)bloom(ctx,aperture.x,aperture.y,Math.min(40,lensRadius*7),1);
    }
    if(onScreen){
      const reach=Math.max(1e-10,Math.hypot(center.x-lens.x,center.y-lens.y,center.z-lens.z));
      const size=Math.min(layer.height,Math.min(box.width,box.height)*unit*travel*focal/Math.max(near,-origin.z));
      drawScreen(ctx,corners,clipped,lens,reach,size);
    }
    ctx.restore();
    return reachable;
  }
  return {draw,contains,retract,get unfolded(){return t===1;},get retracted(){return closingAt!==undefined && t===0;}};
}
