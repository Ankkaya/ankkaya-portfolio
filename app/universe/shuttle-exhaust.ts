import * as T from "three";

// Integrate emissive gas through a small box along each engine's local +X axis.
// This also gives the nozzle a round luminous core when seen directly from behind.
export function createShuttleExhaust(){
  const clock={value:0};
  const intensity={value:0};
  const geometry=new T.BoxGeometry(1,2,2).translate(.5,0,0);
  const material=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.BackSide,
    uniforms:{clock,intensity},
    vertexShader:`
      varying vec3 localEye;
      varying vec3 surface;
      void main(){
        surface=position;
        localEye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float clock,intensity;
      varying vec3 localEye;
      varying vec3 surface;
      void main(){
        vec3 dir=normalize(surface-localEye);
        vec3 invDir=1./(mix(vec3(-1.),vec3(1.),step(vec3(0.),dir))*max(abs(dir),vec3(.00001)));
        vec3 a=(vec3(0.,-1.,-1.)-localEye)*invDir;
        vec3 b=(vec3(1.)-localEye)*invDir;
        vec3 low=min(a,b), high=max(a,b);
        float nearT=max(0.,max(low.x,max(low.y,low.z)));
        float farT=min(high.x,min(high.y,high.z));
        float stepT=max(0.,farT-nearT)/12.;
        vec3 light=vec3(0.);
        for(int i=0;i<12;i++){
          vec3 p=localEye+dir*(nearT+(float(i)+.5)*stepT);
          float s=clamp(p.x,0.,1.);
          vec2 ripple=vec2(sin(25.*s-clock*4.8),sin(42.*s-clock*7.2));
          // Advect overlapping waves downstream; the white core stays anchored at the nozzle.
          float wave=40.*s-clock*27.;
          vec2 eddy=vec2(sin(wave+3.*p.z),cos(1.37*wave+2.8*p.y));
          vec2 plume=p.yz-ripple*(.105*s)-intensity*eddy*(.035+.26*s);
          float r=length(plume);
          float width=(.27+.39*sin(3.14159*sqrt(s)))*(1.-.72*s);
          width*=1.+intensity*(.22*sin(wave)+.12*cos(1.73*wave+3.*p.y));
          float profile=exp(-3.*r*r/(width*width));
          float pulse=.88+.12*cos(48.*s-clock*7.);
          vec3 hue=mix(vec3(.10,.58,1.),vec3(.34,.11,1.),smoothstep(.15,.82,s));
          light+=hue*profile*pulse*(1.-smoothstep(.45,1.,s));
          light+=vec3(.94,1.,1.)*exp(-8.*r*r/(width*width)-7.*s);
          float knots=.5+.5*cos(wave+1.8*sin(.63*wave));
          light+=intensity*profile*(1.-smoothstep(.35,1.,s))*
            mix(vec3(.15,.66,1.4),vec3(2.3,2.5,2.6),knots*knots*exp(-1.8*s));
        }
        light=1.-exp(-light*stepT*1.85);
        gl_FragColor=vec4(light,1.);
        #include <colorspace_fragment>
      }`
  });
  const jets=new T.Group();
  jets.name="engine-exhaust";
  const plumeLengths:number[]=[];
  // Coordinates are in the flight model's common units, measured at the nozzle exits.
  function attach(meshy:boolean){
    jets.clear();plumeLengths.length=0;
    const mounts=meshy
      ? [[3.63,.35,-.24],[3.63,.35,.24],[3.61,-.27,-.19],[3.61,-.27,.19]]
      : [[3.40,.30,0],[3.40,-.24,-.48],[3.40,-.24,.48]];
    for(const [x,y,z] of mounts){
      const jet=new T.Mesh(geometry,material);
      jet.position.set(x,y,z);jet.scale.set(1,.80,.80);
      jet.raycast=()=>{};jets.add(jet);plumeLengths.push(15.5+y*1.6+z*.45);
    }
  }
  let strength=1;
  function update(dt:number,power:number,proximity:number,reduced:boolean){
    clock.value+=dt*(reduced ? .16 : 1);
    intensity.value=reduced ? 0 : proximity;
    strength=T.MathUtils.damp(strength,power,4,dt);
    jets.children.forEach((jet,i)=>{
      const phase=i*2.39;
      const surge=.14*Math.sin(clock.value*22+phase)+.07*Math.sin(clock.value*33.1-phase);
      jet.scale.x=plumeLengths[i]*strength*(1+intensity.value*surge);
    });
  }
  attach(false);
  return {jets,attach,update};
}
