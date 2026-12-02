import { MathUtils, Spherical, Vector3, type PerspectiveCamera } from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";

// Store the orbit pivot in the surveyed body's frame. Both the ship and its
// screen travel in that frame while the simulation clock advances.
export function captureReportView(camera:PerspectiveCamera,controls:OrbitControls,body:Vector3,ship:Vector3,reduced:MediaQueryList){
  // Orbit the space between emitter and screen. In overview the planet pivot can be dozens of AU away.
  const heading=camera.getWorldDirection(new Vector3());
  const depth=new Vector3().subVectors(ship,camera.position).dot(heading);
  const radius=Math.max(camera.near*2,depth*.65);
  let originalMin=controls.minDistance,originalMax=controls.maxDistance,originalRadius=controls.getDistance();
  let engaged=false;
  function engage(){
    if(engaged)return;
    originalMin=controls.minDistance;originalMax=controls.maxDistance;originalRadius=controls.getDistance();
    // The overview's near plane would cut through a nearby hologram during a small zoom.
    if(camera.near>.001){camera.near=.001;camera.updateProjectionMatrix();}
    controls.minDistance=Math.min(originalMin,radius*.04);
    controls.maxDistance=Math.max(originalMax,radius,originalRadius);
    engaged=true;
  }
  engage();
  controls.target.copy(camera.position).addScaledVector(heading,radius);
  const pivot=controls.target.clone().sub(body);
  const arm=new Vector3();
  const home=new Spherical().setFromVector3(arm.subVectors(camera.position,controls.target));
  const from=new Spherical(),orbit=new Spherical(),fromPivot=new Vector3();
  let started:number|null=null,turn=0;

  function restore(now:number){
    engage();
    fromPivot.copy(controls.target).sub(body);
    from.setFromVector3(arm.subVectors(camera.position,controls.target));
    turn=MathUtils.euclideanModulo(home.theta-from.theta+Math.PI,2*Math.PI)-Math.PI;
    // Consume residual drag damping before setting the first transition pose.
    const damping=controls.enableDamping;
    controls.enableDamping=false;controls.update();controls.enableDamping=damping;
    started=now;
    update(now);
  }
  function update(now:number){
    if(started===null)return;
    const t=reduced.matches ? 1 : MathUtils.smoothstep(now-started,0,900);
    controls.target.lerpVectors(fromPivot,pivot,t).add(body);
    orbit.set(from.radius*(home.radius/from.radius)**t,
      MathUtils.lerp(from.phi,home.phi,t),from.theta+turn*t);
    camera.position.copy(controls.target).add(arm.setFromSpherical(orbit));
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
    if(t===1)started=null;
  }
  function release(){
    started=null;
    if(!engaged)return;
    camera.getWorldDirection(heading);
    controls.target.copy(camera.position).addScaledVector(heading,originalRadius);
    controls.minDistance=originalMin;controls.maxDistance=originalMax;
    engaged=false;
  }
  return {restore,update,release,interrupt(){started=null;}};
}
