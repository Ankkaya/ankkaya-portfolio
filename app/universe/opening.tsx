"use client";

import { useEffect, useRef, useState } from "react";

const stages=new Set(["launch-ascent","launch-ground","launch-cloud-sky","launch-high-sky","launch-edge-sky","launch-clouds","launch-ink"]);

export function Opening({leaving,progress,onFinish}:{leaving:boolean;progress:number;onFinish:()=>void}){
  const speedLayer=useRef<HTMLDivElement>(null);
  const opening=useRef<HTMLDivElement>(null);
  const [flightEnded,setFlightEnded]=useState(false);
  const exiting=leaving && flightEnded;
  const speed=useRef(1);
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
      ],{duration:720+Math.random()*1050,delay:initial ? -Math.random()*700 : Math.random()*180});
      animation.playbackRate=speed.current;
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
    speed.current=exiting ? 2.4 : leaving ? 1.65 : 1;
    for(const animation of speedLayer.current?.getAnimations({subtree:true})??[]){
      animation.updatePlaybackRate(speed.current);
    }
  },[exiting,leaving]);
  useEffect(()=>{
    if(!leaving || flightEnded)return;
    for(const animation of opening.current?.getAnimations({subtree:true})??[]){
      if(animation instanceof CSSAnimation && stages.has(animation.animationName)){
        animation.updatePlaybackRate(2.5);
      }
    }
  },[leaving,flightEnded]);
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
  return <div ref={opening} className="atlas-opening" data-leaving={exiting || undefined}
    data-cruising={flightEnded || undefined} inert={exiting}
    role="dialog" aria-modal={!exiting} aria-label="飞船发射，正在加载宇宙场景"
    onAnimationEnd={event=>{
      if(event.animationName==="launch-ascent")setFlightEnded(true);
      if(event.target===event.currentTarget && event.animationName==="opening-dissolve")onFinish();
    }}>
    <div className="launch-atmosphere" aria-hidden="true">
      <div className="launch-cloud-sky"/>
      <div className="launch-high-sky"/>
      <div className="launch-edge-sky"/>
      <div className="launch-clouds"/>
    </div>
    <svg className="launch-site" viewBox="0 0 460 130" aria-hidden="true">
      <path d="M0 119H460M55 119V30H74V119M64 30V12M55 30l19 22-19 22 19 22-19 23M74 30 55 52l19 22-19 22 19 23M74 49h20v4H74m0 26h20v4H74M190 119v-7h80v7m-67-7v-6h54v6M321 119V101h42v18m-30 0v-9h12v9m32 0v-12h27v12"/>
    </svg>
    <div ref={speedLayer} className="launch-speed" aria-hidden="true">
      {Array.from({length:12},(_,index)=><i key={index}/>)}
    </div>
    <div className="launch-path" aria-hidden="true">
      <div className="launch-bob"><div className="launch-ship">
        <svg viewBox="0 0 36 108">
          <path d="M18 2v12l-3 6v5l-3 5v11h12V30l-3-5v-5l-3-6M12 41v54h12V41m-12 9h12M12 71c-2-6-6-6-8 0v24h8m12-24c2-6 6-6 8 0v24h-8M4 71h8m12 0h8M5 95l-2 5h8l-1-5m16 0-1 5h8l-2-5m-15-5-2 5h8l-2-5"/>
        </svg>
        <i className="launch-flame"/>
      </div></div>
    </div>
    <div className="launch-progress" role="progressbar" aria-label="场景加载进度"
      aria-valuenow={leaving ? 100 : progress}>{leaving ? 100 : progress}%</div>
  </div>;
}
