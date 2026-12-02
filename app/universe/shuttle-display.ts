import * as T from "three";
import { soundtrack } from "./soundtrack";
import { createSpaceAmbience } from "./space-ambience";
import { paintSignal, signalBurst } from "./shuttle-interference";

export function createShuttleDisplay(reduced:MediaQueryList,onMenuOpen:()=>void) {
  const canvas=document.createElement("canvas");
  canvas.width=1024; canvas.height=208;
  const ctx=canvas.getContext("2d")!;
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  const cover=new Image();
  let dirty=true, menu=false, index=0, lastDraw=0, elapsed=0;
  const rowHeight=canvas.height/2;
  const maxScroll=Math.max(0,soundtrack.length*rowHeight-canvas.height);
  let scrollTop=0;
  function openMenu(){
    if(!menu)onMenuOpen();
    scrollTop=Math.min(index*rowHeight,maxScroll);
    menu=true;dirty=true;
  }
  function scroll(delta:number){
    scrollTop=T.MathUtils.clamp(scrollTop+delta,0,maxScroll);dirty=true;
  }
  let burst:ReturnType<typeof signalBurst>|undefined,nextBurst=performance.now()+900+Math.random()*2500;
  let status:"idle"|"loading"|"playing"|"failed"="idle";
  cover.onload=()=>{dirty=true;};
  cover.src="/solar/soundtrack-cover.jpg";
  const audio=document.createElement("audio");
  audio.preload="none";
  const ambience=createSpaceAmbience();
  function state(value:typeof status){
    status=value;dirty=true;
    ambience?.setAudible(value!=="playing");
  }
  audio.onplaying=()=>state("playing");
  audio.onpause=()=>{if(audio.paused)state("idle");};
  audio.onended=()=>{if(audio.ended)choose((index+1)%soundtrack.length,true);};
  audio.onwaiting=()=>{if(!audio.paused)state("loading");};
  audio.onerror=()=>state("failed");
  function source(){audio.src=`https://music.163.com/song/media/outer/url?id=${soundtrack[index].id}.mp3`;}
  source();
  let request=0;
  function play(){
    const token=++request;
    if(audio.error)audio.load();
    state("loading");
    void audio.play().catch(()=>{if(token===request)state("failed");});
  }
  function toggle(){
    menu=false;
    if(status==="failed"){
      window.open(`https://music.163.com/song?id=${soundtrack[index].id}`,"_blank","noopener,noreferrer");
      dirty=true;
      return;
    }
    if(!audio.paused || status==="loading"){request++;audio.pause();state("idle");}
    else play();
  }
  function choose(i:number,resume=!audio.paused || status==="loading"){
    menu=false;dirty=true;
    if(index===i){if(resume && audio.paused)play();return;}
    request++;audio.pause();index=i;elapsed=0;source();state("idle");
    if(resume)play();
  }
  function press(u:number,v:number){
    if(u<.19){if(menu){menu=false;dirty=true;}else openMenu();}
    else if(u<.37)toggle();
    else if(menu)choose(T.MathUtils.clamp(Math.floor(((1-v)*canvas.height+scrollTop)/rowHeight),0,soundtrack.length-1),true);
    else openMenu();
  }
  function draw(now:number,dt:number){
    if(status==="playing")elapsed+=dt;
    if(burst && (reduced.matches || now-burst.start>=burst.duration)){
      burst=undefined;dirty=true;nextBurst=now+2800+Math.random()*6500;
    }
    if(!burst && !reduced.matches && now>=nextBurst)burst=signalBurst(now);
    if(!dirty && ((!burst && status!=="playing" && status!=="loading") || now-lastDraw<48))return;
    dirty=false;lastDraw=now;
    ctx.fillStyle="#071721";ctx.fillRect(0,0,1024,208);
    ctx.fillStyle="#102c35";ctx.fillRect(8,8,1008,192);
    if(cover.complete && cover.naturalWidth)ctx.drawImage(cover,16,16,176,176);
    ctx.fillStyle="#a9eff2";ctx.strokeStyle="#a9eff2";ctx.lineWidth=8;
    if(status==="loading"){
      ctx.beginPath();ctx.arc(290,104,26,now*.004,now*.004+4.6);ctx.stroke();
    }else if(status==="playing"){
      ctx.fillRect(266,73,14,62);ctx.fillRect(296,73,14,62);
    }else if(status==="failed"){
      ctx.font="bold 50px sans-serif";ctx.fillText("↗",264,123);
    }else{
      ctx.beginPath();ctx.moveTo(270,73);ctx.lineTo(317,104);ctx.lineTo(270,135);ctx.fill();
    }
    ctx.fillStyle="#54858e";ctx.fillRect(362,32,2,144);
    if(menu){
      ctx.font="bold 44px sans-serif";
      ctx.save();ctx.textBaseline="middle";
      soundtrack.forEach((song,i)=>{
        ctx.fillStyle=i===index?"#b3ffef":"#e5f4f6";
        ctx.fillText((i===index?"•  ":"    ")+song.title,390,(i+.5)*rowHeight-scrollTop,590);
        if(i>0){ctx.fillStyle="#41616a";ctx.fillRect(390,i*rowHeight-scrollTop,580,1);}
      });
      ctx.restore();
      if(maxScroll>0){
        const thumb=canvas.height*canvas.height/(canvas.height+maxScroll);
        ctx.fillStyle="#73abb5";ctx.fillRect(1008,scrollTop/maxScroll*(canvas.height-thumb),4,thumb);
      }
    }else{
      ctx.font="24px monospace";ctx.fillStyle="#9cd1d4";
      ctx.fillText(status==="failed"?"外链不可用 · 点 ↗ 去网易云":status==="loading"?"正在缓冲…":"ORBITAL RADIO",396,59);
      ctx.save();ctx.beginPath();ctx.rect(390,72,532,112);ctx.clip();
      ctx.font="bold 58px sans-serif";ctx.fillStyle="#edffff";
      const name=soundtrack[index].title, width=ctx.measureText(name).width+90;
      const offset=status==="playing"?elapsed*48%width:0;
      ctx.fillText(name,394-offset,147);
      if(status==="playing")ctx.fillText(name,394-offset+width,147);
      ctx.restore();
      ctx.beginPath();ctx.moveTo(941,96);ctx.lineTo(953,108);ctx.lineTo(965,96);ctx.lineWidth=4;ctx.stroke();
    }
    if(burst)paintSignal(ctx,burst,now,true);
    texture.needsUpdate=true;
  }
  function dispose(){
    request++;audio.onplaying=audio.onpause=audio.onended=audio.onwaiting=audio.onerror=null;
    ambience?.dispose();
    audio.pause();audio.removeAttribute("src");audio.load();cover.onload=null;texture.dispose();
  }
  return {texture,draw,press,toggle,openMenu,menuOpen:()=>menu,scroll,next:()=>choose((index+1)%soundtrack.length),
    closeMenu(){menu=false;dirty=true;},dispose};
}
