import * as T from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildMusicShuttle } from "./shuttle-model";
import { createShuttleDisplay } from "./shuttle-display";

type Phase="waiting"|"passing"|"approaching"|"following"|"returning"|"departing";
export function createMusicShuttle(scene:T.Scene,camera:T.PerspectiveCamera,controls:OrbitControls,
  host:HTMLElement,frame:()=>T.Vector3|undefined,onInspect:(value:boolean)=>void,reduced:MediaQueryList,
  bodies:ReadonlyArray<{anchor:T.Object3D;radius:number}>,onScreenPress:()=>void,onDepartureStart:()=>void){
  const display=createShuttleDisplay(reduced,onScreenPress);
  const model=buildMusicShuttle(display.texture);
  const {root}=model;
  const unit=.20; // Fixed model scale in scene units, including during inspection.
  root.scale.setScalar(unit);scene.add(root);root.visible=false;
  const zero=new T.Vector3(),scratch=new T.Vector3(),shift=new T.Vector3();
  const start=new T.Vector3(),arrival=new T.Vector3(),velocity=new T.Vector3(),previous=new T.Vector3();
  const oldEye=new T.Vector3(),oldTarget=new T.Vector3(),fromEye=new T.Vector3(),fromTarget=new T.Vector3();
  const ndc=new T.Vector2(),ray=new T.Raycaster();
  const bounds=new T.Sphere(),surface=new T.Vector3();
  // The loaded hull spans 7.33 model units along X. The preview hull is nearly the same length.
  const hullLength=7.33*unit;
  // Nose, shoulders, wingtips, engine bells and fin in the shared model frame.
  const hullPoints=[[-3.7,0,0],[-2,.5,.75],[-2,.5,-.75],[2,-.3,2.9],[2,-.3,-2.9],
    [3.55,0,.65],[3.55,0,-.65],[2.5,2,0]].map(([x,y,z])=>new T.Vector3(x,y,z));
  const screenPoints=hullPoints.map(()=>new T.Vector2());
  const cursor=new T.Vector2(),edge=new T.Vector2(),offset=new T.Vector2();
  let phase:Phase="waiting",age=0,delay=1.1,oldNear=0,oldMin=0,oldMax=0;
  const approach=new T.CubicBezierCurve3();
  const passDirection=new T.Vector3(),viewUp=new T.Vector3(),dock=new T.Vector3();
  const tailAxis=new T.Vector3(),upAxis=new T.Vector3(),sideAxis=new T.Vector3();
  const steering=new T.Matrix4(),attitude=new T.Quaternion();
  const roll=new T.Quaternion(),rollAxis=new T.Vector3(1,0,0),upcoming=new T.Vector3();
  let crossingSeconds=0,turnSeconds=0,passSpeed=0,endRate=1;
  const finalLegSeconds=.95;
  let trackingBlend=0,transitionBlend=0;
  let anchor=zero,returnFrame=zero,highlight=false;
  const locked=()=>phase==="approaching" || phase==="following" || phase==="returning";
  function change(next:Phase){phase=next;age=0;}
  function spawn(){
    camera.updateMatrixWorld();
    const tanFov=1/camera.projectionMatrix.elements[5];
    const {width,height}=host.getBoundingClientRect();
    const lengthPx=T.MathUtils.randFloat(40,65);
    const depth=hullLength*height/(2*tanFov*lengthPx);
    const slant=T.MathUtils.randFloat(-.045,.045);
    const entryDepth=depth*(1+slant),exitDepth=depth*(1-slant);
    const angle=Math.random()*Math.PI*2;
    const dx=Math.cos(angle),dy=Math.sin(angle);
    const lane=T.MathUtils.randFloat(-.36,.36);
    const cx=-dy*lane,cy=dx*lane;
    // Extend the viewport by half a hull so the nose enters before the centre does.
    const edgeX=1+lengthPx/width,edgeY=1+lengthPx/height;
    function edgeDistance(x:number,y:number){
      return Math.min((edgeX-Math.sign(x)*cx)/Math.abs(x),(edgeY-Math.sign(y)*cy)/Math.abs(y));
    }
    const entry=edgeDistance(dx,dy),exit=edgeDistance(-dx,-dy);
    start.set((cx+dx*entry)*camera.aspect,cy+dy*entry,-1/tanFov).multiplyScalar(entryDepth*tanFov);
    arrival.set((cx-dx*exit)*camera.aspect,cy-dy*exit,-1/tanFov).multiplyScalar(exitDepth*tanFov);
    anchor=frame()??zero;
    camera.localToWorld(start).sub(anchor);camera.localToWorld(arrival).sub(anchor);
    velocity.subVectors(arrival,start);
    crossingSeconds=T.MathUtils.randFloat(8,12);
    if(reduced.matches)crossingSeconds*=1.5;
    velocity.divideScalar(crossingSeconds);
    const tail=velocity.clone().normalize().negate();
    const up=new T.Vector3(0,0,1).applyQuaternion(camera.quaternion).cross(tail).normalize();
    if(up.dot(camera.up)<0)up.negate();
    const side=new T.Vector3().crossVectors(tail,up);
    root.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(tail,up,side));
    root.rotateX(T.MathUtils.randFloat(-.28,.28));
    root.position.copy(start).add(anchor);root.visible=true;change("passing");
  }
  function enter(){
    if(phase!=="passing")return;
    // Release any projection camera before saving the shuttle's return view.
    onInspect(true);
    returnFrame=frame()??zero;oldEye.copy(camera.position).sub(returnFrame);
    oldTarget.copy(controls.target).sub(returnFrame);
    oldNear=camera.near;oldMin=controls.minDistance;oldMax=controls.maxDistance;
    camera.near=Math.min(oldNear,unit*.05);camera.updateProjectionMatrix();
    controls.minDistance=unit*2;controls.maxDistance=Math.max(oldMax,unit*70);
    host.focus({preventScroll:true});
    const direction=Math.floor(Math.random()*8);
    passDirection.set(direction&1 ? 1 : -1,direction&2 ? .34 : -.34,direction&4 ? .33 : -.33)
      .normalize().applyQuaternion(camera.quaternion);
    viewUp.set(0,1,0).applyQuaternion(camera.quaternion);
    const distance=unit*Math.max(6.7,4.7/(camera.aspect*Math.tan(T.MathUtils.degToRad(camera.fov/2))));
    camera.getWorldDirection(dock).multiplyScalar(distance).add(oldEye);
    controls.target.copy(dock).add(returnFrame);
    turnSeconds=reduced.matches ? 1.25 : 3.1;
    passSpeed=Math.min(hullLength*.85,distance*.6);
    approach.v0.copy(root.position).sub(returnFrame);
    // Match the incoming velocity, then roll out onto a short diagonal pass in front of the lens.
    approach.v1.copy(approach.v0).addScaledVector(velocity,turnSeconds/3);
    approach.v3.copy(dock).addScaledVector(passDirection,-passSpeed*finalLegSeconds);
    const shortHandle=passSpeed*turnSeconds/3;
    const turnHandle=Math.max(shortHandle,Math.min(approach.v0.distanceTo(dock)*.21,distance*1.55));
    approach.v2.copy(approach.v3).addScaledVector(passDirection,-turnHandle);
    endRate=shortHandle/turnHandle;
    anchor=returnFrame;
    previousAnchor.copy(anchor);
    transitionBlend=trackingBlend;
    controls.enabled=false;change("approaching");
  }
  function leave(){
    if(!locked() || phase==="returning")return;
    fromEye.copy(camera.position).sub(returnFrame);fromTarget.copy(controls.target).sub(returnFrame);
    transitionBlend=trackingBlend;
    controls.enabled=false;display.closeMenu();change("returning");
    onDepartureStart();
  }
  function restore(){
    controls.minDistance=oldMin;controls.maxDistance=oldMax;controls.enabled=true;
    camera.near=oldNear;camera.updateProjectionMatrix();
    camera.position.copy(oldEye).add(returnFrame);controls.target.copy(oldTarget).add(returnFrame);
    onInspect(false);
  }
  function reset(){
    trackingBlend=0;
    if(locked())restore();
    if(root.visible && phase!=="returning" && phase!=="departing")onDepartureStart();
    change("waiting");delay=1.1;root.visible=false;display.closeMenu();
  }
  function hit(x:number,y:number,pointerType="mouse"):T.Intersection|undefined{
    if(!root.visible || phase==="departing" || phase==="returning")return;
    const box=host.getBoundingClientRect();
    ndc.set((x-box.left)/box.width*2-1,1-(y-box.top)/box.height*2);
    ray.setFromCamera(ndc,camera);
    const depth=-scratch.copy(root.position).applyMatrix4(camera.matrixWorldInverse).z;
    if(depth<=camera.near)return;
    const padding=phase==="passing" ? (pointerType==="touch"?22:10) : 0;
    const worldPerPixel=2*depth/(box.height*camera.projectionMatrix.elements[5]);
    bounds.set(root.position,unit*4.8+padding*worldPerPixel);
    if(!ray.ray.intersectsSphere(bounds))return;
    // The mesh nearest the camera wins, including wings or the back of the fuselage.
    let point:T.Intersection|undefined=ray.intersectObject(root,true)[0];
    if(!point && padding){
      // Measure the margin in CSS pixels, rotating the silhouette with the mesh.
      cursor.set(x-box.left,y-box.top);
      hullPoints.forEach((v,i)=>{
        scratch.copy(v).applyMatrix4(model.airframe.matrixWorld).project(camera);
        screenPoints[i].set((1+scratch.x)*box.width/2,(1-scratch.y)*box.height/2);
      });
      const nearby=screenPoints.some((a,i)=>screenPoints.slice(i+1).some(b=>{
        edge.subVectors(b,a);offset.subVectors(cursor,a);
        const t=T.MathUtils.clamp(offset.dot(edge)/Math.max(edge.lengthSq(),1e-8),0,1);
        return offset.addScaledVector(edge,-t).lengthSq()<=padding*padding;
      }));
      if(nearby || (pointerType==="touch" && ray.ray.distanceToPoint(root.position)<=22*worldPerPixel))
        point={object:root,point:root.position,distance:root.position.distanceTo(ray.ray.origin)};
    }
    if(!point)return;
    for(const body of bodies){
      bounds.set(body.anchor.position,body.radius);
      if(ray.ray.intersectSphere(bounds,surface) && surface.distanceTo(ray.ray.origin)<point.distance)return;
    }
    return point;
  }
  function click(x:number,y:number,shuttlePart?:string){
    if(shuttlePart!==undefined && phase==="passing"){
      if(shuttlePart==="music-screen")display.openMenu();
      enter();return true;
    }
    const point=hit(x,y);
    if(!point){if(locked()){leave();return true;}return false;}
    const screen=point.object.name==="music-screen";
    if(screen && phase!=="following")display.openMenu();
    if(phase==="following" && screen && point.uv)display.press(point.uv.x,point.uv.y);
    else if(phase!=="approaching")enter();
    return true;
  }
  function canScroll(x:number,y:number){
    return phase==="following" && display.menuOpen() && hit(x,y)?.object.name==="music-screen";
  }
  function key(e:KeyboardEvent){
    if(e.repeat)return false;
    if(e.code==="KeyM" && !locked() && phase==="passing"){enter();return true;}
    if(!locked())return false;
    if(e.key==="Escape")leave();
    else if(e.code==="Space")display.toggle();
    else if(e.key==="ArrowRight")display.next();
    else if(e.key==="Enter"){
      if(phase==="following")display.openMenu();
    }
    else return false;
    return true;
  }
  // Traverse the broader turn early, matching speed at both ends of the curve.
  function curveParameter(t:number){return t+(1-endRate)*t*t*(1-t);}
  function curveDerivative(u:number,out:T.Vector3){
    const a=1-u;
    out.subVectors(approach.v1,approach.v0).multiplyScalar(a*a);
    out.addScaledVector(shift.subVectors(approach.v2,approach.v1),2*a*u);
    return out.addScaledVector(shift.subVectors(approach.v3,approach.v2),u*u).multiplyScalar(3);
  }
  function update(ms:number,now:number){
    const dt=Math.min(.2,ms/1000);age+=dt;
    if(phase==="waiting"){if(age>=delay)spawn();else return 0;}
    previous.copy(root.position);
    if(phase==="passing"){
      root.position.copy(start).add(anchor).addScaledVector(velocity,age);
      if(age>=crossingSeconds){change("departing");onDepartureStart();}
    }else if(phase!=="approaching"){
      root.position.addScaledVector(velocity,dt*(phase==="departing"?1+Math.min(age,2)*.6:1));
      root.position.add(shift.subVectors(anchor,previousAnchor));
    }
    previousAnchor.copy(anchor);
    if(phase==="approaching"){
      const t=Math.min(age/turnSeconds,1);
      trackingBlend=T.MathUtils.lerp(transitionBlend,1,t);
      camera.position.copy(oldEye).add(returnFrame);
      controls.target.copy(dock).add(returnFrame);
      const u=curveParameter(t);
      approach.getPoint(u,root.position).add(returnFrame);
      if(t<1){
        const rate=1+(1-endRate)*t*(2-3*t);
        curveDerivative(u,velocity).multiplyScalar(rate/turnSeconds);
      }else{
        velocity.copy(passDirection).multiplyScalar(passSpeed);
        root.position.addScaledVector(velocity,Math.min(age-turnSeconds,finalLegSeconds));
      }
      curveDerivative(curveParameter(Math.min(1,t+.16/turnSeconds)),tailAxis).normalize().negate();
      sideAxis.crossVectors(tailAxis,viewUp).normalize();
      upAxis.crossVectors(sideAxis,tailAxis);
      attitude.setFromRotationMatrix(steering.makeBasis(tailAxis,upAxis,sideAxis));
      curveDerivative(curveParameter(Math.min(1,t+.48/turnSeconds)),upcoming).normalize();
      const bank=reduced.matches ? 0 : T.MathUtils.clamp(upcoming.dot(sideAxis)*1.25,-.42,.42);
      attitude.multiply(roll.setFromAxisAngle(rollAxis,bank));
      const angle=root.quaternion.angleTo(attitude);
      const maxTurnRate=reduced.matches ? 5 : 2.8;
      root.quaternion.rotateTowards(attitude,Math.min(maxTurnRate*dt,angle*(1-Math.exp(-dt*12))));
      if(age>=turnSeconds+finalLegSeconds){controls.enabled=true;change("following");}
    }else if(phase==="following"){
      trackingBlend=1;
      shift.subVectors(root.position,previous);camera.position.add(shift);controls.target.add(shift);
    }else if(phase==="returning"){
      const t=T.MathUtils.smootherstep(age,0,reduced.matches?.13:.85);
      trackingBlend=transitionBlend*(1-t);
      camera.position.lerpVectors(fromEye,oldEye,t).add(returnFrame);
      controls.target.lerpVectors(fromTarget,oldTarget,t).add(returnFrame);
      if(t===1){restore();change("departing");}
    }else if(phase==="departing" && age>3 && outsideView()){
      root.visible=false;change("waiting");delay=4+Math.random()*6;
    }
    const rangeInHullLengths=camera.position.distanceTo(root.position)/hullLength;
    const proximity=1-T.MathUtils.smoothstep(rangeInHullLengths,1.8,7);
    const thrust=phase==="departing" ? 1.45 : locked() ? .78 : 1.12;
    model.updateFlight(dt,thrust,proximity,reduced.matches);
    root.updateMatrixWorld();
    model.hover(highlight);
    display.draw(now,dt);
    return trackingBlend;
  }
  const previousAnchor=new T.Vector3();
  function outsideView(){
    const p=scratch.copy(root.position).project(camera);
    return Math.abs(p.x)>1.18 || Math.abs(p.y)>1.18 || p.z>1 || p.z< -1;
  }
  return {loadFullModel:model.loadFullModel,locked,click,hit,key,leave,reset,update,velocity,canScroll,scroll:display.scroll,
    hover(value:boolean){highlight=value;},
    dispose(){model.dispose();display.dispose();}
  };
}
