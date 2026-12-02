import type { Vector3 } from "three";

// u and v stay attached to the printed face, including at new clipping vertices.
export type Vertex = { x:number; y:number; z:number; u:number; v:number };
export type Point = { x:number; y:number };

export function rectangle(origin:Vector3, across:Vector3, down:Vector3, width:number, height:number):Vertex[] {
  return [[0,0],[1,0],[1,1],[0,1]].map(([u,v]) => ({
    x:origin.x + u*width*across.x + v*height*down.x,
    y:origin.y + u*width*across.y + v*height*down.y,
    z:origin.z + u*width*across.z + v*height*down.z, u,v
  }));
}

export function clipDepth(vertices:Vertex[], near:number, far:number) {
  for(const limit of [near,far]){
    if(!vertices.length)break;
    const inside=(p:Vertex)=>limit===near ? -p.z>=limit : -p.z<=limit;
    if(vertices.every(inside))continue;
    const output:Vertex[]=[];
    let a=vertices[vertices.length-1];
    for(const b of vertices){
      if(inside(a)!==inside(b)){
        const t=(-limit-a.z)/(b.z-a.z);
        output.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:-limit,
          u:a.u+(b.u-a.u)*t,v:a.v+(b.v-a.v)*t});
      }
      if(inside(b))output.push(b);
      a=b;
    }
    vertices=output;
  }
  return vertices;
}

// CSS divides by w after transforming each point. Keeping w proportional to
// camera depth gives the type and its hit targets the same perspective as the rim.
export function panelMatrix(origin:Vector3, across:Vector3, down:Vector3, focal:number, cx:number, cy:number, unit:number) {
  function column(v:Vector3) {
    return [(focal*v.x-cx*v.z)/unit,(-focal*v.y-cy*v.z)/unit,0,-v.z/unit];
  }
  return `matrix3d(${[...column(across),...column(down),0,0,1,0,...column(origin)].join(",")})`;
}

