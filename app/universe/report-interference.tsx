const range=(min:number,max:number)=>min+(max-min)*Math.random();
const turn=2*Math.PI;

function newBurst(start:number){
  const direction=range(0,turn);
  const shape=Math.random();
  return {
    start,duration:range(650,1650),nx:Math.cos(direction),ny:Math.sin(direction),
    thickness:range(.24,.49),bend:range(.09,.32),cycles:range(.65,1.8),offset:range(0,turn),
    frequency:range(9,21),echo:shape<.34 ? range(.38,.63) : 0,
    breakup:shape>.66 ? range(.72,.98) : 0,gain:range(.64,1.05),shakeRate:range(44,88)
  };
}

type Burst=ReturnType<typeof newBurst>;

// Bake one oriented strip per burst. Its red/green channels bend the image
// along/across the crest; blue lights that same crest on the transparent screen.
function paintStrip(band:SVGFEImageElement,burst:Burst,width:number,height:number){
  const {nx,ny}=burst, tx=-ny,ty=nx;
  const length=Math.abs(tx)*width+Math.abs(ty)*height+2;
  const thickness=Math.min(width,height)*burst.thickness;
  const w=length*Math.abs(tx)+thickness*Math.abs(nx);
  const h=length*Math.abs(ty)+thickness*Math.abs(ny);
  const canvas=document.createElement("canvas");
  const density=Math.min(1,288/Math.max(w,h));
  canvas.width=Math.max(1,Math.ceil(w*density));
  canvas.height=Math.max(1,Math.ceil(h*density));
  const ctx=canvas.getContext("2d");
  if(!ctx)return;
  const image=ctx.createImageData(canvas.width,canvas.height);
  for(let y=0;y<canvas.height;y++){
    const dy=((y+.5)/canvas.height-.5)*h;
    for(let x=0;x<canvas.width;x++){
      const dx=((x+.5)/canvas.width-.5)*w;
      const u=(dx*tx+dy*ty)/length+.5, v=2*(dx*nx+dy*ny)/thickness;
      if(Math.abs(v)>=1 || u<0 || u>1)continue;
      const along=turn*burst.cycles*u+burst.offset;
      const crest=burst.bend*Math.sin(along)+.05*Math.sin(2.7*along);
      const p=v-crest+(burst.echo ? burst.echo*.5 : 0);
      const tightness=burst.echo ? 24 : 6;
      const envelope=Math.exp(-tightness*p*p);
      const phase=burst.frequency*p;
      let shift=envelope*Math.sin(phase);
      let glow=envelope*(.12+.88*(.5+.5*Math.cos(phase))**7);
      if(burst.echo){
        const tail=p-burst.echo, echo=.72*Math.exp(-tightness*tail*tail);
        shift+=echo*Math.sin(burst.frequency*tail);
        glow+=echo*(.5+.5*Math.cos(burst.frequency*tail))**7;
      }
      const edge=(1-v*v)**2*(1-burst.breakup*(.5+.5*Math.sin(4*along+v))**2);
      const cross=.23*envelope*Math.cos(.5*phase+along);
      const i=(y*canvas.width+x)*4;
      image.data[i]=128+116*edge*(tx*shift+nx*cross);
      image.data[i+1]=128+116*edge*(ty*shift+ny*cross);
      image.data[i+2]=255*edge*glow;
      image.data[i+3]=255;
    }
  }
  ctx.putImageData(image,0,0);
  band.setAttribute("href",canvas.toDataURL());
  band.setAttribute("width",String(w));band.setAttribute("height",String(h));
  // Project the whole screen onto the travel direction so the strip starts and ends offscreen.
  return {w,h,travel:Math.abs(nx)*width+Math.abs(ny)*height+thickness+2};
}

export function SignalFilter({id}:{id:string}){
  return <svg width="0" height="0" aria-hidden="true" focusable="false" className="survey-filter">
    <defs><filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
      <feFlood floodColor="#808000" result="neutral"/>
      <feImage x="0" preserveAspectRatio="none" result="ripple"/>
      <feComposite in="ripple" in2="neutral" operator="over" result="offsets"/>
      <feDisplacementMap in="SourceGraphic" in2="offsets" xChannelSelector="R" yChannelSelector="G" result="distorted"/>
      <feColorMatrix in="ripple" type="matrix" values="0 0 0 0 .56  0 0 0 0 .90  0 0 0 0 1  0 0 .32 0 0" result="glow"/>
      <feMerge><feMergeNode in="distorted"/><feMergeNode in="glow"/></feMerge>
    </filter></defs>
  </svg>;
}

export function createSignalInterference(panel:HTMLElement){
  const filter=panel.querySelector("filter")!;
  const band=filter.querySelector("feImage")!;
  const warp=filter.querySelector("feDisplacementMap")!;
  panel.style.setProperty("--signal-filter",`url("#${filter.id}")`);
  let burst:Burst|undefined, strip:ReturnType<typeof paintStrip>;
  let lastWidth=0,lastHeight=0;
  return (now:number,width:number,height:number,enabled:boolean)=>{
    if(!enabled || width<=0 || height<=0){
      if(burst)panel.removeAttribute("data-interference");
      burst=undefined;
      return;
    }
    if(!burst || now>=burst.start+burst.duration){
      panel.removeAttribute("data-interference");
      const wait=burst ? range(2400,7800) : range(650,2200);
      burst=newBurst(now+wait);
      strip=undefined;
    }
    if(!strip || width!==lastWidth || height!==lastHeight){
      strip=paintStrip(band,burst,width,height);
      lastWidth=width;lastHeight=height;
    }
    if(now<burst.start || !strip)return;
    const phase=(now-burst.start)/burst.duration;
    const travel=(phase-.5)*strip.travel;
    band.setAttribute("x",((width-strip.w)/2+burst.nx*travel).toFixed(2));
    band.setAttribute("y",((height-strip.h)/2+burst.ny*travel).toFixed(2));
    const strength=Math.sin(Math.PI*phase)*burst.gain;
    warp.setAttribute("scale",(Math.min(24,width*.044)*strength).toFixed(2));
    const beat=phase*burst.shakeRate+burst.offset;
    const shake=1.65*strength*(Math.sin(beat)+.44*Math.sin(1.69*beat));
    const cross=.42*strength*Math.cos(1.17*beat);
    panel.style.setProperty("--signal-x",(-burst.ny*shake+burst.nx*cross).toFixed(2)+"px");
    panel.style.setProperty("--signal-y",(burst.nx*shake+burst.ny*cross).toFixed(2)+"px");
    if(!panel.hasAttribute("data-interference"))panel.setAttribute("data-interference","");
  };
}
