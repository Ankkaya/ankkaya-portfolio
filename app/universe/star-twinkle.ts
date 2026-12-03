import * as T from "three";
import type { DetailImage } from "./detail-image";
export type SkySample={image:DetailImage;left:number;top:number;width:number;height:number};

// Inspect a small patch of the loaded star map only when choosing the next star.
const patchSize=64;
const xAxis=new T.Vector3(1,0,0);
export function createStarSky(map:T.Texture<HTMLImageElement>,camera:T.PerspectiveCamera,obliquity:number,pixelRatio:number){
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=patchSize;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  const direction=new T.Vector3();
  const star={value:new T.Vector2()}, tint={value:new T.Color()}, pulse={value:0};
  let detailSampler:((u:number,v:number)=>SkySample|undefined)|undefined;
  const material=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{skyMap:{value:map},mapUV:{value:new T.Vector4(1,1,0,0)},
      star,tint,pulse,skyBrightness:{value:1},pixelRatio:{value:pixelRatio}},
    vertexShader:`
      varying vec2 skyUV;
      void main(){
        skyUV=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 skyUV;
      uniform sampler2D skyMap;
      #ifdef SKY_TILE
        uniform sampler2D baseMap;
        uniform float detailMix;
      #endif
      uniform vec4 mapUV;
      uniform vec2 star;
      uniform vec3 tint;
      uniform float pulse,pixelRatio,skyBrightness;
      void main(){
        vec3 sky=texture2D(skyMap,skyUV*mapUV.xy+mapUV.zw).rgb;
        #ifdef SKY_TILE
          if(detailMix<1.)sky=mix(texture2D(baseMap,skyUV).rgb,sky,detailMix);
        #endif
        if(pulse>0.){
          vec2 d=skyUV-star;
          d.x-=floor(d.x+.5);
          // Convert the UV displacement to CSS pixels on this projected sky triangle.
          // The same texel stays at the center through camera motion and tile swaps.
          vec2 dx=dFdx(skyUV),dy=dFdy(skyUV);
          float det=dx.x*dy.y-dx.y*dy.x;
          if(abs(det)>1e-14){
            vec2 p=vec2(d.x*dy.y-d.y*dy.x,dx.x*d.y-dx.y*d.x)/(det*pixelRatio);
            float r2=dot(p,p);
            if(r2<144.){
              float core=exp(-.48*r2),halo=exp(-.064*r2);
              vec2 spikes=exp(-abs(p)*1.9-abs(p.yx)*.42);
              sky+=pulse*tint*(1.10*core+.16*halo+.23*(spikes.x+spikes.y));
            }
          }
        }
        gl_FragColor=vec4(sky*skyBrightness,1.);
        #include <colorspace_fragment>
      }`
  });
  let wait=T.MathUtils.randFloat(.25,.65),age=0,duration=0,gain=0;
  const projected=new T.Vector3();

  function chooseStar(clearSightline:(ray:T.Vector3)=>boolean){
    if(!ctx)return false;
    direction.set(T.MathUtils.randFloatSpread(1.5),T.MathUtils.randFloatSpread(1.5),.5)
      .unproject(camera).sub(camera.position).normalize().applyAxisAngle(xAxis,obliquity);
    const u=T.MathUtils.euclideanModulo(1-Math.atan2(direction.z,-direction.x)/(2*Math.PI),1);
    const row=Math.acos(T.MathUtils.clamp(direction.y,-1,1))/Math.PI;
    const sample=detailSampler?.(u,row);
    const image=sample?.image ?? map.image;
    if(!image?.width)return false;
    const width=sample?.width ?? image.width,height=sample?.height ?? image.height;
    const left=sample?.left ?? 0,top=sample?.top ?? 0;
    const x=T.MathUtils.clamp(Math.floor(u*width)-left-patchSize/2,0,image.width-patchSize);
    const y=T.MathUtils.clamp(Math.floor(row*height)-top-patchSize/2,0,image.height-patchSize);
    ctx.drawImage(image,x,y,patchSize,patchSize,0,0,patchSize,patchSize);
    const {data}=ctx.getImageData(0,0,patchSize,patchSize);
    const brightness=(i:number)=>(data[i]+2*data[i+1]+data[i+2])*.25;
    let best=-1,contrast=18;
    for(let j=3;j<patchSize-3;j++){
      for(let i=3;i<patchSize-3;i++){
        const k=4*(j*patchSize+i);
        const surround=(brightness(k-12)+brightness(k+12)+brightness(k-12*patchSize)+brightness(k+12*patchSize))*.25;
        const score=brightness(k)-surround;
        if(score>contrast){contrast=score;best=k;}
      }
    }
    if(best<0)return false;
    const pixel=best/4;
    const starU=(left+x+pixel%patchSize+.5)/width,starRow=(top+y+Math.floor(pixel/patchSize)+.5)/height;
    const phi=2*Math.PI*(1-starU),theta=Math.PI*starRow;
    direction.set(-Math.cos(phi)*Math.sin(theta),Math.cos(theta),Math.sin(phi)*Math.sin(theta)).applyAxisAngle(xAxis,-obliquity);
    projected.copy(direction).multiplyScalar(600).add(camera.position).project(camera);
    if(projected.z< -1 || projected.z>1 || Math.abs(projected.x)>.91 || Math.abs(projected.y)>.87 || !clearSightline(direction))return false;
    star.value.set(starU,1-starRow);
    const peak=Math.max(data[best],data[best+1],data[best+2]);
    tint.value.setRGB(.45+.55*data[best]/peak,.45+.55*data[best+1]/peak,.45+.55*data[best+2]/peak);
    return true;
  }

  function update(deltaMs:number,paused:boolean,suppressed:boolean,clearSightline:(ray:T.Vector3)=>boolean){
    if(suppressed || paused){pulse.value=0;duration=0;return;}
    if(document.hidden || !ctx)return;
    const dt=T.MathUtils.clamp(deltaMs/1000,0,.15);
    if(duration===0){
      wait-=dt;
      if(wait>0)return;
      camera.updateMatrixWorld();
      for(let attempt=0;attempt<3;attempt++){
        if(chooseStar(clearSightline)){
          duration=T.MathUtils.randFloat(.9,1.4);gain=T.MathUtils.randFloat(.8,1.15);age=0;
          break;
        }
      }
      if(duration===0){wait=.22;return;}
      wait=T.MathUtils.randFloat(1.1,2.8);
    }
    age+=dt;
    const t=age/duration;
    pulse.value=gain*T.MathUtils.smoothstep(t,0,.3)*(1-T.MathUtils.smoothstep(t,.3,1));
    if(t>=1)duration=0;
  }
  function tileMaterial(tile:T.Texture,uv:T.Vector4){
    return new T.ShaderMaterial({side:T.BackSide,depthWrite:false,
      defines:{SKY_TILE:1},
      uniforms:{...material.uniforms,baseMap:{value:map},detailMix:{value:0},skyMap:{value:tile},mapUV:{value:uv}},
      vertexShader:material.vertexShader,fragmentShader:material.fragmentShader});
  }
  return {material,update,tileMaterial,setDetailSampler(sample:NonNullable<typeof detailSampler>){detailSampler=sample;}};
}
