import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Ring radii from the PDS Ring-Moon Systems Node, in km from the planet's center.
// Display widths and opacities are enhanced so narrow rings survive projection.
type Band=[centerKm:number,displayWidthKm:number,opacity:number,startDeg?:number,sweepDeg?:number];
type System={equatorKm:number;color:number;bands:Band[]};
const systems:Record<string,System>={
  jupiter:{equatorKm:71492,color:0xb8a18e,bands:[
    [111200,22400,.14],[125750,6700,.50],
    [151875,58950,.085],[172150,99500,.045]
  ]},
  uranus:{equatorKm:25559,color:0xb0bac2,bands:[
    [39600,3500,.11],[41838,230,.48],[42234,210,.38],[42571,210,.43],
    [44718,370,.62],[45661,340,.56],[47176,220,.48],[47627,290,.53],
    [48300,320,.57],[50024,220,.36],[51149,570,.82],
    [67300,3800,.09],[97700,17000,.06]
  ]},
  neptune:{equatorKm:24764,color:0xafaea9,bands:[
    [42000,2000,.22],[53200,380,.54],[55200,4000,.12],[57200,580,.33],
    [62933,410,.52],
    // Illustrative longitudes of the concentrations within the Adams ring.
    [62933,520,.82,10,9],[62933,500,.72,23,4],[62933,500,.65,35,4],[62933,480,.55,43,2]
  ]}
};

export function createDustRings(planet:string,radius:number){
  const system=systems[planet];
  if(!system)return;
  const unit=radius/system.equatorKm;
  const bands=system.bands.map(([center,width,opacity,start=0,sweep=360])=>{
    const inner=(center-width/2)*unit,outer=(center+width/2)*unit;
    const band=new T.RingGeometry(inner,outer,Math.max(8,Math.ceil(sweep*2/3)),6,
      T.MathUtils.degToRad(start),T.MathUtils.degToRad(sweep));
    const points=band.attributes.position,colors=new Float32Array(points.count*4);
    for(let i=0;i<points.count;i++){
      const u=(Math.hypot(points.getX(i),points.getY(i))-inner)/(outer-inner);
      const edge=T.MathUtils.smoothstep(Math.min(u,1-u),0,.30);
      colors.set([1,1,1,edge*opacity],i*4);
    }
    band.setAttribute("color",new T.BufferAttribute(colors,4));
    return band;
  });
  const geometry=mergeGeometries(bands)!;
  const material=new T.MeshBasicMaterial({color:system.color,vertexColors:true,side:T.DoubleSide,
    transparent:true,forceSinglePass:true,depthWrite:false});
  return new T.Mesh(geometry,material);
}
