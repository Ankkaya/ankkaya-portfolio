"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { planets } from "./planets";

export default function Observatory() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [scale, setScale] = useState(1);
  const [ready, setReady] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const settings = useRef({ paused, scale });
  useEffect(() => { settings.current = { paused, scale }; }, [paused, scale]);
  const initialized = useRef(false);
  useEffect(() => {
    let active = true;
    let dispose: (() => void) | undefined;
    import("./scene").then(({ renderPlanet }) => {
      if (active && host.current) {
        if (!initialized.current) {
          setPaused(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
          initialized.current = true;
        }
        dispose = renderPlanet(host.current, index, settings, setScale);
        setReady(true);
      }
    }).catch(() => { if (active) setReady(false); });
    return () => { active = false; dispose?.(); };
  }, [index]);
  const planet = planets[index];
  return <main className="universe">
    <header className="universe-head"><Link href="/universe">银河系</Link><span>行星观测室</span></header>
    <div className="orbit-stage">
      <section className="planet-info" aria-live="polite">
        <p className="planet-class">{planet.cn} <i /> {planet.type}</p>
        <h1>{planet.name}</h1>
        <p className="planet-note">{planet.note}</p>
        <dl><div><dt>平均日距</dt><dd>{planet.distance} <small>AU</small></dd></div><div><dt>公转周期</dt><dd>{planet.period} <small>年</small></dd></div></dl>
      </section>
      <div className="planet-view" ref={host} tabIndex={0} role="img" aria-label={planet.cn + "三维视图，可使用方向键旋转"}>
        {!ready && <div className="planet-fallback" style={{backgroundColor:planet.color, transform:"scale("+scale+")"}} />}
      </div>
    </div>
    <footer className="orbit-footer"><nav aria-label="选择观测行星">
      {planets.map((item, i) => <button key={item.name} aria-pressed={i === index} onClick={() => {setIndex(i); setScale(1);}}>
        <i style={{backgroundColor:item.color}} />{item.cn}</button>)}
    </nav><div className="orbit-tools">
      <span>{ready ? "拖动旋转" : "静态视图"}</span>
      <button aria-label="缩小" disabled={scale <= .7} onClick={() => setScale(v=>Math.max(.7,v-.15))}>−</button>
      <button aria-label="放大" disabled={scale >= 1.6} onClick={() => setScale(v=>Math.min(1.6,v+.15))}>＋</button>
      <button disabled={!ready} onClick={()=>setPaused(!paused)}>{paused ? "继续自转" : "暂停自转"}</button>
    </div></footer>
  </main>;
}
