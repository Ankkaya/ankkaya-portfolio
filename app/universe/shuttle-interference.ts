export function signalBurst(now:number){
  return {start:now,duration:400+Math.random()*300,direction:Math.random()<.5?-1:1,
    offset:Math.random(),seed:Math.random()*200,spread:.035+.05*Math.random()};
}

// Draw a traveling band of horizontal tears. Only an actual screen has pixels to displace.
export function paintSignal(ctx:CanvasRenderingContext2D,burst:ReturnType<typeof signalBurst>,now:number,displace:boolean){
  const {width,height}=ctx.canvas,t=Math.min(1,Math.max(0,(now-burst.start)/burst.duration));
  const envelope=Math.sin(Math.PI*t),step=Math.floor((now-burst.start)/42);
  ctx.save();
  for(let i=0;i<4;i++){
    const y=Math.floor(height*((2+burst.offset+burst.direction*t*.85+i*.29)%1));
    const band=Math.min(height-y,Math.max(1,Math.round(height*burst.spread/(1+i*.3))));
    const wave=Math.sin(burst.seed+step*1.7+i*2.1);
    if(displace){
      const shift=Math.round(width*.024*wave*envelope);
      ctx.drawImage(ctx.canvas,0,y,width,band,shift,y,width,band);
    }
    ctx.globalAlpha=envelope*(displace?.17:.35);
    ctx.fillStyle=i%2?"#9df3ff":"#9b91d1";
    ctx.fillRect(0,y,width,band);
    for(let j=0;j<14;j++){
      const noise=Math.sin(burst.seed+i*32+j*7+step)*43758.5453;
      const x=(noise-Math.floor(noise))*width;
      ctx.fillRect(x,y+j%band,width*(.009+.11*Math.abs(Math.sin(x))),1);
    }
  }
  ctx.restore();
}
