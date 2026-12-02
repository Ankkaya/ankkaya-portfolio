"use client";

import { useLayoutEffect, useRef } from "react";
import { paintSignal, signalBurst } from "./shuttle-interference";

function staticPattern(ctx:CanvasRenderingContext2D){
  const tile=document.createElement("canvas");
  tile.width=128;tile.height=64;
  const noise=tile.getContext("2d");
  if(!noise)return null;
  const pixels=noise.createImageData(tile.width,tile.height);
  for(let i=0;i<pixels.data.length;i+=4){
    const value=Math.random()*235;
    pixels.data[i]=value*.81;pixels.data[i+1]=value*.94;pixels.data[i+2]=value;pixels.data[i+3]=255;
  }
  noise.putImageData(pixels,0,0);
  return ctx.createPattern(tile,"repeat");
}

export function ShuttleSignal({closing,onFinish}:{closing:boolean;onFinish:(closing:boolean)=>void}){
  const ref=useRef<HTMLCanvasElement>(null);
  const playhead=useRef(0);
  const recording=useRef<{burst:ReturnType<typeof signalBurst>;noise:CanvasPattern|null}|null>(null);
  useLayoutEffect(()=>{
    const canvas=ref.current!,ctx=canvas.getContext("2d");
    const motion=matchMedia("(prefers-reduced-motion: reduce)");
    const duration=1550;
    if(!ctx || motion.matches){playhead.current=closing?0:duration;onFinish(closing);return;}
    canvas.width=Math.max(1,Math.min(1440,canvas.clientWidth));
    canvas.height=Math.max(1,canvas.clientHeight);
    if(!recording.current){
      recording.current={burst:{...signalBurst(0),duration},noise:staticPattern(ctx)};
    }
    const {burst,noise}=recording.current;
    const footer=canvas.parentElement!;
    const from=playhead.current,start=performance.now();
    let frame=0;
    function draw(now:number){
      const elapsed=Math.min(burst.duration,Math.max(0,from+(closing?-1:1)*(now-start)));
      playhead.current=elapsed;
      ctx!.clearRect(0,0,canvas.width,canvas.height);
      if(motion.matches || (closing ? elapsed===0 : elapsed===burst.duration)){onFinish(closing);return;}
      const t=elapsed/burst.duration;
      const lock=Math.min(1,Math.max(0,(t-.12)/.88));
      const clarity=lock*lock*(3-2*lock);
      const weakness=1-clarity;
      const tick=Math.floor(elapsed/50);
      footer.style.setProperty("--clarity",clarity.toFixed(3));
      footer.style.setProperty("--drift",Math.round(6*weakness*Math.sin(tick*2.3+burst.seed))+"px");
      if(noise){
        const x=(tick*37)%128,y=(tick*17)%64;
        ctx!.save();
        ctx!.translate(-x,-y);ctx!.fillStyle=noise;ctx!.globalAlpha=.63*weakness*Math.min(1,t/.12);
        ctx!.fillRect(x,y,canvas.width,canvas.height);
        ctx!.restore();
      }
      paintSignal(ctx!,burst,elapsed,false);
      frame=requestAnimationFrame(draw);
    }
    draw(start);
    return ()=>cancelAnimationFrame(frame);
  },[onFinish,closing]);
  return <canvas ref={ref} className="shuttle-signal" aria-hidden="true"/>;
}
