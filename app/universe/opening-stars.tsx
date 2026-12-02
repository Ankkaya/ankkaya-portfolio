import { memo, useMemo } from "react";

// A depth slice moves towards the eye at constant speed. Its projected size
// grows as 1/z. Each slice fades out near the eye and recycles at the far end.
const slices=6;
const magnification=(age:number)=>1/(1-.6*age);
const palette=[
  {color:"#647a9b",size:.92}, {color:"#a0aab8",size:.82},
  {color:"#c3bab0",size:.94}, {color:"#849ed4",size:1.12},
  {color:"#d2af7d",size:1.25}, {color:"#e5ebff",size:1.55}
];

function makeStarLayers(){
  // Seeded coordinates keep the server-rendered sky identical during hydration.
  let seed=0x23ac9ed1;
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return (seed+.5)/4294967296;
  }
  return Array.from({length:slices},(_,i)=>{
    const age=(i+.36)/slices, initialScale=magnification(age);
    const paths=palette.map(()=>"");
    // The dense distant core gives way to a sparse foreground.
    const count=Math.round(220+1350*(1-age)**2);
    for(let j=0;j<count;j++){
      let x,y;
      if(random()<.75*(1-age)){
        const spread=12+290*random()**1.65;
        const radius=spread*Math.sqrt(-2*Math.log(random())),angle=random()*Math.PI*2;
        x=radius*Math.cos(angle)-37;y=radius*Math.sin(angle)*.86+14;
      }else{
        x=(random()-.5)*1760;y=(random()-.5)*1000;
      }
      const shade=Math.floor(random()**1.85*palette.length);
      // Short round-capped strokes batch thousands of individual stars into a few paths.
      paths[shade]+=`M${(x/initialScale).toFixed(1)} ${(y/initialScale).toFixed(1)}h.01`;
    }
    return {paths,age,initialScale};
  });
}

export const OpeningStars=memo(function OpeningStars(){
  const layers=useMemo(makeStarLayers,[]);
  return <svg className="opening-stars" aria-hidden="true" viewBox="-800 -450 1600 900"
    preserveAspectRatio="xMidYMid slice" focusable="false" fill="none" strokeLinecap="round">
    <g transform="translate(37 -14)">
    {layers.map(({paths,age,initialScale},i)=>
      <g className="opening-star-layer" key={i} style={{animationDelay:`${(-age*6.4).toFixed(4)}s`}}>
          {paths.map((d,k)=><path key={k} d={d} stroke={palette[k].color}
            strokeWidth={palette[k].size/Math.sqrt(initialScale)}/>)}
          <path d={paths[5]} stroke="#a6caff" strokeOpacity=".13" strokeWidth={3.3/Math.sqrt(initialScale)}/>
      </g>)}
    </g>
  </svg>;
});
