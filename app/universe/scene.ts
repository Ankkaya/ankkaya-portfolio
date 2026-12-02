import * as T from "three";
import { planets } from "./planets";

function cloudTexture(index: number) {
  const w = 1024, h = 512;
  const pixels = new Uint8Array(w*h*4);
  const palette = planets[index].palette;
  for (let y=0; y<h; y++) {
    const lat = (y/h-.5)*Math.PI;
    for (let x=0; x<w; x++) {
      const lon = x/w*Math.PI*2;
      const wave = lat + .009*Math.sin(7*lon+lat*28) + .005*Math.sin(14*lon-lat*19);
      const bands = Math.sin(wave*22+.7*Math.sin(wave*9))*.54 + Math.sin(wave*51)*.27 + Math.sin(wave*117)*.12;
      const light = 1 + bands*[.18,.37,.09][index] + .015*Math.sin(wave*850+2*Math.sin(lon*18));
      const storm = index===1 ? Math.exp(-((lat+.34)**2/.004 + (Math.cos(lon-1.4)-1)*-32)) : 0;
      const pos = 4*(y*w+x);
      for(let c=0;c<3;c++) pixels[pos+c] = Math.min(255,palette[c]*light + storm*[40,-17,-28][c]);
      pixels[pos+3]=255;
    }
  }
  const map = new T.DataTexture(pixels,w,h);
  map.colorSpace=T.SRGBColorSpace;
  map.minFilter=map.magFilter=T.LinearFilter;
  map.wrapS=T.RepeatWrapping;
  map.needsUpdate=true;
  return map;
}

function saturnRing() {
  const geo = new T.RingGeometry(1.24,2.25,240,1);
  const pos = geo.attributes.position;
  for(let i=0;i<pos.count;i++) geo.attributes.uv.setXY(i,(Math.hypot(pos.getX(i),pos.getY(i))-1.24)/1.01,.5);
  const data = new Uint8Array(1024*4);
  for(let i=0;i<1024;i++) {
    const r=i/1023;
    const grain=.85+.09*Math.sin(i*.24)+.045*Math.sin(i*2.3)+.04*Math.cos(i*.074);
    const density=r<.25 ? .28 : r>.7 ? .72 : 1;
    data.set([218*grain,201*grain,173*grain, (r>.65 && r<.683 ? .055 : density)*230*grain],i*4);
  }
  const map=new T.DataTexture(data,1024,1);
  map.colorSpace=T.SRGBColorSpace;
  map.minFilter=map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  const ring=new T.Mesh(geo,new T.MeshStandardMaterial({map,side:T.DoubleSide,transparent:true,roughness:1}));
  ring.rotation.x=-Math.PI/2;
  ring.receiveShadow=true;
  return ring;
}

type Settings = { current: { paused: boolean; scale: number } };
export function renderPlanet(host:HTMLElement,index:number,settings:Settings,zoom:(update:(s:number)=>number)=>void) {
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.75));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  host.appendChild(renderer.domElement);
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(36,1,.1,30);
  const group=new T.Group();
  group.rotation.set(.32,0,.28);
  scene.add(group);
  const sphere=new T.Mesh(new T.SphereGeometry(1,80,64),new T.MeshStandardMaterial({map:cloudTexture(index),roughness:1}));
  sphere.scale.y=index===0 ? .91 : .96;
  sphere.castShadow=true;
  group.add(sphere);
  const ring=index===0 ? saturnRing() : undefined;
  if(ring) group.add(ring);
  scene.add(new T.AmbientLight(0xd4e5ff,.30));
  const sun=new T.DirectionalLight(0xfff1df,2.8);
  sun.position.set(-4,5,3);
  sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.camera.left=sun.shadow.camera.bottom=-2.5;
  sun.shadow.camera.right=sun.shadow.camera.top=2.5;
  sun.shadow.bias=-.001;
  scene.add(sun);
  const resize=()=>{
    camera.aspect=host.clientWidth/Math.max(1,host.clientHeight);
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth,host.clientHeight);
  };
  const observer=new ResizeObserver(resize);
  observer.observe(host);
  resize();
  let pointer:number|null=null, lastX=0, lastY=0;
  const down=(e:PointerEvent)=>{pointer=e.pointerId; lastX=e.clientX; lastY=e.clientY; host.setPointerCapture(pointer);};
  const move=(e:PointerEvent)=>{
    if(pointer!==e.pointerId)return;
    group.rotation.y+=(e.clientX-lastX)*.007;
    group.rotation.x=T.MathUtils.clamp(group.rotation.x+(e.clientY-lastY)*.006,-1.5,1.5);
    lastX=e.clientX; lastY=e.clientY;
  };
  const up=(e:PointerEvent)=>{if(pointer===e.pointerId) pointer=null;};
  const wheel=(e:WheelEvent)=>{e.preventDefault();zoom(s=>T.MathUtils.clamp(s-e.deltaY*.001,.7,1.6));};
  const keys=(e:KeyboardEvent)=>{
    if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
    e.preventDefault();
    if(e.key==="ArrowLeft" || e.key==="ArrowRight")group.rotation.y+=e.key==="ArrowLeft"?-.12:.12;
    else group.rotation.x+=e.key==="ArrowUp"?-.12:.12;
  };
  host.addEventListener("pointerdown",down);
  host.addEventListener("pointermove",move);
  host.addEventListener("lostpointercapture",up);
  host.addEventListener("wheel",wheel,{passive:false});
  host.addEventListener("keydown",keys);
  let previous=performance.now();
  renderer.setAnimationLoop((now:number)=>{
    if(!settings.current.paused)sphere.rotation.y+=Math.min(now-previous,80)*.00012;
    previous=now;
    camera.position.z=(index===0?4.1:3.85)*Math.max(1,(index===0?1.85:1.14)/camera.aspect)/settings.current.scale;
    renderer.render(scene,camera);
  });
  return ()=>{
    renderer.setAnimationLoop(null);
    observer.disconnect();
    host.removeEventListener("pointerdown",down);
    host.removeEventListener("pointermove",move);
    host.removeEventListener("lostpointercapture",up);
    host.removeEventListener("wheel",wheel);
    host.removeEventListener("keydown",keys);
    for(const mesh of [sphere,ring]){
      if(mesh){mesh.geometry.dispose();mesh.material.map?.dispose();mesh.material.dispose();}
    }
    sun.shadow.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
}
