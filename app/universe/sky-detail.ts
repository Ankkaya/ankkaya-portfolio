import * as T from "three";
import { loadDetailImage, releaseImage, type DetailImage } from "./detail-image";
import type { createStarSky, SkySample } from "./star-twinkle";

export function createSkyDetail(sky:ReturnType<typeof createStarSky>,renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,onError:()=>void,onDownloadsFinished:()=>void){
  const root=new T.Group(),detail=new T.Group();
  const geometry=new T.SphereGeometry(600,96,64),uv=geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setX(i,1-uv.getX(i));
  const base=new T.Mesh(geometry,sky.material);
  base.renderOrder=-10;root.add(base,detail);

  // Tiles have four pixels of overlap for filtering; both resolutions use the same celestial coordinates.
  const width=8192,height=4096,columns=8,rows=8,total=columns*rows;
  const abort=new AbortController(),textures:T.Texture<DetailImage>[]=[];
  const samples:(SkySample|undefined)[]=new Array(total);
  const ready:{index:number;image:DetailImage}[]=[];
  const pending=Array.from({length:total},(_,index)=>index);
  const centers=pending.map(index=>{
    const phi=(1-(index%columns+.5)/columns)*2*Math.PI,theta=(Math.floor(index/columns)+.5)*Math.PI/rows;
    return new T.Vector3(-Math.cos(phi)*Math.sin(theta),Math.cos(theta),Math.sin(phi)*Math.sin(theta));
  });
  const rotation=new T.Quaternion(),view=new T.Quaternion(),ray=new T.Vector3(),forward=new T.Vector3();
  const priorities=new Float32Array(total);
  const viewportFrustum=new T.Frustum(),viewportMatrix=new T.Matrix4();
  const tileBounds=centers.map(center=>new T.Sphere(center.clone().multiplyScalar(600),
    1200*Math.sin((Math.PI/columns+Math.PI/(2*rows))/2)));
  const inViewport=new Uint8Array(total);
  const unavailable=new Set<number>();
  const completed=new Set<number>();
  const fading:{index:number;mix:T.IUniform<number>;start:number}[]=[];
  let installed=0,settled=0,inFlight=0;
  sky.setDetailSampler((u,v)=>samples[Math.min(rows-1,Math.floor(v*rows))*columns+Math.min(columns-1,Math.floor(u*columns))]);
  function rankTiles(){
    root.getWorldQuaternion(rotation).invert().multiply(camera.getWorldQuaternion(view));
    forward.set(0,0,-1).applyQuaternion(rotation);
    priorities.fill(0);
    const projection=camera.projectionMatrix.elements;
    viewportMatrix.makeRotationFromQuaternion(view.copy(rotation).invert());
    viewportFrustum.setFromProjectionMatrix(viewportMatrix.premultiply(camera.projectionMatrix));
    // Sample screen rays in the rotated sky's frame, including the exact center.
    for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){
      ray.set(x*.49/projection[0],y*.49/projection[5],-1).normalize().applyQuaternion(rotation);
      const u=T.MathUtils.euclideanModulo(1-Math.atan2(ray.z,-ray.x)/(2*Math.PI),1);
      const v=Math.acos(T.MathUtils.clamp(ray.y,-1,1))/Math.PI;
      const index=Math.min(rows-1,Math.floor(v*rows))*columns+Math.min(columns-1,Math.floor(u*columns));
      priorities[index]=Math.max(priorities[index],x===0 && y===0 ? 6 : 3);
    }
    for(let i=0;i<total;i++){
      inViewport[i]=Number(viewportFrustum.intersectsSphere(tileBounds[i]));
      priorities[i]+=forward.dot(centers[i])+inViewport[i]*8;
    }
  }
  function fillQueue(){
    // Give the first visible tiles and startup assets room before filling the wider queue.
    const concurrency=installed<2 && settled<4 ? 2 : 4;
    if(abort.signal.aborted || !pending.length || inFlight>=concurrency || ready.length+inFlight>=8)return;
    rankTiles();
    pending.sort((a,b)=>priorities[a]-priorities[b]);
    while(pending.length && inFlight<concurrency && ready.length+inFlight<8){
      const index=pending.pop()!,col=index%columns,row=Math.floor(index/columns);
      inFlight++;
      const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(12_000)]);
      loadDetailImage(`sky-detail/${row}-${col}.webp`,false,signal).then(image=>{
        if(abort.signal.aborted)releaseImage(image);
        else ready.push({index,image});
      }).catch(()=>{if(!abort.signal.aborted){unavailable.add(index);onError();}}).finally(()=>{
        inFlight--;
        if(abort.signal.aborted)return;
        if(++settled===total)onDownloadsFinished();
        else fillQueue();
      });
    }
  }
  function update(now:number,allowUpload:boolean){
    for(let i=fading.length-1;i>=0;i--){
      const fade=fading[i];
      fade.mix.value=T.MathUtils.smoothstep(now-fade.start,0,220);
      if(fade.mix.value===1){completed.add(fade.index);fading.splice(i,1);}
    }
    if(installed===total && !fading.length)base.visible=false;
    if(!ready.length || !allowUpload)return false;
    if(ready.length>1){
      rankTiles();
      ready.sort((a,b)=>priorities[a.index]-priorities[b.index]);
    }
    const {index,image}=ready.pop()!,col=index%columns,row=Math.floor(index/columns);
    const patchGeometry=new T.SphereGeometry(600,96/columns,64/rows,
      (1-(col+1)/columns)*2*Math.PI,2*Math.PI/columns,row*Math.PI/rows,Math.PI/rows);
    const coords=patchGeometry.attributes.uv;
    for(let i=0;i<coords.count;i++)coords.setXY(i,(col+1-coords.getX(i))/columns,1-(row+1-coords.getY(i))/rows);
    const left=Math.max(0,col*width/columns-4),top=Math.max(0,row*height/rows-4);
    const map=new T.Texture(image);
    map.colorSpace=T.SRGBColorSpace;map.flipY=false;
    map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    map.needsUpdate=true;renderer.initTexture(map);textures.push(map);
    const material=sky.tileMaterial(map,new T.Vector4(width/image.width,-height/image.height,-left/image.width,(height-top)/image.height));
    samples[index]={image,left,top,width,height};
    const patch=new T.Mesh(patchGeometry,material);
    patch.layers.mask=root.layers.mask;patch.renderOrder=-9;detail.add(patch);
    fading.push({index,mix:material.uniforms.detailMix,start:now});
    installed++;
    fillQueue();
    return true;
  }
  function viewportProgress(){
    rankTiles();
    let required=0,readyCount=0;
    for(let i=0;i<total;i++)if(inViewport[i]){
      required++;
      if(completed.has(i)||unavailable.has(i))readyCount++;
    }
    return required ? readyCount/required : 1;
  }
  return {root,load:fillQueue,update,viewportProgress,dispose(){
    abort.abort();
    for(const tile of ready)if(tile.image)releaseImage(tile.image);
    for(const map of textures){map.dispose();releaseImage(map.image);}
  }};
}
