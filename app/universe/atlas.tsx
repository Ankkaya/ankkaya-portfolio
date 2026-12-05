"use client";

import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { mountSolar, type Playback, type Survey } from "./atlas-scene";
import { bodies, dayMs } from "./orbits";
import { attachMeteorTrail } from "./meteor-trail";
import { createReportProjection, type PrepareReport } from "./report-projection";
import { SignalFilter } from "./report-interference";
import { Opening, type StartOpeningRoll } from "./opening";
import { MeteorWordmark } from "./meteor-wordmark";
import { ShuttleSignal } from "./shuttle-signal";
import { AtlasPicker } from "./atlas-picker";
import { ProfileSocials } from "./profile-socials";
import { ProjectReport } from "./project-report";
import "./atlas.css";

const daySeconds = dayMs / 1000;
const yearSeconds = 365.25 * daySeconds;
const timeRates = [
  [1, "实时"], [3600, "1 小时/秒"], [daySeconds, "1 天/秒"], [10 * daySeconds, "10 天/秒"],
  [yearSeconds / 12, "1 个月/秒"], [yearSeconds / 2, "半年/秒"], [yearSeconds, "1 年/秒"],
] as const;
const speedOptions=timeRates.map(([speed,label])=>[speed,`${speed.toLocaleString("en-US")}× · ${label}`] as const);
const targetOptions=[[-1,"太阳系全景"],[8,"太阳"],...bodies.map(([name],i)=>[i,name] as const)] as const;

export default function Atlas() {
  const host = useRef<HTMLDivElement>(null);
  const meteor = useRef<SVGSVGElement>(null);
  const filterId=useId();
  const closeSurvey = useRef<(()=>void)|null>(null);
  const restoreReport = useRef<(()=>void)|null>(null);
  const [reports,setReports]=useState<Extract<Survey,{phase:"report"}>[]>([]);
  const [mode, setMode] = useState<Playback>({ speed: daySeconds, paused: false, tracks: false, focus: -1, reset: 0 });
  const [aboard,setAboard]=useState(false);
  const [controlsPhase,setControlsPhase]=useState<"hidden"|"tuning"|"visible"|"closing">("hidden");
  const closing=controlsPhase==="closing";
  const readout=useRef<HTMLDivElement>(null);
  const previousTop=useRef<number|null>(null);
  const finishSignal=useCallback((reversed:boolean)=>{
    if(reversed)previousTop.current=readout.current?.getBoundingClientRect().top??null;
    setControlsPhase(reversed?"hidden":"visible");
  },[]);
  const controlsHidden=controlsPhase==="hidden";
  useLayoutEffect(()=>{
    const top=previousTop.current,element=readout.current;
    previousTop.current=null;
    if(!controlsHidden || top===null || !element || matchMedia("(prefers-reduced-motion: reduce)").matches)return;
    const delta=top-element.getBoundingClientRect().top;
    const motion=element.animate([{transform:`translateY(${delta}px)`},{transform:"translateY(0)"}],
      {duration:420,easing:"cubic-bezier(.32,0,.22,1)"});
    return ()=>motion.cancel();
  },[controlsHidden]);
  const [clock, setClock] = useState("");
  const [status, setStatus] = useState("");
  const [opening,setOpening]=useState<"loading"|"launching"|"done">("loading");
  const [openingProgress,setOpeningProgress]=useState(0);
  const finishOpening=useCallback(()=>setOpening("done"),[]);
  const openingRoll=useRef<StartOpeningRoll|null>(null);
  const startOpeningRoll=useCallback<StartOpeningRoll>((image,show,finish)=>{
    if(openingRoll.current)return openingRoll.current(image,show,finish);
    finish();
    return ()=>{};
  },[]);
  const live = useRef(mode);
  useEffect(() => { live.current = mode; }, [mode]);
  useEffect(() => {
    const field = host.current, streak = meteor.current;
    if (!field || !streak) return;
    return attachMeteorTrail(field, streak);
  }, []);
  useEffect(() => {
    let active = true, dispose: (() => void) | undefined;
    if (!host.current) return;
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const prepareReport:PrepareReport = (id,camera,source) => {
      const field=host.current?.parentElement;
      const canvas=field?.querySelector<HTMLCanvasElement>(`canvas[data-report="${id}"]`);
      const panel=field?.querySelector<HTMLElement>(`aside[data-report="${id}"]`);
      if(canvas && panel && host.current)
        return createReportProjection(canvas,panel,host.current,reducedMotion,camera,source);
    };
    try {
      performance.mark("atlas:scene-module-ready");
      if (reducedMotion.matches) setMode(m => ({...m, paused:true}));
      const scene = mountSolar(host.current, () => live.current, setClock, message => { if (active) setStatus(message); },
        value => {
          if(value?.phase==="report")setReports(previous=>[...previous,value]);
        },prepareReport,id=>setReports(previous=>previous.filter(item=>item.id!==id)),
        ()=>{if(active)setOpening(current=>current==="loading" ? "launching" : current);},setAboard,
        ()=>{if(active)setControlsPhase(phase=>phase==="visible"?phase:"tuning");},
        ()=>{
          if(!active)return;
          setControlsPhase(phase=>phase==="hidden"?phase:"closing");
        },percent=>{if(active)setOpeningProgress(percent);});
      dispose = scene.dispose;
      openingRoll.current = scene.rollOpening;
      closeSurvey.current = scene.closeSurvey;
      restoreReport.current = scene.restoreReport;
    } catch {
      setStatus("无法启动三维视图，请检查浏览器的硬件加速设置。");
      setOpening("done");
    }
    return () => { active = false; dispose?.(); openingRoll.current=null;closeSurvey.current=null;restoreReport.current=null; };
  }, [finishOpening]);
  return <main className="universe atlas solar-atlas">
    {opening!=="done" && <Opening launching={opening==="launching"} progress={openingProgress} onRoll={startOpeningRoll} onFinish={finishOpening}/>}
    <header className="universe-head" inert={opening!=="done"}>
      <MeteorWordmark active={opening==="done"}/>
    </header>
    <section className="atlas-field" data-aboard={aboard || undefined} inert={opening!=="done"}>
      <div className="atlas-canvas" ref={host} tabIndex={0} role="region" aria-label="太阳系三维视图，长按前进，拖动旋转，点击天体或按回车探测。点击航天飞机或按 M 召它飞近。点击机载屏幕的曲名或按回车打开歌单和底部控制栏。在屏幕上滚动或拖动歌单，点击歌曲播放。空格播放或暂停，右方向键换曲，Esc 返回。">
        <svg className="atlas-meteor" ref={meteor} aria-hidden="true" fill="none" strokeLinecap="round">
          {Array.from({ length: 8 }, (_, i) => (
            <path key={i} stroke={i < 4 ? "#a9d0ff" : "#e7f6ff"}
              strokeOpacity={0.08 + i * 0.047} strokeWidth={0.65 + i * 0.14} />
          ))}
          <circle r="1.7" fill="#fff" />
        </svg>
      </div>
      {reports.map(report=><Fragment key={report.id}>
        <canvas className="survey-projection" data-report={report.id} aria-hidden="true"/>
        <div className="survey-area"><div className="survey-overlay">
          <aside className="survey-card" data-report={report.id} data-profile={report.kind==="profile" || undefined} data-project={report.kind==="project" || undefined} aria-label={report.name+({project:"开源项目",profile:"个人介绍",planet:"探测报告"}[report.kind])} aria-live="polite">
            <button className="survey-recall" aria-label="回到投影初始视角"
              onClick={()=>{restoreReport.current?.();host.current?.focus({preventScroll:true});}}/>
            <SignalFilter id={filterId+"-"+report.id}/>
            <div className="survey-display">
              <header>
                {report.kind==="project" ? <h2>VideoTracker</h2> : <span>{report.kind==="profile" ? "Ankkaya李奥飞" : "探测船投影"}</span>}
                <button aria-label="关闭探测报告" onClick={()=>{closeSurvey.current?.();host.current?.focus({preventScroll:true});}}>×</button>
              </header>
              {report.kind==="project" ? <ProjectReport/> : <>
                {report.kind==="profile" ? <><p>{report.intro}</p><h2>技术栈</h2></> : <h2>{report.name}</h2>}
                <dl>{report.rows.map(([key,value])=><div key={key}><dt>{key}{report.kind==="profile" && "："}</dt><dd>{value}</dd></div>)}</dl>
                {report.kind==="profile" ? <ProfileSocials/> : <p>模拟采样时间 · UTC <time dateTime={report.utc.replace(" ","T")+"Z"}>{report.utc}</time></p>}
              </>}
            </div>
          </aside>
        </div></div>
      </Fragment>)}
      {status && <p className="atlas-status" role="status">{status}</p>}
      <div className="atlas-readout" ref={readout}>
        <span>模拟时间 · UTC</span><strong>{clock || "—"}</strong>
      </div>
    </section>
    {!controlsHidden && <footer className="atlas-controls" data-closing={closing || undefined}
      data-tuning={controlsPhase!=="visible" || undefined} inert={opening!=="done" || controlsPhase!=="visible"}>
      <ShuttleSignal closing={closing} onFinish={finishSignal}/>
      <AtlasPicker label="观测目标" value={mode.focus} options={targetOptions}
        onChange={focus=>setMode(previous=>({...previous,focus}))}>
        <svg className="atlas-control-glyph" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5"/>
          <circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none"/>
        </svg>
        <span className="atlas-picker-value">{targetOptions.find(([id])=>id===mode.focus)?.[1]}</span>
      </AtlasPicker>
      <button type="button" className="atlas-playback" data-paused={mode.paused || undefined}
        aria-label={mode.paused?"继续模拟":"暂停模拟"} title={mode.paused?"继续模拟":"暂停模拟"}
        onClick={()=>setMode(previous=>({...previous,paused:!previous.paused}))}>
        <svg key={mode.paused?"play":"pause"} className="atlas-time-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          {mode.paused ? <path d="M6 3.5 21 12 6 20.5Z"/> :
            <><rect x="5" y="4" width="5" height="16" rx=".7"/><rect x="14" y="4" width="5" height="16" rx=".7"/></>}
        </svg>
      </button>
      <AtlasPicker label="时间倍率" value={mode.speed} options={speedOptions}
        onChange={speed=>setMode(previous=>({...previous,speed}))}>
        <svg key={mode.speed} className="atlas-time-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18.8 7a8.5 8.5 0 1 0 0 10M11.5 6.5V12l3.3-1.8M16.5 10l2 2-2 2M20.5 10l2 2-2 2"/>
        </svg>
        <b className="atlas-picker-value">{mode.speed.toLocaleString("en-US")}×</b>
      </AtlasPicker>
      <button type="button" className="atlas-icon-key" aria-label="显示轨道" aria-pressed={mode.tracks}
        title={mode.tracks?"隐藏轨道":"显示轨道"} onClick={()=>setMode(previous=>({...previous,tracks:!previous.tracks}))}>
        <svg className="atlas-control-glyph" viewBox="0 0 24 24" aria-hidden="true">
          {mode.tracks ? <path fill="currentColor" stroke="none" d="M2 19.5Q8.2 10 20 6v2.6Q8.4 11.2 2 19.5Z"/> :
            <g>
              <path d="m3.2 18 1.4-1.4" strokeWidth="1" opacity=".55"/>
              <path d="m7.5 14.3 2.3-1.6" strokeWidth="1.4" opacity=".76"/>
              <path d="M13 10.8q1.5-.9 3.2-1.6" strokeWidth="1.8"/>
            </g>}
          <circle cx="20" cy="7.3" r="2.6" fill="currentColor" stroke="none"/>
        </svg>
      </button>
      <button className="atlas-icon-key" aria-label="回到现在" title="回到现在"
        onClick={() => setMode(previous=>({...previous,reset:previous.reset+1}))}>
        <svg className="atlas-control-glyph" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3.5 8a9.2 9.2 0 1 1-.7 5M3.5 3.5V8H8M12 6.5V12l4.5 2.7"/>
        </svg>
      </button>
      <details><summary className="atlas-icon-key" aria-label="贴图与坐标" title="贴图与坐标">
        <svg className="atlas-control-glyph" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9.2"/>
          <path d="M12 2.8c5 4.8 5 13.6 0 18.4M3 11c4.3 2 11.8 2.6 18 .2"/>
          <circle cx="15" cy="7.8" r="1.8" fill="currentColor" stroke="none"/>
        </svg>
      </summary><p>星体贴图来自 <a href="https://www.solarsystemscope.com/textures/">Solar System Scope</a>（<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>）。背景采用 <a href="https://svs.gsfc.nasa.gov/4851/">NASA/Goddard SVS 全天星图</a>，按 J2000 赤道坐标转换到黄道坐标。公转基于 <a href="https://ssd.jpl.nasa.gov/planets/approx_pos.html">JPL 近似轨道根数</a>；自转采用平均恒星周期。
        <br/><br/>木星、天王星和海王星的环带位置参考<a href="https://pds-rings.seti.org/">行星环与卫星数据中心</a>。为便于观察，画面提高了暗环的亮度，适度加宽了窄环。海王星环弧的位置为示意。
        <br/><br/><a href="https://science.nasa.gov/photojournal/the-seven-sisters/">昴星团</a>影像来自 NASA、JPL 和 Space Science Institute。
        <a href="https://esahubble.org/images/heic0601a/">猎户座星云</a>影像来自 NASA、ESA、M. Robberto 和 Hubble Orion Treasury Project Team。
        <a href="https://esahubble.org/images/heic1112f/">仙女座星系</a>影像来自 ESA/Hubble 和 Digitized Sky Survey 2，鸣谢 Davide De Martin。
        <a href="https://esahubble.org/images/heic0506a/">涡状星系</a>影像来自 NASA、ESA、S. Beckwith 和 Hubble Heritage Team。
        <a href="https://www.eso.org/public/images/eso1612a/">天炉座星系团</a>影像来自 ESO，鸣谢 Aniello Grado 和 Luca Limatola。
      </p></details>
    </footer>}</main>;
}
