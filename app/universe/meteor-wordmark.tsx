"use client";

import { useEffect, useId, useRef } from "react";

// One pen stroke in reading order. Each exit stroke leads into the next letter.
const signature=[
  "M1 21 Q4 20 6 16 C10 7 18 7 16 14 C14 22 5 25 5 18 C5 12 12 8 17 10 L15 19 Q14 24 19 21",
  "Q23 18 25 10 L22 22 C25 17 31 7 35 10 C38 13 31 21 35 22 Q38 23 42 17",
  "C47 10 54 1 51 2 C47 2 43 14 41 22 C43 17 49 9 53 11 C56 14 50 17 45 17 C50 17 49 23 54 22 Q58 21 61 17",
  "C66 10 73 1 70 2 C66 2 62 14 60 22 C62 17 68 9 72 11 C75 14 69 17 64 17 C69 17 68 23 73 22 Q76 21 79 15",
  "C83 8 91 7 89 14 C87 22 78 25 78 18 C78 12 85 8 90 10 L88 19 Q87 24 92 21",
  "Q96 18 99 10 C98 14 93 22 98 22 Q103 22 108 10 C106 17 104 25 99 29 C94 33 94 27 100 24 Q110 20 115 15",
  "C119 8 127 7 125 14 C123 22 114 25 114 18 C114 12 121 8 126 10 L124 19 Q123 25 133 17"
].join(" ");
const writing=7500,hold=5000,fadeTime=6000;
const wordWidth=136,fadeWidth=80;
type Point={x:number;y:number};
const clamp=(x:number)=>Math.min(1,Math.max(0,x));
const smooth=(x:number)=>x*x*(3-2*x);
function arc(a:Point,b:Point,t:number,bend:number):Point{
  const dx=b.x-a.x,dy=b.y-a.y,offset=2*t*(1-t)*bend;
  return {x:a.x+dx*t-dy*offset,y:a.y+dy*t+dx*offset};
}

export function MeteorWordmark({active}:{active:boolean}){
  const ref=useRef<SVGSVGElement>(null);
  const gradientId=useId();
  useEffect(()=>{
    if(!active)return;
    const svg=ref.current!;
    const path=svg.querySelector<SVGPathElement>(".wordmark-ink path")!;
    const gradient=svg.querySelector("linearGradient")!;
    const meteor=svg.querySelector<SVGGElement>(".wordmark-meteor")!;
    const tip=meteor.querySelector("g")!;
    const tail=Array.from(meteor.querySelectorAll("line"));
    const motion=matchMedia("(prefers-reduced-motion: reduce)");
    let timer=0,frame=0;
    const length=path.getTotalLength();
    const rightEnd=path.getPointAtLength(length),leftEnd=path.getPointAtLength(0);

    function clear(){
      cancelAnimationFrame(frame);clearTimeout(timer);
      meteor.style.opacity="0";
      path.style.opacity="0";path.style.strokeDashoffset="-1";
      gradient.setAttribute("gradientTransform",`translate(${wordWidth})`);
    }
    function cycle(){
      const matrix=svg.getScreenCTM();
      if(!matrix)return;
      const local=matrix.inverse();
      const width=document.documentElement.clientWidth,height=window.innerHeight;
      const side=Math.floor(Math.random()*4),along=Math.random();
      const spawn=new DOMPoint(width*(.35+.60*Math.random()),height*(.15+.76*Math.random())).matrixTransform(local);
      const exit=new DOMPoint(side<2 ? (side===0 ? -32 : width+32) : width*along,
        side<2 ? height*along : (side===2 ? -32 : height+32)).matrixTransform(local);
      const entryBend=(Math.random()-.5)*.48,exitBend=(Math.random()-.5)*.48;
      const entry=1250,launch=entry+writing,exitTime=820;
      const fadeStart=launch+hold;
      gradient.setAttribute("gradientTransform",`translate(${wordWidth})`);
      const startTime=performance.now();
      function position(ms:number):Point{
        if(ms<entry)return arc(spawn,rightEnd,smooth(clamp(ms/entry)),entryBend);
        if(ms<=launch)return path.getPointAtLength(length*(1-(ms-entry)/writing));
        const t=clamp((ms-launch)/exitTime);
        return arc(leftEnd,exit,t*(.18+.82*t),exitBend);
      }
      function draw(now:number){
        const ms=now-startTime;
        const ink=clamp((ms-entry)/writing);
        path.style.strokeDashoffset=String(ink-1);
        path.style.opacity=ink>0 && ms<fadeStart+fadeTime ? "1" : "0";
        if(ms>=fadeStart){
          const edge=wordWidth-(wordWidth+fadeWidth)*clamp((ms-fadeStart)/fadeTime);
          gradient.setAttribute("gradientTransform",`translate(${edge})`);
        }
        if(ms<launch+exitTime){
          const approach=clamp(ms/entry),departure=clamp((ms-launch)/exitTime);
          const scale=(.16+.84*approach)*(1-.75*departure);
          meteor.style.opacity=String(clamp(ms/230)*(1-smooth(departure)));
          let head=position(ms);
          tip.setAttribute("transform",`translate(${head.x} ${head.y}) scale(${scale})`);
          tail.forEach((line,i)=>{
            const next=position(Math.max(0,ms-(i+1)*7));
            line.setAttribute("x1",String(head.x));line.setAttribute("y1",String(head.y));
            line.setAttribute("x2",String(next.x));line.setAttribute("y2",String(next.y));
            head=next;
          });
        }else meteor.style.opacity="0";
        if(ms<fadeStart+fadeTime)frame=requestAnimationFrame(draw);
        else timer=window.setTimeout(cycle,4500+Math.random()*4500);
      }
      frame=requestAnimationFrame(draw);
    }
    function restart(){
      clear();
      if(!motion.matches && !document.hidden)timer=window.setTimeout(cycle,300);
    }
    restart();
    motion.addEventListener("change",restart);
    document.addEventListener("visibilitychange",restart);
    window.addEventListener("resize",restart);
    return ()=>{
      clear();motion.removeEventListener("change",restart);
      document.removeEventListener("visibilitychange",restart);window.removeEventListener("resize",restart);
    };
  },[active]);
  return <svg ref={ref} className="atlas-wordmark" viewBox="0 0 136 32" role="img" aria-label="ankkaya"
    fill="none" strokeLinecap="round" strokeLinejoin="round">
    <defs><linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={fadeWidth} y2="0"
      gradientTransform={`translate(${wordWidth})`}>
      <stop stopColor="currentColor"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/>
    </linearGradient></defs>
    <g className="wordmark-ink" stroke={`url(#${gradientId})`} strokeWidth="2">
      <path d={signature} pathLength="1" strokeDasharray="1 1" strokeDashoffset="-1" opacity="0"/>
    </g>
    <g className="wordmark-meteor" opacity="0" aria-hidden="true">
      {Array.from({length:12},(_,i)=><line key={i} stroke={i<4 ? "#daf9ff" : "#86caff"}
        strokeWidth={1.85-i*.12} opacity={(1-i/12)**1.5*.8}/>)}
      <g><circle r="4.2" fill="#8be5ff" opacity=".22"/><circle r="1.8" fill="#fbffff"/></g>
    </g>
  </svg>;
}
