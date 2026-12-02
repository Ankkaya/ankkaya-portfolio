import * as T from "three";
import type { SkyLens } from "./gravitational-lens";

const eventLengths = { shower:5.5, nova:7 };
type SkyEvent = keyof typeof eventLengths | "lens";
const streakCount = 12;
const random = T.MathUtils.randFloat;

export function createSkyEvents(scene:T.Scene, camera:T.PerspectiveCamera, lens:SkyLens) {
  const starts = Array.from({length:streakCount},()=>new T.Vector4());
  const trails = Array.from({length:streakCount},()=>new T.Vector4());
  const uniforms = {
    kind:{value:0}, age:{value:0}, strength:{value:0}, seed:{value:0},
    starts:{value:starts}, trails:{value:trails}
  };
  const material = new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      varying vec2 p;
      void main() {
        p = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader:`
      varying vec2 p;
      uniform int kind;
      uniform float age, strength, seed;
      uniform vec4 starts[${streakCount}], trails[${streakCount}];

      vec4 meteors() {
        float light = 0.0;
        for (int i=0; i<${streakCount}; i++) {
          vec4 launch=starts[i], trail=trails[i];
          float t=(age-launch.z)/launch.w;
          if (t<=0.0 || t>=1.0) continue;
          vec2 direction=normalize(trail.xy);
          vec2 delta=p-(launch.xy+trail.xy*t);
          float tail=max(0.001,trail.z*smoothstep(0.0,0.18,t));
          float behind=clamp(-dot(delta,direction),0.0,tail);
          float d=length(delta+direction*behind)/max(trail.w,fwidth(p.x)*0.65);
          float core=exp(-d*d)+0.18*exp(-0.12*d*d);
          light+=core*pow(max(0.0,1.0-behind/tail),1.7)*smoothstep(0.0,.12,t)*(1.0-smoothstep(.66,1.0,t));
        }
        return vec4(mix(vec3(.40,.63,.92),vec3(.96,.98,1.0),min(light,1.0)),min(1.0,light));
      }

      vec4 supernova() {
        float r=length(p), a=atan(p.y,p.x);
        float flare=smoothstep(0.0,.55,age)*exp(-max(age-.55,0.0)*1.15);
        float shock=.07+.64*(1.0-exp(-age*.34));
        float folds=.045*sin(5.0*a+seed)+.03*sin(9.0*a-seed)+.014*cos(15.0*a);
        float d=(r-shock*(1.0+folds))/(.025+.012*age);
        float cloud=exp(-d*d)*smoothstep(.45,1.9,age)*(.58+.42*sin(3.0*a+seed));
        float core=exp(-r*r/(.0016+.012*flare));
        float spikes=exp(-min(abs(p.x),abs(p.y))*100.0)*exp(-r*6.0)*flare;
        float glow=exp(-r*6.2)*flare;
        float alpha=min(1.0,core*(.25+.85*flare)+glow*.68+spikes*.65+cloud*.47);
        vec3 dust=mix(vec3(.27,.53,.80),vec3(.93,.39,.24),.5+.5*cos(a+seed));
        return vec4(mix(dust,vec3(1.0,.91,.74),clamp(core+flare+spikes,0.0,1.0)),alpha);
      }
      void main() {
        vec4 eventLight=kind==0 ? meteors() : supernova();
        gl_FragColor=vec4(eventLight.rgb,eventLight.a*strength);
        #include <colorspace_fragment>
      }`
  });
  const patch=new T.Mesh(new T.PlaneGeometry(1,1),material);
  patch.renderOrder=-8;patch.visible=false;scene.add(patch);
  const offset=new T.Vector3();
  const bearing=new T.Vector3(), drift=new T.Vector3();
  const motion=matchMedia("(prefers-reduced-motion: reduce)");
  const order:SkyEvent[]=Math.random()<.5 ? ["shower","lens","nova"] : ["shower","nova","lens"];
  let next=0, active:SkyEvent|null=null, age=0, duration=0, wait=random(5,9);
  let sinkStart=0,sinkDuration=0;

  function begin(event:SkyEvent) {
    camera.updateMatrixWorld();
    const shower=event==="shower";
    const side=Math.random()<.5 ? -1 : 1;
    const x=shower ? random(-.15,.15) : side*random(.54,.72);
    const y=shower ? random(.16,.30) : random(.21,.52);
    offset.set(x,y,.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(510);
    active=event;age=0;patch.visible=event!=="lens";
    duration=event==="lens" ? random(6,14) : eventLengths[event];
    if(event==="lens"){
      bearing.copy(offset).normalize();
      drift.setFromMatrixColumn(camera.matrixWorld,0).addScaledVector(camera.up,random(-.35,.35));
      drift.addScaledVector(bearing,-drift.dot(bearing)).normalize().multiplyScalar(-side);
      lens.radius=Math.tan(camera.getEffectiveFOV()*Math.PI/360)*Math.min(camera.aspect,1)*random(.34,.45);
      lens.sinkDepth=0;
      sinkDuration=0;
      if(Math.random()<.5){
        sinkStart=duration*random(.04,.22);
        sinkDuration=duration*random(.48,.72);
        lens.sinkDirection.copy(drift).applyAxisAngle(bearing,random(0,2*Math.PI));
      }
      return;
    }
    patch.position.copy(camera.position).add(offset);
    patch.up.setFromMatrixColumn(camera.matrixWorld,1);
    patch.lookAt(camera.position);
    patch.rotateZ(shower ? random(-.22,.22) : random(-.38,.38));
    const halfHeight=510*Math.tan(T.MathUtils.degToRad(camera.fov/2));
    patch.scale.setScalar(halfHeight*Math.min(camera.aspect,1)*(shower ? 1.70 : random(.36,.53)));
    uniforms.kind.value=shower ? 0 : 1;
    uniforms.seed.value=random(0,Math.PI*2);
    if(shower){
      for(let i=0;i<streakCount;i++){
        const x0=random(-.54,.48), y0=random(-.10,.80);
        starts[i].set(x0,y0,i*.36+random(0,.24),random(.53,.88));
        // Radiate from a shared point just beyond the upper corner.
        const speed=random(.18,.32);
        trails[i].set((x0+side*1.4)*speed,(y0-1.65)*speed,random(.13,.25),random(.0015,.003));
      }
    }
  }
  return function update(deltaMs:number, paused:boolean, surveying:boolean) {
    if(motion.matches || surveying) {
      if(active){active=null;patch.visible=false;lens.strength=0;lens.sinkDepth=0;wait=random(16,32);}
      return;
    }
    // Keep the event at its celestial direction while the observer tracks a moving planet.
    patch.position.copy(camera.position).add(offset);
    if(paused || document.hidden) return;
    const dt=Math.min(.15,Math.max(0,deltaMs)/1000);
    if(!active) {
      wait-=dt;
      if(wait>0) return;
      begin(order[next]);next=(next+1)%order.length;
    }
    if(!active) return;
    age+=dt;
    if(active==="lens"){
      const progress=age/duration;
      lens.strength=T.MathUtils.smootherstep(progress,0,.31)*(1-T.MathUtils.smootherstep(progress,.67,1));
      lens.direction.copy(bearing).addScaledVector(drift,(progress-.5)*lens.radius*.9).normalize();
      if(sinkDuration>0){
        const t=T.MathUtils.clamp((age-sinkStart)/sinkDuration,0,1);
        lens.sinkDepth=t>0 && t<1 ? Math.sin(Math.PI*t)**2 : 0;
      }
    } else {
      uniforms.age.value=age;
      uniforms.strength.value=T.MathUtils.smoothstep(age,0,.35)*(1-T.MathUtils.smoothstep(age,duration-1.3,duration));
    }
    if(age>=duration){patch.visible=false;lens.strength=0;active=null;wait=random(22,42);}
  };
}
