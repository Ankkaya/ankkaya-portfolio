import * as T from "three";

// The photograph supplies projected light and colour. Its depth distribution
// is illustrative. Both the gas and the embedded stars stay in object space.
export function createDeepSkyVolume(photo:T.Texture<HTMLImageElement>|null,tint:number,radius:number,seed:number){
  const eye=new T.Vector3();
  const material=new T.ShaderMaterial({
    transparent:true,side:T.BackSide,depthWrite:false,blending:T.AdditiveBlending,
    defines:photo ? {PHOTOGRAPH:1} : {},
    uniforms:{photo:{value:photo},tint:{value:new T.Color(tint)},eye:{value:eye},
      detail:{value:0},nearMix:{value:0},opacity:{value:0}},
    vertexShader:`
      varying vec3 local;
      void main(){local=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec3 local;
      uniform sampler2D photo;
      uniform vec3 tint,eye;
      uniform float detail,nearMix,opacity;
      void main(){
        vec3 ray=normalize(local-eye);
        float mid=-dot(eye,ray);
        vec3 closest=eye+ray*mid;
        float impact=dot(closest,closest);
        if(impact>=1.)discard;
        float chord=sqrt(1.-impact);
        float entry=max(0.,mid-chord),exitAt=mid+chord;
        if(exitAt<=entry)discard;
        vec3 point=tint*(exp(-180.*impact)+.12*exp(-26.*impact));
        #ifdef PHOTOGRAPH
          vec3 image=texture2D(photo,closest.xy*.5+.5).rgb*(1.-smoothstep(.62,1.,impact));
        #else
          vec3 image=tint*(exp(-2.7*impact)*(.45+.72*sqrt(1.-impact))
            *(1.-smoothstep(.57,.62,impact))+.12*exp(-5.*impact));
        #endif
        vec3 light=mix(point,image,detail);
        if(nearMix>0.){
          float ds=(exitAt-entry)/16.;
          #ifdef PHOTOGRAPH
            // One step spans a patch of the photograph. Integrate its diffuse
            // light instead of repeating individual bright pixels along the ray.
            vec2 footprint=abs(ray.xy)*.5*ds*vec2(textureSize(photo,0));
            float mip=log2(max(2.,max(footprint.x,footprint.y)));
          #endif
          vec3 sum=vec3(0.);
          float transmission=1.;
          for(int i=0;i<16;i++){
            vec3 p=eye+ray*(entry+(float(i)+.5)*ds);
            float r2=dot(p,p);
            float filaments=.5+.5*sin(10.*p.x+5.*p.z+2.*sin(7.*p.y))*cos(8.*p.y-7.*p.z);
            #ifdef PHOTOGRAPH
              vec3 colour=textureLod(photo,.5+.5*p.xy,mip).rgb;
              float sheet=p.z-.22*sin(4.*p.x+2.*p.y);
              float density=(.18+1.9*exp(-6.*sheet*sheet))*(.5+.8*filaments);
            #else
              vec3 colour=mix(tint,vec3(1.,.74,.35),.55*filaments);
              float density=4.*exp(-3.3*r2)*(.65+.7*filaments);
            #endif
            float a=1.-exp(-density*(1.-smoothstep(.6,1.,r2))*ds);
            sum+=transmission*a*colour;
            transmission*=1.-a;
          }
          light=mix(light,sum,nearMix);
        }
        gl_FragColor=vec4(light,opacity);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(new T.BoxGeometry(2,2,2),material);
  mesh.visible=false;
  const stars=photo ? interiorStars(photo,radius,seed) : null;
  if(stars)mesh.add(stars);
  function update(camera:T.PerspectiveCamera,distance:number,range:number,focalPixels:number){
    const u=material.uniforms;
    u.opacity.value=1-T.MathUtils.smoothstep(distance,range*.80,range);
    u.detail.value=(photo && !photo.image?.width) ? 0 :
      (1-T.MathUtils.smoothstep(distance,range*.42,range*.9))*T.MathUtils.smoothstep(2*radius*focalPixels/Math.max(.001,distance),3,14);
    u.nearMix.value=(photo && !photo.image?.width) ? 0 : 1-T.MathUtils.smoothstep(distance/radius,1.8,4);
    mesh.worldToLocal(eye.copy(camera.position));
    if(stars){
      stars.visible=u.nearMix.value>0;
      stars.material.uniforms.strength.value=u.nearMix.value;
      stars.material.uniforms.focal.value=focalPixels;
    }
  }
  return {mesh,update};
}

function interiorStars(photo:T.Texture,radius:number,seed:number){
  const positions:number[]=[],sizes:number[]=[];
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  while(sizes.length<850){
    const x=random()*2-1,y=random()*2-1,z=random()*2-1;
    if(x*x+y*y+z*z>=1)continue;
    positions.push(x,y,z);sizes.push(.0025+.009*random()**3);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute("diameter",new T.Float32BufferAttribute(sizes,1));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{photo:{value:photo},radius:{value:radius},strength:{value:0},focal:{value:1}},
    vertexShader:`
      attribute float diameter;
      uniform float radius,strength,focal;
      uniform sampler2D photo;
      varying vec3 colour;
      varying float gain;
      void main(){
        vec4 view=modelViewMatrix*vec4(position,1.);
        vec3 sampleLight=texture2D(photo,.5+.5*position.xy).rgb;
        float energy=max(sampleLight.r,max(sampleLight.g,sampleLight.b));
        colour=mix(vec3(.62,.78,1.),sampleLight/max(.001,energy),.65);
        float pixels=focal*radius*diameter/max(.001,-view.z);
        gain=strength*(.20+.8*sqrt(energy))*smoothstep(0.,1.4,pixels)
          *smoothstep(0.,radius*.045,length(view.xyz));
        gl_PointSize=clamp(pixels,1.25,18.);
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      varying vec3 colour;
      varying float gain;
      void main(){
        vec2 p=2.*gl_PointCoord-1.;
        float r2=dot(p,p);
        gl_FragColor=vec4(colour,gain*exp(-3.8*r2)*(1.-smoothstep(.65,1.,r2)));
        #include <colorspace_fragment>
      }`
  });
  return new T.Points(geometry,material);
}
