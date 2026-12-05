"use client";

import { useEffect, useRef, useState } from "react";

// Serialize just the frozen vector scenery. This preserves the actual sky, clouds
// and launch pad even when a warm cache ends the ascent during daylight.
async function captureAtmosphere(sky:SVGSVGElement, site:SVGSVGElement) {
  const frame = sky.getBoundingClientRect();
  const image = sky.cloneNode(true) as SVGSVGElement;
  image.setAttribute("width", String(frame.width));
  image.setAttribute("height", String(frame.height));
  Array.from(sky.children).forEach((layer,index)=>{
    if (!layer.hasAttribute("class")) return;
    const style = getComputedStyle(layer);
    const copy = image.children[index];
    copy.setAttribute("opacity", style.opacity);
    if (style.transform !== "none") copy.setAttribute("transform", style.transform);
  });
  const pad = site.cloneNode(true) as SVGSVGElement;
  const bounds = site.getBoundingClientRect();
  const ink = getComputedStyle(site);
  for (const [key,value] of Object.entries({
    x:bounds.left-frame.left, y:bounds.top-frame.top, width:bounds.width, height:bounds.height,
    opacity:ink.opacity, fill:ink.fill, stroke:ink.stroke, "stroke-width":ink.strokeWidth,
    "stroke-linecap":ink.strokeLinecap, "stroke-linejoin":ink.strokeLinejoin
  })) pad.setAttribute(key,String(value));
  image.appendChild(pad);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(image)],{type:"image/svg+xml"}));
  try {
    const texture = new Image();
    texture.src = url;
    await texture.decode();
    return texture;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export type StartOpeningRoll = (sky:HTMLImageElement, show:()=>void, finish:()=>void)=>()=>void;

export function Opening({launching,progress,onRoll,onFinish}:{
  launching:boolean;progress:number;onRoll:StartOpeningRoll;onFinish:()=>void
}){
  const overlay=useRef<HTMLDivElement>(null);
  const sky=useRef<SVGSVGElement>(null);
  const pad=useRef<SVGSVGElement>(null);
  const frozenSky=useRef<Promise<HTMLImageElement|null>|null>(null);
  const speedLayer=useRef<HTMLDivElement>(null);
  const [flightEnded,setFlightEnded]=useState(false);
  const [rocketGone,setRocketGone]=useState(false);
  useEffect(()=>{
    if(launching && sky.current && pad.current)
      frozenSky.current=captureAtmosphere(sky.current,pad.current).catch(()=>null);
  },[launching]);
  useEffect(()=>{
    if(!rocketGone)return;
    let active=true, cancel:(()=>void)|undefined;
    void Promise.resolve(frozenSky.current).then(image=>{
      if(!active)return;
      if(!image){onFinish();return;}
      cancel=onRoll(image,()=>overlay.current?.setAttribute("data-rolling",""),onFinish);
    });
    return ()=>{active=false;cancel?.();};
  },[rocketGone,onRoll,onFinish]);
  useEffect(()=>{
    if(!speedLayer.current || matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const animations=new Map<Element,Animation>();
    function run(line:HTMLElement,initial=false){
      const length=6+Math.random()*18;
      const opacity=.18+Math.random()*.34;
      line.style.left=`${2+Math.random()*96}%`;
      line.style.height=`${length}dvh`;
      const animation=line.animate([
        {transform:`translateY(-${length}dvh)`,opacity:0,offset:0},
        {opacity,offset:.2},
        {opacity,offset:.78},
        {transform:"translateY(105dvh)",opacity:0,offset:1}
      ],{duration:440+Math.random()*620,delay:initial ? -Math.random()*440 : Math.random()*100});
      animation.onfinish=()=>run(line);
      animations.set(line,animation);
    }
    for(const line of speedLayer.current.querySelectorAll("i"))run(line,true);
    return ()=>{
      for(const animation of animations.values()){
        animation.onfinish=null;
        animation.cancel();
      }
    };
  },[]);
  useEffect(()=>{
    const motion=matchMedia("(prefers-reduced-motion: reduce)");
    function skip(event:KeyboardEvent){if(event.key==="Escape")onFinish();}
    function motionChanged(){if(motion.matches)onFinish();}
    window.addEventListener("keydown",skip);motion.addEventListener("change",motionChanged);
    if(motion.matches)onFinish();
    return ()=>{
      window.removeEventListener("keydown",skip);motion.removeEventListener("change",motionChanged);
    };
  },[onFinish]);
  return <div ref={overlay} className="atlas-opening" data-cruising={flightEnded || undefined} data-launching={launching || undefined}
    role="dialog" aria-modal="true" aria-label="飞船发射，正在加载宇宙场景">
    <svg ref={sky} className="launch-atmosphere" width="100%" height="100%" aria-hidden="true">
      <defs>
        <linearGradient id="launch-daylight" x2="0" y2="1"><stop stopColor="#fbfdff"/><stop offset="1" stopColor="#acd9f7"/></linearGradient>
        <linearGradient id="launch-cloudlight" x2="0" y2="1"><stop stopColor="#5aadeb"/><stop offset="1" stopColor="#d9efff"/></linearGradient>
        <linearGradient id="launch-highlight" x2="0" y2="1"><stop stopColor="#184ba2"/><stop offset="1" stopColor="#72b9f6"/></linearGradient>
        <linearGradient id="launch-edgelight" x2="0" y2="1"><stop offset=".08" stopColor="#050d29"/><stop offset=".67" stopColor="#101f53"/><stop offset="1" stopColor="#2c6db2"/></linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#launch-daylight)"/>
      <rect width="100%" height="100%" fill="url(#launch-cloudlight)" className="launch-cloud-sky"/>
      <rect width="100%" height="100%" fill="url(#launch-highlight)" className="launch-high-sky"/>
      <rect width="100%" height="100%" fill="url(#launch-edgelight)" className="launch-edge-sky"/>
      <g className="launch-clouds launch-clouds-far" fill="#e9f7ffae">
      <svg viewBox="0 0 400 760" width="100%" height="100%" preserveAspectRatio="none">
        <path d="M0 308c20-1 35 13 38 29 21-3 42 9 51 29H0Zm400 112c-22-4-43 12-49 31-21-2-43 13-50 34h99Z"/>
      </svg></g>
      <g className="launch-clouds launch-clouds-near" fill="#f3fbffe0">
      <svg viewBox="0 0 400 760" width="100%" height="100%" preserveAspectRatio="none">
        <path d="M0 480c29-7 49 11 55 32 26-6 54 10 65 36H0Zm400 54c-27-7-53 8-61 30-31-7-60 13-71 39h132ZM0 640c19-15 51-13 66 8 24-11 57 1 69 26 33-5 65 13 76 38H0Zm400 0c-27-12-57 3-69 29-28-11-61 8-70 34h139Z"/>
      </svg></g>
    </svg>
    <svg ref={pad} className="launch-site" viewBox="0 0 460 130" aria-hidden="true">
      <path d="M0 119H460M55 119V30H74V119M64 30V12M55 30l19 22-19 22 19 22-19 23M74 30 55 52l19 22-19 22 19 23M74 49h20v4H74m0 26h20v4H74M190 119v-7h80v7m-67-7v-6h54v6M321 119V101h42v18m-30 0v-9h12v9m32 0v-12h27v12"/>
    </svg>
    <div ref={speedLayer} className="launch-speed" aria-hidden="true">
      {Array.from({length:12},(_,index)=><i key={index}/>)}
    </div>
    <div className="launch-path" aria-hidden="true" onAnimationEnd={event=>{
      if(event.animationName==="launch-ascent")setFlightEnded(true);
    }}>
      <div className="launch-bob"><div className="launch-ship" onAnimationEnd={event=>{
        if(event.target===event.currentTarget && event.animationName==="launch-final-burst")setRocketGone(true);
      }}>
        <svg viewBox="0 0 36 108">
          <path d="M18 2v12l-3 6v5l-3 5v11h12V30l-3-5v-5l-3-6M12 41v54h12V41m-12 9h12M12 71c-2-6-6-6-8 0v24h8m12-24c2-6 6-6 8 0v24h-8M4 71h8m12 0h8M5 95l-2 5h8l-1-5m16 0-1 5h8l-2-5m-15-5-2 5h8l-2-5"/>
        </svg>
        <i className="launch-flame"/>
      </div></div>
    </div>
    <div className="launch-progress" role="progressbar" aria-label="场景加载进度"
      aria-valuenow={launching ? 100 : progress}>{launching ? 100 : progress}%</div>
  </div>;
}
