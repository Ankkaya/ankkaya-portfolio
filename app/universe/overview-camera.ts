import { MathUtils, PerspectiveCamera, Vector3 } from "three";

// Frame the bodies visible now. The Sun alone is often far from the center
// of their projected extent because the outer planets can all lie on one side.
export function frameOverview(camera:PerspectiveCamera,target:Vector3,direction:Vector3,distance:number,
  bodies:ReadonlyArray<{anchor:{position:Vector3};radius:number;ring?:{geometry:{boundingSphere:{radius:number}|null}}}>){
  const back=direction.clone().normalize();
  const right=new Vector3().crossVectors(camera.up,back).normalize();
  const up=new Vector3().crossVectors(back,right);
  const points=bodies.map(({anchor,radius,ring})=>({
    x:anchor.position.dot(right),y:anchor.position.dot(up),z:anchor.position.dot(back),
    r:Math.max(radius,ring?.geometry.boundingSphere?.radius ?? 0)
  }));
  const mid=(axis:"x"|"y"|"z")=>(Math.min(...points.map(p=>p[axis]-p.r))+Math.max(...points.map(p=>p[axis]+p.r)))/2;
  const x=mid("x"),y=mid("y"),z=mid("z");
  const slopeY=.86*Math.tan(MathUtils.degToRad(camera.getEffectiveFOV()/2)),slopeX=slopeY*camera.aspect;
  let eyeZ=z+distance;
  for(const p of points){
    eyeZ=Math.max(eyeZ,p.z+p.r+Math.max((Math.abs(p.x-x)+p.r)/slopeX,(Math.abs(p.y-y)+p.r)/slopeY));
  }
  function center(axis:"x"|"y"){
    let low=Math.min(...points.map(p=>p[axis]-p.r)),high=Math.max(...points.map(p=>p[axis]+p.r));
    // Balance the two screen margins after perspective division.
    for(let i=0;i<20;i++){
      const pivot=(low+high)/2;
      let min=Infinity,max=-Infinity;
      for(const p of points){
        const depth=eyeZ-p.z-p.r;
        min=Math.min(min,(p[axis]-p.r-pivot)/depth);
        max=Math.max(max,(p[axis]+p.r-pivot)/depth);
      }
      if(min+max>0)low=pivot;else high=pivot;
    }
    return (low+high)/2;
  }
  target.copy(back).multiplyScalar(z).addScaledVector(right,center("x")).addScaledVector(up,center("y"));
  camera.position.copy(target).addScaledVector(back,eyeZ-z);
}
