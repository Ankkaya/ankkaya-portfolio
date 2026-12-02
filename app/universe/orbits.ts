// JPL Table 1, J2000 elements and mean longitude rates in degrees/century.
// Fixed ellipses for visualization; Earth is represented by the Earth–Moon barycenter.
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
export const bodies = [
  ["水星", "#ceafa0", .387099, .205636, 7.00498, 252.25032, 77.4578, 48.3308, 149472.6741],
  ["金星", "#f7ca89", .723336, .006777, 3.39468, 181.97910, 131.6025, 76.6798, 58517.8154],
  ["地球", "#76c6ff", 1.000003, .016711, -.00002, 100.46457, 102.9377, 0, 35999.3724],
  ["火星", "#ef8e6b", 1.523710, .093394, 1.84969, -4.55343, -23.9436, 49.5595, 19140.3027],
  ["木星", "#e6ad82", 5.202887, .048386, 1.3044, 34.39644, 14.7285, 100.4739, 3034.7461],
  ["土星", "#e9d49f", 9.536676, .053862, 2.48599, 49.95424, 92.5989, 113.6624, 1222.4936],
  ["天王星", "#8ed9d6", 19.189165, .047257, .77264, 313.23810, 170.9543, 74.0169, 428.4820],
  ["海王星", "#79a0ff", 30.069923, .008590, 1.77004, -55.12003, 44.9648, 131.7842, 218.4595],
] as const;
export const epoch = Date.UTC(2000, 0, 1, 12);
export const dayMs = 86400000;
export function orbit(body: typeof bodies[number], days: number, phase?: number): [number,number,number] {
  const [, , a,e,inc,l,peri,node,rate] = body;
  const rad = Math.PI / 180;
  const mean = ((l-peri+rate*days/36525)*rad) % (2*Math.PI);
  let E = phase ?? mean;
  if (phase === undefined) {
    for (let i=0;i<5;i++) E -= (E-e*Math.sin(E)-mean)/(1-e*Math.cos(E));
  }
  // One scene unit is one AU, so all orbital velocities share the same scale.
  const axis = a;
  const x = axis*(Math.cos(E)-e), y = axis*Math.sqrt(1-e*e)*Math.sin(E);
  const w=(peri-node)*rad, n=node*rad, tilt=inc*rad;
  const u=x*Math.cos(w)-y*Math.sin(w), v=x*Math.sin(w)+y*Math.cos(w);
  return [u*Math.cos(n)-v*Math.cos(tilt)*Math.sin(n), v*Math.sin(tilt), -(u*Math.sin(n)+v*Math.cos(tilt)*Math.cos(n))];
}
