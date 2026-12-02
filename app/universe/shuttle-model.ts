import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createShuttleExhaust } from "./shuttle-exhaust";

function tileMap(){
  const canvas=document.createElement("canvas");canvas.width=512;canvas.height=256;
  const ctx=canvas.getContext("2d")!;
  ctx.fillStyle="#a5a5a1";ctx.fillRect(0,0,512,256);
  for(let row=0;row<32;row++)for(let col=-1;col<33;col++){
    const tone=211+Math.round(8*Math.sin(row*72.31+col*64.19));
    ctx.fillStyle=`rgb(${tone+7},${tone+6},${tone+1})`;
    ctx.fillRect(col*16+row%2*8,row*8,15.55,7.7);
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}

function buildFallbackShuttle(display:T.Texture,hoverAmount:T.Uniform<number>){
  const root=new T.Group();root.name="music-shuttle";
  const tiles=tileMap();
  // A little baked-in fill keeps the heat shield and ceramic tiles legible in deep space.
  const paint=(color:number,fill:number)=>{
    const material=new T.MeshLambertMaterial({color,emissive:fill,side:T.DoubleSide});
    // Local fill for the vehicle only. A scene light here would relight the planets.
    material.onBeforeCompile=shader=>{
      shader.uniforms.shuttleHover=hoverAmount;
      shader.vertexShader="varying vec3 tileNormal;\n"+shader.vertexShader.replace("#include <beginnormal_vertex>",
        "#include <beginnormal_vertex>\ntileNormal = normalize(mat3(modelMatrix) * normal);");
      shader.fragmentShader="uniform float shuttleHover;\nvarying vec3 tileNormal;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",
        "float key = dot(normalize(tileNormal), normalize(vec3(-0.42,0.85,0.32))); outgoingLight *= 0.78 + 0.62 * key;\n"+hoverRim);
    };
    return material;
  };
  const ceramic=paint(0xffffff,0xa8abaa);ceramic.map=tiles;ceramic.emissiveMap=tiles;
  const graphite=paint(0x29343c,0x17242e);
  const alloy=paint(0x8998a2,0x515962);
  const glazing=paint(0x224659,0x102e40);
  const rim=new T.MeshBasicMaterial({color:0x5899a2});
  function part(geo:T.BufferGeometry,mat:T.Material,x=0,y=0,z=0){
    const item=new T.Mesh(geo,mat);item.position.set(x,y,z);root.add(item);return item;
  }
  // Eight points per fuselage station give the orbiter a flat belly and flat sidewalls.
  const stations=[
    [-3.85,-.16,.07,.10],[-3.55,-.12,.29,.35],[-3.05,-.01,.49,.62],
    [-2.40,.11,.69,.77],[-1.87,.14,.75,.80],[1.92,.13,.74,.80],[2.82,.00,.60,.71]
  ];
  const ring=[[-.74,-1],[.74,-1],[1,-.64],[1,.55],[.76,.98],[-.76,.98],[-1,.55],[-1,-.64]];
  for(let face=0;face<8;face++){
    const p:number[]=[],uv:number[]=[],indices:number[]=[];
    stations.forEach(([x,y,h,w],i)=>{
      for(let edge=0;edge<2;edge++){
        const [z,dy]=ring[(face+edge)%8];
        p.push(x,y+dy*h,z*w);uv.push((x+3.85)/6.67,edge*.40);
      }
      if(i){const a=i*2-2;indices.push(a,a+2,a+1,a+1,a+2,a+3);}
    });
    const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(p,3));
    geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
    part(geo,face===0||face===1||face===7?graphite:ceramic);
  }
  function slab(points:number[][],thickness:number,mat:T.Material,x=0,y=0,z=0){
    const outline=new T.Shape();points.forEach(([a,b],i)=>i?outline.lineTo(a,b):outline.moveTo(a,b));outline.closePath();
    const geo=new T.ExtrudeGeometry(outline,{depth:thickness,bevelEnabled:false});
    return part(geo,mat,x,y,z);
  }
  for(const sign of [-1,1]){
    const wing=[[-1.42,.62],[.88,2.37],[2.02,3.15],[2.49,3.12],[2.30,.59]];
    const surface=slab(wing.map(([x,z])=>[x,-sign*z]),.12,graphite,0,-.43);surface.rotation.x=-Math.PI/2;
    const upper=slab([[-1.12,.72],[1.13,2.34],[2.14,2.98],[2.34,2.96],[2.19,.72]].map(([x,z])=>[x,-sign*z]),.035,ceramic,0,-.307);
    upper.rotation.x=-Math.PI/2;
    const window=slab([[-3.20,.16],[-2.78,.47],[-2.34,.57],[-2.11,.48],[-2.25,.23],[-2.88,.09]],.035,glazing,0,0,sign*.725);
    window.rotation.y=sign===1?-.19:.19;window.position.z+=sign*.50;
    const pillar=slab([[-2.85,.10],[-2.81,.10],[-2.63,.51],[-2.69,.50]],.044,alloy,0,0,window.position.z+sign*.009);
    pillar.rotation.y=window.rotation.y;
    const pod=part(new T.SphereGeometry(1,24,16),ceramic,2.15,.25,sign*.59);
    pod.scale.set(.88,.43,.42);
    for(let stripe=0;stripe<3;stripe++){
      const vent=part(new T.BoxGeometry(.06,.15,.03),graphite,2.03+stripe*.12,.32,sign*.995);
      vent.rotation.z=-.22;
    }
  }
  slab([[.35,.64],[1.17,.95],[2.42,2.52],[2.72,2.45],[2.38,1.12],[2.78,.41]],.17,graphite,0,0,-.088);
  slab([[.55,.67],[1.29,.98],[2.44,2.40],[2.59,2.36],[2.25,1.10],[2.52,.60]],.184,ceramic,0,0,-.092);
  part(new T.BoxGeometry(.13,1.12,1.32),graphite,2.80,-.02);
  for(const [y,z] of [[.30,0],[-.24,-.48],[-.24,.48]]){
    const bell=part(new T.CylinderGeometry(.34,.22,.62,24),alloy,3.08,y,z);bell.rotation.z=-Math.PI/2;
    const mouth=part(new T.CircleGeometry(.29,24),graphite,3.395,y,z);mouth.rotation.y=Math.PI/2;
    const throat=part(new T.CircleGeometry(.17,24),rim,3.399,y,z);throat.rotation.y=Math.PI/2;
  }
  part(new T.BoxGeometry(3.87,.85,.09),graphite,.12,.10,.82);
  part(new T.BoxGeometry(3.78,.77,.035),rim,.12,.10,.878);
  const screen=part(new T.PlaneGeometry(3.72,.736),new T.MeshBasicMaterial({map:display,toneMapped:false}),.12,.10,.90);
  screen.name="music-screen";
  const opposite=screen.clone();opposite.material=screen.material.clone();
  opposite.rotation.y=Math.PI;opposite.position.z=-.90;root.add(opposite);
  return {root,screen,rim,tiles};
}

function releaseMeshes(group:T.Object3D,keep:T.Texture){
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>();
  group.traverse(object=>{
    if(!(object instanceof T.Mesh))return;
    geometries.add(object.geometry);
    for(const material of Array.isArray(object.material)?object.material:[object.material]){
      materials.add(material);
      for(const value of Object.values(material))if(value instanceof T.Texture && value!==keep)textures.add(value);
    }
  });
  geometries.forEach(geometry=>geometry.dispose());materials.forEach(material=>material.dispose());
  textures.forEach(texture=>{
    texture.dispose();
    if(typeof ImageBitmap!=="undefined" && texture.image instanceof ImageBitmap)texture.image.close();
  });
}

const hoverRim=`outgoingLight += shuttleHover * vec3(.17, .82, 1.) * pow(1. - abs(dot(normal, normalize(vViewPosition))), 1.6);
#include <opaque_fragment>`;

export function buildMusicShuttle(display:T.Texture){
  const root=new T.Group();root.name="music-shuttle";
  const airframe=new T.Group();root.add(airframe);
  const exhaust=createShuttleExhaust();airframe.add(exhaust.jets);
  const hoverAmount=new T.Uniform(0);
  const fallback=buildFallbackShuttle(display,hoverAmount);
  fallback.root.name="preview-hull";airframe.add(fallback.root);
  let disposed=false,bodyMaterial:T.MeshStandardMaterial|undefined;
  let requested=false;
  function loadFullModel(){
    if(disposed || requested)return;
    requested=true;
    new GLTFLoader().load("/solar/music-shuttle.glb",({scene:hull})=>{
      if(disposed){releaseMeshes(hull,display);return;}
      hull.name="meshy-orbiter";
      hull.traverse(object=>{
        if(!(object instanceof T.Mesh) || !(object.material instanceof T.MeshStandardMaterial))return;
        bodyMaterial=object.material;
        object.material.emissive.set(0xffffff);
        object.material.emissiveMap=object.material.map;
        object.material.emissiveIntensity=.68;
        object.material.onBeforeCompile=shader=>{
          shader.uniforms.shuttleHover=hoverAmount;
          shader.fragmentShader="uniform float shuttleHover;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",hoverRim);
        };
      });
      // Meshy produced two recessed side panels. Seat each display behind its raised bezel.
      const {screen}=fallback;
      screen.removeFromParent();
      screen.geometry.dispose();
      screen.geometry=new T.PlaneGeometry(.832,.157);
      screen.position.set(.066,-.109,.1275);
      hull.add(screen);
      const opposite=screen.clone();
      opposite.rotation.y=Math.PI;opposite.position.z=-.1285;hull.add(opposite);
      hull.scale.setScalar(3.85);hull.position.y=.43;
      airframe.remove(fallback.root);releaseMeshes(fallback.root,display);
      exhaust.attach(true);airframe.add(hull);root.updateMatrixWorld(true);
    },undefined,()=>{/* The preview hull remains playable if the local asset fails to load. */});
  }
  const attitude=new T.Vector3(),targetAttitude=new T.Vector3();
  let untilGust=0;
  return {root,airframe,loadFullModel,
    updateFlight(dt:number,thrust:number,proximity:number,reduced:boolean){
      exhaust.update(dt,thrust,proximity,reduced);
      untilGust-=dt;
      if(untilGust<=0){
        // Roll has more travel than pitch or yaw so the side display stays readable.
        targetAttitude.set(T.MathUtils.randFloatSpread(.085),T.MathUtils.randFloatSpread(.026),T.MathUtils.randFloatSpread(.04));
        untilGust=T.MathUtils.randFloat(.22,.85);
      }
      attitude.lerp(targetAttitude,1-Math.exp(-dt*5));
      const amplitude=reduced ? 0 : .32+.68*proximity;
      airframe.rotation.set(attitude.x*amplitude,attitude.y*amplitude,attitude.z*amplitude);
    },
    hover(active:boolean){
      hoverAmount.value=active?1:0;
      if(bodyMaterial)bodyMaterial.emissiveIntensity=active?.82:.68;
      else fallback.rim.color.setHex(active?0x92faff:0x5899a2);
    },
    dispose(){disposed=true;root.removeFromParent();releaseMeshes(root,display);}
  };
}
