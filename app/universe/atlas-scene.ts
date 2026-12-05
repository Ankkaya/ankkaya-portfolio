import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { frameOverview } from "./overview-camera";
import { bodies, orbit, epoch, dayMs } from "./orbits";
import { createProbe } from "./probe";
import { createSkyEvents } from "./sky-events";
import { createLensRenderer } from "./gravitational-lens";
import { createOpeningRoll } from "./opening-roll";
import { createStarSky } from "./star-twinkle";
import { createSkyDetail } from "./sky-detail";
import { loadDetailImage, releaseImage, type DetailImage } from "./detail-image";
import { createFlightDust, forwardDistance } from "./forward-flight";
import { createDeepSkyTour } from "./deep-sky-tour";
import { createSolarVisibility } from "./solar-visibility";
import type { PrepareReport } from "./report-projection";
import { captureReportView } from "./report-camera";
import { createDustRings } from "./planet-rings";
import { createMusicShuttle } from "./music-shuttle";

export type Playback = { speed:number; paused:boolean; tracks:boolean; focus:number; reset:number };
export type Survey = { id:number; name:string } & (
  { phase:"flight" | "scan" | "positioning" } |
  { phase:"report"; kind:"project" } |
  { phase:"report"; kind:"profile"; intro:string; rows:[string,string][] } |
  { phase:"report"; kind:"planet"; rows:[string,string][]; utc:string }
);
const turn = Math.PI * 2, rad = Math.PI / 180;
const obliquity = 23.4392911 * rad;
// IAU north pole (J2000 RA, Dec), approximate signed sidereal period in days,
// reference prime-meridian phase and schematic radius in scene units.
const surfaces = [
  ["mercury",281.01,61.45,58.646,329.60,.025],
  ["venus_atmosphere",272.76,67.16,-243.025,160.20,.038],
  ["earth_daymap",0,90,.99726968,280.46,.043],
  ["mars",317.68,52.89,1.025956,176.63,.034],
  ["jupiter",268.06,64.50,.41354,284.95,.48],
  ["saturn",40.59,83.54,.44401,38.90,.38],
  ["uranus",257.31,-15.18,-.71833,203.81,.26],
  ["neptune",299.36,43.46,.67125,249.98,.25],
  ["sun",286.13,63.87,25.38,84.18,.13]
] as const;
const xAxis = new T.Vector3(1,0,0);
function equatorial(ra:number,dec:number) {
  return new T.Vector3(Math.cos(dec*rad)*Math.cos(ra*rad),Math.sin(dec*rad),-Math.cos(dec*rad)*Math.sin(ra*rad)).applyAxisAngle(xAxis,-obliquity);
}

export function mountSolar(host:HTMLElement, read:()=>Playback, report:(utc:string)=>void, status:(message:string)=>void,
  survey:(value:Survey|null)=>void, prepareReport:PrepareReport, removeReport:(id:number)=>void,
  onOverviewReady:()=>void, onShuttleInspect:(value:boolean)=>void, onScreenPress:()=>void, onShuttleDepartureStart:()=>void,
  onOverviewProgress?:(percent:number)=>void) {
  const renderer = new T.WebGLRenderer({antialias:true});
  const touchDisplay=matchMedia("(pointer: coarse)").matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio,touchDisplay ? 1.5 : 2));
  host.appendChild(renderer.domElement);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(42,1,.001,1400);
  const controls = new OrbitControls(camera,renderer.domElement);
  controls.enablePan=false; controls.enableDamping=true;
  const dust=createFlightDust();
  scene.add(dust.mesh);
  const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");
  let overviewLoaded=false,overviewShown=false,failed=false,disposed=false;
  let overviewAt=0,firstFrameSubmitted=false;
  let openingReady=false,openingPercent=0;
  const warning="部分贴图加载失败，请刷新预览。";
  const manager=new T.LoadingManager(()=>{overviewLoaded=true;});
  manager.onProgress=(_url,loaded,total)=>onOverviewProgress?.(Math.floor(loaded/total*75));
  function assetError(){
    if(disposed)return;
    failed=true;
    if(overviewShown)status(warning);
  }
  manager.onError=assetError;
  const loader=new T.TextureLoader(manager), textures:T.Texture<DetailImage>[]=[];
  function texture(name:string,source=loader) {
    const map=source.load("/solar/"+name);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    textures.push(map);return map;
  }
  const tourManager=new T.LoadingManager();
  tourManager.onError=assetError;
  const tourLoader=new T.TextureLoader(tourManager);
  const deepSky=createDeepSkyTour(camera,name=>texture(name,tourLoader));
  scene.add(deepSky.root);
  const requests:{body:number;start:()=>void}[]=[],uploads:(()=>void)[]=[];
  let outstanding=0;
  let lastUploadWasSky=false;
  const detailAbort=new AbortController();
  function progressiveMap(body:number,name:string,apply:(map:T.Texture)=>void){
    requests.push({body,start(){
      outstanding++;
      loadDetailImage(name,true,detailAbort.signal).then(image=>{
        if(disposed){releaseImage(image);return;}
        const map=new T.Texture(image);
        map.flipY=image instanceof HTMLImageElement;
        map.colorSpace=T.SRGBColorSpace;
        map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
        map.needsUpdate=true;textures.push(map);
        uploads.push(()=>{
          renderer.initTexture(map);apply(map);outstanding--;
        });
      }).catch(()=>{outstanding--;assetError();});
    }});
    return texture("preview/"+name.replace(/\.[^.]+$/,".webp"));
  }
  const overviewObjects=new T.Group();scene.add(overviewObjects);
  const skyMap=texture("preview/sky.webp");
  skyMap.wrapS=T.RepeatWrapping;
  const starSky=createStarSky(skyMap,camera,obliquity,renderer.getPixelRatio());
  const skyDetail=createSkyDetail(starSky,renderer,camera,assetError,()=>shuttle.loadFullModel());
  const sky=skyDetail.root;
  sky.rotation.x=-obliquity;
  sky.renderOrder=-10;
  overviewObjects.add(sky);
  const lens=createLensRenderer(renderer,scene,camera,[sky]);
  let drawOpeningRoll:((now:number)=>void)|undefined;
  let cancelOpeningRoll:(()=>void)|undefined;
  function rollOpening(image:HTMLImageElement, show:()=>void, finish:()=>void){
    cancelOpeningRoll?.();
    const roll=createOpeningRoll(renderer,image);
    let visible=false;
    const cancel=()=>{
      if(cancelOpeningRoll!==cancel)return;
      drawOpeningRoll=undefined;
      cancelOpeningRoll=undefined;
      roll.dispose();
    };
    cancelOpeningRoll=cancel;
    drawOpeningRoll=now=>{
      if(renderer.getContext().isContextLost() || roll.draw(now)){
        cancel();
        finish();
      }else if(!visible){
        visible=true;
        show();
      }
    };
    return cancel;
  }
  const updateSkyEvents=createSkyEvents(scene,camera,lens.state);
  scene.add(new T.AmbientLight(0xd4e2ff,.28), new T.PointLight(0xfff5e5,2.4,0,0));
  const tracks=new T.Group(); scene.add(tracks);
  const stars=surfaces.map(([file,ra,dec,,,radius],i)=>{
    const anchor=new T.Group(), pole=equatorial(ra,dec);
    const zero=i===2?xAxis.clone():equatorial(ra+90,0);
    anchor.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(zero,pole,zero.clone().cross(pole).normalize()));
    const material=i===8?new T.MeshBasicMaterial():new T.MeshStandardMaterial({roughness:1});
    material.map=progressiveMap(i,file+".jpg",map=>{material.map=map;});
    const mesh=new T.Mesh(new T.SphereGeometry(radius,96,64), material);
    anchor.add(mesh);overviewObjects.add(anchor);
    if(i===2){
      const clouds=new T.MeshStandardMaterial({transparent:true,opacity:.85,depthWrite:false});
      clouds.alphaMap=progressiveMap(i,"earth_clouds.jpg",map=>{clouds.alphaMap=map;});
      const cloudLayer=new T.Mesh(new T.SphereGeometry(radius*1.003,96,64),clouds);
      mesh.add(cloudLayer);
    }
    let ring: T.Mesh | undefined=createDustRings(file,radius);
    if(i===5){
      const inner=radius*1.23,outer=radius*2.28;
      const geom=new T.RingGeometry(inner,outer,192);
      const p=geom.attributes.position;
      for(let j=0;j<p.count;j++)geom.attributes.uv.setXY(j,(Math.hypot(p.getX(j),p.getY(j))-inner)/(outer-inner),.5);
      const rings=new T.MeshStandardMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,roughness:1});
      rings.map=progressiveMap(i,"saturn_ring_alpha.png",map=>{rings.map=map;});
      ring=new T.Mesh(geom,rings);
    }
    if(ring){
      ring.rotation.x=-Math.PI/2;
      ring.geometry.computeBoundingSphere();
      anchor.add(ring);
    }
    if(i<8){
      const points=Array.from({length:256},(_,j)=>new T.Vector3(...orbit(bodies[i],0,j*turn/256)));
      tracks.add(new T.LineLoop(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:0x748ba8,transparent:true,opacity:.4})));
    }
    const label=document.createElement("span");
    label.className="atlas-label";label.textContent=i===8?"太阳":bodies[i][0];host.appendChild(label);
    return {anchor,mesh,label,ring,radius,identification:1};
  });
  const solarVisibility=createSolarVisibility(stars,stars[8].anchor,renderer.getPixelRatio());
  overviewObjects.add(solarVisibility.point);
  const halo=document.createElement("span");
  const starRay=new T.Ray(camera.position);
  function clearStarSightline(direction:T.Vector3){
    starRay.direction.copy(direction);
    return stars.every(({anchor,radius})=>starRay.distanceSqToPoint(anchor.position)>radius*radius);
  }
  halo.className="atlas-hover-halo";
  halo.setAttribute("aria-hidden","true");
  host.appendChild(halo);
  const pointer=new T.Vector2(), ndc=new T.Vector2(), picker=new T.Raycaster();
  const hitSphere=new T.Sphere(), hitPoint=new T.Vector3();
  type Mission={id:number;target:number;probe:ReturnType<typeof createProbe>;phase:Survey["phase"];projection?:ReturnType<PrepareReport>};
  let active:Mission|undefined, nextId=0;
  const returning=new Set<Mission>();
  let reportInView=true;
  let reportView:ReturnType<typeof captureReportView>|undefined;
  let targetZoom=camera.zoom;
  function viewingSurvey(){return active?.phase==="report" ? reportInView : !!active;}
  function showPhase(phase:Survey["phase"],i:number){
    if(!active)return;
    const id=active.id;
    const planet=bodies[i];
    const name=planet?.[0] ?? "太阳";
    active.phase=phase;
    reportInView=true;
    if (phase!=="report") { survey({id,phase,name}); return; }
    if(surfaces[i][0]==="uranus"){
      survey({id,phase,name,kind:"project"});
      return;
    }
    if(surfaces[i][0]==="jupiter"){
      survey({id,phase,name,kind:"profile",intro:"6 年前端开发经验，3 年后端开发经验。做过从 0 到 1 落地的项目，参与过多个商业项目的开发与运维，也开源了多个个人项目。",rows:[
        ["前端开发","Vue、React、Ant Design、Tailwind CSS、Vite"],
        ["后端开发","NestJS、Redis、Docker、Prisma、SQL"],
        ["跨平台开发","Tauri、Flutter、uni-app"],
        ["Agent 开发","LangChain、PostgreSQL、RabbitMQ、Milvus、Neo4j"]
      ]});
      return;
    }
    const rotation=surfaces[i][3];
    const rows:[string,string][] = planet ? [
      ["日心距离",stars[i].anchor.position.length().toFixed(3)+" AU"],
      ["公转周期",(360*36525/planet[8]).toLocaleString("zh-CN",{maximumFractionDigits:1})+" 天"],
      ["恒星自转周期",Math.abs(rotation*24).toFixed(2)+" 小时"]
    ] : [
      ["天体类型","恒星"],
      ["模型自转周期",rotation+" 天"],
      ["自转北极赤纬",surfaces[i][2]+"°"]
    ];
    survey({id,phase,name,kind:"planet",rows,utc:new Date(simMs).toISOString().slice(0,19).replace("T"," ")});
  }
  function closeSurvey(){
    if(!active)return;
    targetZoom=1;
    const now=performance.now();
    reportView?.release();reportView=undefined;
    if(active.projection)active.projection.retract(now);
    else {
      if(active.phase==="report")removeReport(active.id);
      active.probe.leave(now,observerFrame());
    }
    returning.add(active);active=undefined;reportInView=true;survey(null);
  }
  function updateReturning(now:number){
    for(const mission of returning){
      mission.probe.update(now,observerFrame());
      if(mission.projection){
        mission.projection.draw(now);
        if(!mission.projection.retracted)continue;
        removeReport(mission.id);
        mission.projection=undefined;
        mission.probe.leave(now,observerFrame());
      }
      if(mission.probe.finished){returning.delete(mission);mission.probe.dispose();}
    }
  }
  let pointing=false, flying=false, aimedBody=-1;
  let freeFlightView=false, orbiting=false, hovered=-1, idleSeconds=0;
  const idleYawRate=.16*rad; // Radians per real second, independent of orbital time scaling.
  function startOrbit(){reportView?.interrupt();orbiting=true;idleSeconds=0;}
  function endOrbit(){orbiting=false;idleSeconds=0;}
  controls.addEventListener("start",startOrbit);
  controls.addEventListener("end",endOrbit);
  const heading=new T.Vector3(), viewDirection=new T.Vector3(), lastAimPosition=new T.Vector3();
  const holdDelay=350;
  const field=host.parentElement!;
  const overview=new T.Vector3(12,43,61);
  let layoutFit=1;
  const overviewDistance=()=>overview.length()*layoutFit;
  function inspectShuttle(aboard:boolean){
    if(aboard && active?.phase==="report")closeSurvey();
    onShuttleInspect(aboard);
  }
  const shuttle=createMusicShuttle(scene,camera,controls,host,observerFrame,inspectShuttle,reducedMotion,stars,onScreenPress,onShuttleDepartureStart);
  let tap:{id:number;x:number;y:number;holdAt:number;onReport:boolean;shuttlePart?:string}|null=null;
  let menuDrag:{lastY:number;moved:boolean}|null=null;
  function wheelScene(e:WheelEvent){
    if(!e.deltaY || !(e.target instanceof Element) || e.target.closest("dialog"))return;
    const scale=e.deltaMode===1?16:e.deltaMode===2?host.clientHeight:1;
    const pixels=e.deltaY*scale;
    if(host.contains(e.target) && shuttle.canScroll(e.clientX,e.clientY)){
      shuttle.scroll(pixels);
    }else if(active?.projection && reportView && !shuttle.locked()){
      // An optical zoom magnifies the planet, hull, beam and nearer panel equally.
      // A dolly towards the orbit pivot would magnify each depth by a different amount.
      reportView.interrupt();
      targetZoom=T.MathUtils.clamp(targetZoom*Math.exp(-T.MathUtils.clamp(pixels,-500,500)*.0015),.45,4);
      idleSeconds=0;
    }else return;
    e.preventDefault();e.stopPropagation();
  }
  function restoreReport(){
    if(!reportView || !active)return;
    if(shuttle.locked())shuttle.reset();
    cancelPointer();
    trackReportFrame(active);
    freeFlightView=false;idleSeconds=0;
    targetZoom=1;
    reportView.restore(performance.now());
  }
  function trackReportFrame(mission:Mission){
    const index=stars.findIndex(body=>body.anchor.position===mission.probe.reportFrame);
    aimedBody=index<0 ? 8 : index; // The origin of the inertial frame is the Sun.
    lastAimPosition.copy(stars[aimedBody].anchor.position);
  }
  function beginPointer(e:PointerEvent){
    cancelPointer();
    if(!e.isPrimary || e.button!==0) return;
    if(!(e.target instanceof Element) || e.target.closest("button,a,select"))return;
    const onReport=active?.projection?.contains(e.clientX,e.clientY) ?? false;
    const inView=host.contains(e.target);
    if(!inView && !onReport)return;
    reportView?.interrupt();
    const shuttlePart=inView && !shuttle.locked() ? shuttle.hit(e.clientX,e.clientY,e.pointerType)?.object.name : undefined;
    const primaryPress=e.pointerType==="touch" || (e.pointerType==="mouse" && e.buttons===1);
    const canFly=inView && !onReport && !shuttle.locked() && shuttlePart===undefined && primaryPress && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
    tap={id:e.pointerId,x:e.clientX,y:e.clientY,holdAt:canFly ? performance.now()+holdDelay : Infinity,onReport,shuttlePart};
    if(inView && shuttle.canScroll(e.clientX,e.clientY))menuDrag={lastY:e.clientY,moved:false};
    if(menuDrag) controls.enableRotate=false;
  }
  function trackPointer(e:PointerEvent){
    if(menuDrag && tap?.id===e.pointerId){
      if(Math.abs(e.clientY-tap.y)>5)menuDrag.moved=true;
      if(menuDrag.moved){shuttle.scroll((menuDrag.lastY-e.clientY)*3);menuDrag.lastY=e.clientY;}
      return;
    }
    if(tap?.id===e.pointerId){
      // Decide before OrbitControls handles this move. Dragging takes over
      // even when a slow first movement has already triggered forward flight.
      if(Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>6) cancelPointer();
      else if(Number.isFinite(tap.holdAt)) controls.enableRotate=false;
    }
    if(flying && e.pointerType==="mouse" && e.buttons!==1) cancelPointer();
    pointing=e.pointerType==="mouse" && e.buttons===0;
    pointer.set(e.clientX,e.clientY);
  }
  function clearPointer(){ pointing=false; }
  function cancelPointer(){
    dust.mesh.visible=false;
    tap=null;menuDrag=null;flying=false;controls.enableRotate=true;clearPointer();
  }
  function lostCapture(e:PointerEvent){ if(tap?.id===e.pointerId) cancelPointer(); }
  function leaveView(){cancelPointer();endOrbit();}
  function visibilityChanged(){ if(document.hidden) leaveView(); }
  function observerFrame(){
    const tracked=aimedBody>=0 ? aimedBody : read().focus;
    return stars[tracked]?.anchor.position;
  }
  function launchProbe(i:number){
    if(active?.target===i)return;
    const probe=createProbe(scene,camera,stars,showPhase);
    if(!probe.launch(i,observerFrame())){probe.dispose();return;}
    closeSurvey();
    active={id:++nextId,target:i,probe,phase:"flight"};
    showPhase("flight",i);
  }
  function endPointer(e:PointerEvent){
    const clicked=tap?.id===e.pointerId && !menuDrag?.moved && !flying && performance.now()<tap.holdAt
      && Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<=6;
    const onReport=tap?.onReport;
    const shuttlePart=tap?.shuttlePart;
    cancelPointer();trackPointer(e);
    if(clicked) {
      if((!onReport || shuttle.locked()) && shuttle.click(e.clientX,e.clientY,shuttlePart))return;
      if(onReport){
        if(active?.projection?.contains(e.clientX,e.clientY))restoreReport();
        return;
      }
      const i=pickBody(e.pointerType==="touch" ? 20 : 8);
      if(i>=0)launchProbe(i);
    }
  }
  function keySurvey(e:KeyboardEvent){
    if((e.target===host || e.key==="Escape") && shuttle.key(e)){e.preventDefault();return;}
    if(e.key==="Enter" && !e.repeat && e.target instanceof Node && host.contains(e.target)) {
      const focus=read().focus;
      const target=focus<0 ? 8 : focus;
      if(stars[target].identification>.05)launchProbe(target);
    }
    if(e.key==="Escape")closeSurvey();
  }
  field.addEventListener("keydown",keySurvey);
  field.addEventListener("pointermove",trackPointer,true);
  field.addEventListener("pointerup",endPointer);
  field.addEventListener("pointerdown",beginPointer);
  field.addEventListener("wheel",wheelScene,{capture:true,passive:false});
  field.addEventListener("pointerleave",clearPointer);
  field.addEventListener("pointercancel",cancelPointer);
  field.addEventListener("lostpointercapture",lostCapture);
  window.addEventListener("blur",leaveView);
  document.addEventListener("visibilitychange",visibilityChanged);

  function pickBody(tolerance=8){
    const box=renderer.domElement.getBoundingClientRect();
    const x=pointer.x-box.left, y=pointer.y-box.top;
    if(x<0 || y<0 || x>=box.width || y>=box.height)return -1;
    ndc.set(2*x/box.width-1,1-2*y/box.height);
    picker.setFromCamera(ndc,camera);
    let hit=-1, near=-1, closest=Infinity, nearestPixels=tolerance;
    for(const [i,body] of stars.entries()){
      if(body.identification<=.05)continue;
      projected.copy(body.anchor.position).project(camera);
      if(projected.z < -1 || projected.z > 1)continue;
      hitSphere.set(body.anchor.position,body.radius*body.anchor.scale.x);
      const point=picker.ray.intersectSphere(hitSphere,hitPoint);
      let depth=point ? point.distanceTo(picker.ray.origin) : Infinity;
      if(body.ring){
        const ringHit=picker.intersectObject(body.ring,false)[0];
        if(ringHit) depth=Math.min(depth,ringHit.distance);
      }
      if(depth<closest){closest=depth;hit=i;}
      // A small screen-space tolerance makes the inner planets usable in overview.
      const pixels=Math.hypot((projected.x-ndc.x)*box.width/2,(projected.y-ndc.y)*box.height/2);
      if(pixels<nearestPixels && pixels<tolerance*body.identification){nearestPixels=pixels;near=i;}
    }
    return hit>=0 ? hit : near;
  }
  function resize(){
    const w=host.clientWidth,h=Math.max(1,host.clientHeight);
    dust.viewport.set(Math.max(1,w),h);
    deepSky.resize(h*renderer.getPixelRatio());
    camera.aspect=w/h;
    const fit=Math.max(1,1.25/camera.aspect);
    if(read().focus<0 && !shuttle.locked())camera.position.sub(controls.target).multiplyScalar(fit/layoutFit).add(controls.target);
    layoutFit=fit;camera.updateProjectionMatrix();renderer.setSize(w,h);
  }
  const observer=new ResizeObserver(resize); observer.observe(host);resize();
  const prevTarget=new T.Vector3(),overviewTarget=new T.Vector3(),projected=new T.Vector3(),offset=new T.Vector3();
  function advanceCamera(now:number,deltaMs:number,target:T.Vector3){
    if(!tap || now<tap.holdAt) return;
    if(!flying) {
      pointer.set(tap.x,tap.y);
      camera.updateMatrixWorld();
      // pickBody also casts the ray through the pressed screen position.
      aimedBody=pickBody();
      freeFlightView=aimedBody<0;
      heading.copy(picker.ray.direction);
      if(aimedBody>=0) {
        lastAimPosition.copy(stars[aimedBody].anchor.position);
        heading.subVectors(lastAimPosition,camera.position).normalize();
      }else if(reportView && active)trackReportFrame(active);
      flying=true;
      if(camera.near>.001){camera.near=.001;camera.updateProjectionMatrix();}
      if(lastFocus<0 && !reportView) controls.minDistance=.025;
    }
    const elapsed=(now-tap.holdAt)/1000;
    const throttle=T.MathUtils.smoothstep(elapsed,0,.55);
    const seconds=Math.min(.08,deltaMs/1000)*throttle;
    const solarStep=forwardDistance(camera.position,heading,stars,seconds);
    const cruising=freeFlightView && read().focus<0 && !active;
    const step=active?.projection ? Math.min(solarStep,active.probe.ship.position.distanceTo(camera.position)*.5*seconds)
      : cruising ? deepSky.limitStep(solarStep,seconds) : solarStep;
    camera.getWorldDirection(viewDirection);
    const orbitDistance=controls.getDistance();
    camera.position.addScaledVector(heading,step);
    if(cruising && step>0)deepSky.advance(heading);
    // Keep the viewing direction fixed, but let subsequent orbit/zoom work at the new depth.
    const pivot=aimedBody>=0 ? lastAimPosition : target;
    const distance=reportView ? orbitDistance : cruising && deepSky.departed ? controls.minDistance :
      T.MathUtils.clamp(camera.position.distanceTo(pivot),controls.minDistance,controls.maxDistance);
    controls.target.copy(camera.position).addScaledVector(viewDirection,distance);
    camera.updateMatrixWorld();
    if(reducedMotion.matches) dust.mesh.visible=false;
    else dust.advance(heading,step,deltaMs/1000);
  }
  function driftView(deltaMs:number, paused:boolean, target:T.Vector3){
    if(paused || reducedMotion.matches || document.hidden || viewingSurvey() || orbiting || tap || (pointing && hovered>=0)){
      idleSeconds=0;
      return;
    }
    const seconds=Math.min(deltaMs/1000,.15);
    idleSeconds+=seconds;
    const angle=idleYawRate*seconds*T.MathUtils.smoothstep(idleSeconds,1,2.5);
    if(angle===0)return;
    // Orbit the tracked body. After flying into open space, pan from the arrival position.
    const pivot=freeFlightView ? camera.position : aimedBody>=0 ? lastAimPosition : target;
    if(!freeFlightView)camera.position.sub(pivot).applyAxisAngle(camera.up,angle).add(pivot);
    controls.target.sub(pivot).applyAxisAngle(camera.up,angle).add(pivot);
  }
  let last=performance.now(),simMs=Date.now(),lastReport=-1000,lastFocus=-2,lastReset=read().reset;
  let shadersReady=!renderer.extensions.has("KHR_parallel_shader_compile");
  if(!shadersReady){
    const resume=()=>{shadersReady=true;};
    renderer.compileAsync(overviewObjects,camera,scene).then(resume,resume);
  }
  renderer.setAnimationLoop(now=>{
    const {speed,paused,tracks:show,focus,reset}=read();
    const deltaMs=Math.max(0,now-last);
    if(reset!==lastReset){simMs=Date.now();lastReset=reset;}
    else if(!paused)simMs+=deltaMs*speed;
    last=now;
    if((!overviewLoaded || !shadersReady) && field.inert)return;
    if(camera.zoom!==targetZoom){
      const zoom=T.MathUtils.damp(camera.zoom,targetZoom,16,deltaMs/1000);
      camera.zoom=reducedMotion.matches || Math.abs(zoom-targetZoom)<.0001 ? targetZoom : zoom;
      camera.updateProjectionMatrix();
    }
    const days=(simMs-epoch)/dayMs;
    stars.forEach(({mesh,anchor,ring},i)=>{
      if(i<8)anchor.position.set(...orbit(bodies[i],days));
      const period=surfaces[i][3];
      mesh.rotation.y=(days%period)/period*turn + surfaces[i][4]*rad;
      // Approximate orbital period of the Adams arcs at 62,933 km.
      if(i===7 && ring)ring.rotation.z=(days%.439)/.439*turn;
    });
    const target=focus<0?overviewTarget:stars[focus].anchor.position;
    const changedFocus=focus!==lastFocus;
    if(changedFocus){
      deepSky.reset();
      targetZoom=1;
      if(lastFocus!==-2){shuttle.reset();cancelPointer();reportView?.release();}
      aimedBody=-1;freeFlightView=false;idleSeconds=0;
      const radius=focus<0?1:surfaces[focus][5];
      if(focus>=0 && focus<8){
        // Enter a close-up from the sunlit hemisphere, preserving the real
        // inertial sky and the direction of illumination as the user orbits.
        offset.copy(target).negate().normalize().applyAxisAngle(new T.Vector3(0,1,0),.52);
        offset.y+=.3;
      } else offset.copy(overview);
      const ring=stars[focus]?.ring;
      offset.normalize();
      if(ring){
        const pole=new T.Vector3(0,1,0).applyQuaternion(stars[focus].anchor.quaternion);
        const latitude=offset.dot(pole);
        if(Math.abs(latitude)<.36)offset.addScaledVector(pole,(latitude<0 ? -.38 : .38)-latitude).normalize();
      }
      const outerRing=ring?.geometry.boundingSphere?.radius ?? 0;
      const distance=focus<0 ? overviewDistance() : Math.max(radius*4.9,outerRing*3.35)*layoutFit;
      offset.multiplyScalar(distance);
      camera.near=focus<0?.05:.001;camera.updateProjectionMatrix();
      controls.minDistance=focus<0?.5:radius*1.35;
      controls.maxDistance=focus<0?400:Math.max(8,radius*100);
      if(focus<0)frameOverview(camera,overviewTarget,overview,distance,stars);
      else camera.position.copy(target).add(offset);
      controls.target.copy(target);lastFocus=focus;
    } else {
      // Continue in the approached body's orbital frame when the pilot releases the button.
      if(aimedBody>=0){
        const center=stars[aimedBody].anchor.position;
        offset.subVectors(center,lastAimPosition);lastAimPosition.copy(center);
      } else offset.subVectors(target,prevTarget);
      if(!shuttle.locked()){camera.position.add(offset);controls.target.add(offset);}
    }
    prevTarget.copy(target);
    if(!shuttle.locked() && openingReady)driftView(deltaMs,paused,target);
    const trackingBlend=shuttle.update(deltaMs,now);
    dust.mesh.visible=false;
    if(trackingBlend>0 && !reducedMotion.matches){
      // Orbital translation moves the entire encounter. Only the shuttle's local flight
      // velocity drives the passing dust, even when the observer rotates around it.
      const speed=shuttle.velocity.length();
      const seconds=Math.min(.2,deltaMs/1000);
      dust.advance(offset.copy(shuttle.velocity).normalize(),speed*seconds,seconds,.62*trackingBlend);
    }
    controls.update();
    if(changedFocus && active && focus>=0){
      if(active.target===focus)restoreReport();
      else launchProbe(focus);
    }
    if(!shuttle.locked()){advanceCamera(now,deltaMs,target);reportView?.update(now);}
    deepSky.root.visible=focus<0 && !active && !shuttle.locked();
    if(deepSky.root.visible)deepSky.update();
    starSky.material.uniforms.skyBrightness.value=deepSky.root.visible ? deepSky.skyBrightness : 1;
    const localAssist=solarVisibility.update(camera,host.clientHeight,overviewDistance());
    sky.position.copy(camera.position);tracks.visible=show && localAssist>0;
    if(tracks.visible)for(const track of tracks.children as T.LineLoop<T.BufferGeometry,T.LineBasicMaterial>[]){
      track.material.opacity=.4*localAssist;
    }
    updateReturning(now);
    active?.probe.update(now,observerFrame());
    if(active?.phase==="report"){
      const probe=active.probe;
      if(!active.projection && !shuttle.locked()){
        active.projection=prepareReport(active.id,camera,probe);
        if(active.projection){
          trackReportFrame(active);
          reportView=captureReportView(camera,controls,probe.reportFrame,probe.ship.position,reducedMotion);
        }
      }
      const visible=active.projection?.draw(now) ?? true;
      if(active.projection?.unfolded)reportInView=visible;
    }
    starSky.update(deltaMs,paused,reducedMotion.matches || !overviewShown,clearStarSightline);
    updateSkyEvents(deltaMs,paused,viewingSurvey());
    if(overviewShown && now-overviewAt>520){
      // Preload detail before a 128-pixel preview becomes undersampled on screen.
      const focal=renderer.domElement.height*camera.projectionMatrix.elements[5];
      for(let i=0;i<requests.length && outstanding<2;){
        const {body,start}=requests[i],target=stars[body];
        const extent=target.radius*(target.ring ? 2.28 : 1);
        if(body===focus || focal*extent>20*camera.position.distanceTo(target.anchor.position)){
          requests.splice(i,1);start();
        }else i++;
      }
    }
    lastUploadWasSky=overviewShown && skyDetail.update(now,!uploads.length || !lastUploadWasSky);
    if(!lastUploadWasSky)uploads.shift()?.();
    lens.render();
    drawOpeningRoll?.(now);
    if(!firstFrameSubmitted){
      firstFrameSubmitted=true;
      performance.mark("atlas:first-frame-submitted");
    }
    if(overviewLoaded && !overviewShown){
      overviewShown=true;
      performance.mark("atlas:overview-textures-ready");
      overviewAt=performance.now();
      status(failed ? warning : "");
      skyDetail.load();
    }
    if(overviewShown && !openingReady){
      const coverage=skyDetail.viewportProgress();
      const percent=Math.floor(75+coverage*24);
      if(percent>openingPercent){openingPercent=percent;onOverviewProgress?.(percent);}
      if(coverage===1){
        openingReady=true;
        onOverviewReady();
      }
    }
    const overReport=pointing && active?.projection?.contains(pointer.x,pointer.y);
    const overShuttle=pointing && (!overReport || shuttle.locked()) && !!shuttle.hit(pointer.x,pointer.y);
    shuttle.hover(!!overShuttle);
    hovered=pointing && !overReport && !overShuttle && !shuttle.locked() ? pickBody() : -1;
    host.classList.toggle("atlas-targetable",hovered>=0 || !!overReport || !!overShuttle);
    halo.classList.toggle("visible",hovered>=0);
    const used:{x:number;y:number}[]=[];
    // In a true-scale overview the inner orbits converge. Keep the Sun label
    // legible; every planet remains available via the target selector.
    // Reserve the first label slot for the highlighted body in crowded views.
    for(let slot=stars.length;slot>=0;slot--){
      const i=slot===stars.length ? hovered : slot;
      if(i<0 || (slot!==stars.length && i===hovered))continue;
      const {anchor,label,identification}=stars[i]; projected.copy(anchor.position).project(camera);
      const x=(projected.x*.5+.5)*host.clientWidth,y=(.5-projected.y*.5)*host.clientHeight;
      const active=i===hovered;
      label.classList.toggle("highlighted",active);
      let labelX=x;
      if(active){
        const depth=offset.copy(anchor.position).applyMatrix4(camera.matrixWorldInverse).negate().z;
        const r=stars[i].radius*anchor.scale.x;
        const pixels=host.clientHeight*camera.projectionMatrix.elements[5]*.5*r/Math.sqrt(Math.max(r*r*.01,depth*depth-r*r));
        const radius=Math.max(8,pixels+3);
        halo.style.left=x+"px";halo.style.top=y+"px";
        halo.style.width=halo.style.height=2*radius+"px";
        labelX=T.MathUtils.clamp(x+radius,0,Math.max(0,host.clientWidth-56));
      }
      const visible=identification>.05 && (active || ((focus<0 || focus!==i)&&projected.z>=-1&&projected.z<=1&&!used.some(p=>Math.abs(labelX-p.x)<34&&Math.abs(y-p.y)<16)));
      label.hidden=!visible || shuttle.locked();
      if(visible){label.style.opacity=String(identification);label.style.left=labelX+"px";label.style.top=y+"px";used.push({x:labelX,y});}
    }
    if(now-lastReport>150){report(new Date(simMs).toISOString().slice(0,19).replace("T"," "));lastReport=now;}
  });
  function dispose(){
    cancelOpeningRoll?.();
    shuttle.dispose();
    disposed=true;detailAbort.abort();uploads.length=0;requests.length=0;skyDetail.dispose();
    renderer.setAnimationLoop(null);observer.disconnect();
    controls.removeEventListener("start",startOrbit);
    controls.removeEventListener("end",endOrbit);
    controls.dispose();
    field.removeEventListener("keydown",keySurvey);
    field.removeEventListener("pointermove",trackPointer,true);
    field.removeEventListener("pointerup",endPointer);
    field.removeEventListener("pointerdown",beginPointer);
    field.removeEventListener("wheel",wheelScene,true);
    field.removeEventListener("pointerleave",clearPointer);
    field.removeEventListener("pointercancel",cancelPointer);
    field.removeEventListener("lostpointercapture",lostCapture);
    window.removeEventListener("blur",leaveView);
    document.removeEventListener("visibilitychange",visibilityChanged);
    halo.remove();
    active?.probe.dispose();
    returning.forEach(mission=>mission.probe.dispose());
    returning.clear();
    stars.forEach(s=>s.label.remove());
    textures.forEach(t=>{t.dispose();if(t.image)releaseImage(t.image);});
    scene.traverse(o=>{
      if(o instanceof T.InstancedMesh)o.dispose();
      if(o instanceof T.Mesh||o instanceof T.Line||o instanceof T.Points){o.geometry.dispose();o.material.dispose();}
    });
    lens.dispose();renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();
  }
  return {dispose,closeSurvey,restoreReport,rollOpening};
}
