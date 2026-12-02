import * as T from "three";

type Body = {anchor:T.Group; radius:number};

// All distances use the same scene units as the planetary orbits.
export function forwardDistance(position:T.Vector3, direction:T.Vector3, bodies:Body[], seconds:number) {
  let clearance=Infinity, limit=Infinity;
  for(const {anchor,radius} of bodies) {
    const dx=anchor.position.x-position.x, dy=anchor.position.y-position.y, dz=anchor.position.z-position.z;
    const distanceSq=dx*dx+dy*dy+dz*dz;
    clearance=Math.min(clearance,Math.max(radius*.3,Math.sqrt(distanceSq)-radius));
    const ahead=dx*direction.x+dy*direction.y+dz*direction.z;
    if(ahead<=0) continue;
    const safeRadius=radius*1.35;
    const chordSq=safeRadius*safeRadius-Math.max(0,distanceSq-ahead*ahead);
    if(chordSq>0) limit=Math.min(limit,Math.max(0,ahead-Math.sqrt(chordSq)));
  }
  return Math.min(limit,seconds*Math.min(28,clearance*.85));
}

// Each depth layer repeats in the current flight reference frame, including when following an orbit.
const dustCellSizes=[1/64,1/16,1/4,1,4,16,64,256];
export function createFlightDust() {
  const particlesPerLayer=1200;
  const seeds=new Float32Array(dustCellSizes.length*particlesPerLayer*4);
  for(let i=0;i<seeds.length/4;i++){
    seeds[i*4]=Math.random();
    seeds[i*4+1]=Math.random();
    seeds[i*4+2]=Math.random();
    seeds[i*4+3]=dustCellSizes[Math.floor(i/particlesPerLayer)];
  }
  const geometry=new T.InstancedBufferGeometry();
  geometry.setIndex([0,1,2,0,2,3]);
  geometry.setAttribute("position",new T.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3));
  geometry.setAttribute("seed",new T.InstancedBufferAttribute(seeds,4));
  geometry.instanceCount=seeds.length/4;
  const travel=new T.Vector3(), velocity=new T.Vector3(), viewport=new T.Vector2(1,1);
  const material=new T.ShaderMaterial({
    uniforms:{travel:{value:travel},velocity:{value:velocity},viewport:{value:viewport},opacity:{value:1}},
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 seed;
      uniform vec3 travel,velocity;
      uniform vec2 viewport;
      varying vec2 stroke;
      varying float span,radius,fade;
      void main(){
        float cell=seed.w;
        float rate=length(velocity)/cell;
        fade=smoothstep(.018,.12,rate)*(1.0-smoothstep(.85,2.4,rate));
        vec3 local=(fract(seed.xyz-travel/cell+.5)-.5)*cell;
        vec3 eye=mat3(viewMatrix)*local;
        float r=length(local)/cell;
        fade*=smoothstep(.025,.07,r)*(1.0-smoothstep(.32,.49,r));
        if(fade<.004 || eye.z>=-.018*cell){
          gl_Position=vec4(2.,2.,2.,1.);return;
        }
        vec4 head=projectionMatrix*vec4(eye,1.);
        vec3 previousEye=eye+mat3(viewMatrix)*velocity*.030;
        vec4 tail=projectionMatrix*vec4(previousEye,1.);
        vec2 delta=(head.xy/head.w-tail.xy/max(tail.w,.001))*viewport*.5;
        float pixels=length(delta);
        vec2 along=pixels>.001 ? delta/pixels : vec2(1.,0.);
        vec2 across=vec2(-along.y,along.x);
        span=min(pixels,22.);
        radius=mix(2.0,.85,smoothstep(.04,.38,r));
        stroke=vec2(mix(-radius,span+radius,position.x*.5+.5),position.y*radius);
        vec2 offset=along*(stroke.x-span)+across*stroke.y;
        gl_Position=head;
        gl_Position.xy+=2.*offset/viewport*head.w;
      }`,
    fragmentShader:`
      uniform float opacity;
      varying vec2 stroke;
      varying float span,radius,fade;
      void main(){
        float cap=max(max(-stroke.x,stroke.x-span),0.);
        float profile=1.-smoothstep(radius*.16,radius,length(vec2(cap,stroke.y)));
        float taper=mix(.32,1.,smoothstep(-radius,span+radius,stroke.x));
        gl_FragColor=vec4(.69,.84,.96,profile*taper*fade*.84*opacity);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;mesh.visible=false;
  function advance(heading:T.Vector3,distance:number,seconds:number,opacity=1){
    mesh.visible=distance>1e-9 && seconds>0;
    if(!mesh.visible) return;
    material.uniforms.opacity.value=opacity;
    travel.addScaledVector(heading,distance);
    // All cell sizes divide the largest period; wrapping keeps fine layers precise on long flights.
    const period=dustCellSizes[dustCellSizes.length-1];
    travel.set(travel.x%period,travel.y%period,travel.z%period);
    velocity.copy(heading).multiplyScalar(distance/seconds);
  }
  return {mesh,viewport,advance};
}
