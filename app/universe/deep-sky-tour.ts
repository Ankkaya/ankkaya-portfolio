import * as T from "three";
import { createDeepSkyVolume } from "./deep-sky-volume";

// Scene distances are compressed for a continuous flight through the six destinations.
const heliopauseAU=120;
const stops=[
  {name:"比邻星",at:250,range:250,radius:3.5,depth:1,tint:0xffb18a,photo:""},
  {name:"昴星团 M45",at:550,range:280,radius:12,depth:.85,tint:0xc2daff,photo:"pleiades.jpg"},
  {name:"猎户座星云 M42",at:895,range:315,radius:21,depth:.92,tint:0xf1c1bd,photo:"orion-nebula.webp"},
  {name:"仙女座星系 M31",at:1370,range:340,radius:26,depth:.38,tint:0xffe8bb,photo:"andromeda.jpg"},
  {name:"涡状星系 M51",at:1750,range:345,radius:23,depth:.32,tint:0xc8dfff,photo:"whirlpool-galaxy.webp"},
  {name:"天炉座星系团中心区",at:2180,range:400,radius:32,depth:1.15,tint:0xffe5c3,photo:"fornax.jpg"}
];

// Preserve the pattern from the Sun; different schematic depths give the guide parallax.
function cassiopeia(){
  const rad=Math.PI/180,tilt=new T.Vector3(1,0,0);
  const stars=[[2.295,59.150,370],[10.127,56.537,650],[14.177,60.717,850],[21.454,60.235,500],[28.599,63.670,790]];
  const points=stars.map(([ra,dec,depth])=>new T.Vector3(Math.cos(ra*rad)*Math.cos(dec*rad),Math.sin(dec*rad),
    -Math.sin(ra*rad)*Math.cos(dec*rad)).applyAxisAngle(tilt,-23.4392911*rad).multiplyScalar(depth));
  const line=new T.Line(new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({color:0x7695ac,transparent:true,opacity:0,depthWrite:false}));
  line.visible=false;
  return line;
}

export function createDeepSkyTour(camera:T.PerspectiveCamera,load:(name:string)=>T.Texture<HTMLImageElement>){
  const root=new T.Group(),constellation=cassiopeia();
  root.add(constellation);
  const subjects=stops.map((stop,i)=>({
    ...stop,seed:i+1,position:new T.Vector3(),
    texture:null as T.Texture<HTMLImageElement>|null,
    volume:null as ReturnType<typeof createDeepSkyVolume>|null
  }));
  const orientation=new T.Matrix4();
  const origin=new T.Vector3(),course=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3(),offset=new T.Vector3();
  const frustum=new T.Frustum(),viewProjection=new T.Matrix4();
  let departed=false,progress=0,height=600;
  function reset(){
    departed=false;progress=0;constellation.visible=false;
    for(const item of subjects)if(item.volume)item.volume.mesh.visible=false;
  }
  function advance(heading:T.Vector3){
    if(departed || camera.position.length()<=heliopauseAU)return;
    // Establish the route once. Turning or reversing never repositions a destination.
    departed=true;origin.copy(camera.position);course.copy(heading).normalize();
    orientation.lookAt(origin,offset.copy(origin).add(course),camera.up);
    right.setFromMatrixColumn(orientation,0);
    up.setFromMatrixColumn(orientation,1);
    for(const [i,item] of subjects.entries()){
      item.position.copy(origin).addScaledVector(course,item.at)
        .addScaledVector(right,(i%2 ? -.16 : .16)*item.radius);
      if(item.volume){
        item.volume.mesh.position.copy(item.position);
        item.volume.mesh.quaternion.setFromRotationMatrix(orientation);
      }
    }
  }

  function limitStep(step:number,seconds:number){
    if(!departed)return step;
    for(const item of subjects){
      const distance=camera.position.distanceTo(item.position);
      const thickness=item.radius*Math.min(1,item.depth);
      // Slow enough to see a crossing, with positive speed all the way through the core.
      step=Math.min(step,seconds*.72*Math.max(thickness*.65,distance-item.radius*.30));
    }
    return step;
  }

  function update(){
    if(!departed)return;
    progress=offset.subVectors(camera.position,origin).dot(course);
    constellation.material.opacity=.26*T.MathUtils.smoothstep(progress,0,45)*(1-T.MathUtils.smoothstep(progress,160,300));
    constellation.visible=constellation.material.opacity>0;

    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const focal=height*camera.projectionMatrix.elements[5]/2;
    for(const item of subjects){
      const distance=camera.position.distanceTo(item.position);
      if(!item.volume){
        if(distance>item.range*2)continue;
        item.texture=item.photo ? load(item.photo) : null;
        item.volume=createDeepSkyVolume(item.texture,item.tint,item.radius,item.seed);
        const {mesh}=item.volume;
        mesh.name=item.name;
        mesh.position.copy(item.position);
        mesh.quaternion.setFromRotationMatrix(orientation);
        root.add(mesh);
      }
      const {mesh,update:updateVolume}=item.volume;
      const image=item.texture?.image,aspect=image?.width ? image.height/image.width : 1;
      mesh.scale.set(item.radius,item.radius*aspect,item.radius*item.depth);
      // Test the ellipsoid itself: a thin disk can already be behind the eye
      // while a bounding sphere of the same width still includes the camera.
      const axes=mesh.scale;
      mesh.visible=distance<item.range && frustum.planes.every(plane=>{
        const n=plane.normal;
        const extent=Math.hypot(n.dot(right)*axes.x,n.dot(up)*axes.y,n.dot(course)*axes.z);
        return plane.distanceToPoint(item.position)>=-extent;
      });
      if(mesh.visible)updateVolume(camera,distance,item.range,focal);
    }
  }
  return {root,advance,limitStep,update,reset,resize(viewHeight:number){height=Math.max(1,viewHeight);},
    get departed(){return departed;},
    get skyBrightness(){return T.MathUtils.lerp(1,.055,T.MathUtils.smoothstep(progress,875,1130));}};
}
