"use client";

import { useEffect } from "react";
import { OpeningStars } from "./opening-stars";

export function Opening({leaving,onFinish}:{leaving:boolean;onFinish:()=>void}){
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
  return <div className="atlas-opening" data-leaving={leaving || undefined} inert={leaving}
    role="dialog" aria-modal={!leaving} aria-label="穿越星群"
    onAnimationEnd={event=>{
      if(event.target===event.currentTarget && event.animationName==="opening-dissolve")onFinish();
    }}>
    <OpeningStars/>
    <button type="button" onClick={onFinish}>跳过开场</button>
  </div>;
}
