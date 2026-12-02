type Sample = { x: number; y: number; distance: number; time: number };

const tailLength = 155;
const idleDelay = 250;
function smoothstep(t: number) { return t * t * (3 - 2 * t); }

function trace(samples: Sample[]) {
  const first = samples[0], tip = samples[samples.length - 1];
  let curve = `M ${first.x} ${first.y}`;
  for (let i = 1; i < samples.length - 1; i++) {
    const a = samples[i], b = samples[i + 1];
    curve += ` Q ${a.x} ${a.y} ${(a.x + b.x) / 2} ${(a.y + b.y) / 2}`;
  }
  return curve + ` L ${tip.x} ${tip.y}`;
}

export function attachMeteorTrail(field: HTMLElement, svg: SVGSVGElement) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const strokes = Array.from(svg.querySelectorAll("path"));
  const head = svg.querySelector("circle")!;
  const samples: Sample[] = [];
  let idleTimer = 0, frame = 0;
  let releasing = false;
  let afterglow: SVGSVGElement | undefined;

  function setCurve(curve: string) {
    for (const stroke of strokes) stroke.setAttribute("d", curve);
    return strokes[0].getTotalLength();
  }

  function paint(x: number, y: number, distance: number, total: number) {
    head.setAttribute("cx", String(x));
    head.setAttribute("cy", String(y));
    strokes.forEach((stroke, i) => {
      const visible = Math.min(distance, tailLength * (1 - i / strokes.length));
      stroke.setAttribute("stroke-dasharray", `${visible} ${total + 1}`);
      stroke.setAttribute("stroke-dashoffset", String(visible - distance));
    });
  }

  function reset() {
    window.clearTimeout(idleTimer);
    cancelAnimationFrame(frame);
    frame = 0;
    samples.length = 0;
    releasing = false;
    afterglow?.remove();
    afterglow = undefined;
    svg.style.opacity = "0";
  }

  function follow() {
    frame = 0;
    const tip = samples[samples.length - 1];
    const length = setCurve(trace(samples));
    paint(tip.x, tip.y, length, length);
    svg.style.opacity = "1";
  }

  function release() {
    if (samples.length < 2 || motion.matches) return reset();
    cancelAnimationFrame(frame);
    const tip = samples[samples.length - 1];
    const last = samples[samples.length - 2];
    // Estimate momentum over a short window so a single tiny wobble at the
    // end of a gesture can't send the meteor off in an unrelated direction.
    let i = samples.length - 2;
    while (i > 0 && tip.time - samples[i].time < 65 && tip.distance - samples[i].distance < 24) i--;
    const base = samples[i];
    const speed = (tip.distance - base.distance) / Math.max(8, tip.time - base.time);
    const travel = Math.min(field.clientWidth * .46, 295, 36 + speed * 165);
    const duration = 450 + travel * .85;
    const trail = trace(samples);
    const length = setCurve(trail);
    const incoming = Math.atan2(tip.y - last.y, tip.x - last.x);
    const outgoing = Math.hypot(tip.x-base.x, tip.y-base.y) > 2
      ? Math.atan2(tip.y-base.y, tip.x-base.x) : incoming;
    const lead = Math.min(travel * .15, 14);
    const curve = ` q ${lead * Math.cos(incoming)} ${lead * Math.sin(incoming)} ${travel * Math.cos(outgoing)} ${travel * Math.sin(outgoing)}`;
    const total = setCurve(trail + curve);
    releasing = true;
    samples.length = 0;
    const start = performance.now();
    function fly(now: number) {
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      const distance = length + (total - length) * smoothstep(t);
      const point = strokes[0].getPointAtLength(distance);
      paint(point.x, point.y, distance, total);
      svg.style.opacity = String(1 - smoothstep(t));
      releasing = t < 1;
      frame = t < 1 ? requestAnimationFrame(fly) : 0;
    }
    frame = requestAnimationFrame(fly);
  }

  function move(event: PointerEvent) {
    if (event.pointerType !== "mouse" || motion.matches) return;
    const bounds = field.getBoundingClientRect();
    const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
    const last = samples.at(-1);
    const step = last ? Math.hypot(x - last.x, y - last.y) : 0;
    if (last && step === 0) return;
    if (!last) {
      if (releasing) {
        // Crossfade the old trail while the new head immediately follows the mouse.
        afterglow?.remove();
        const ghost = svg.cloneNode(true) as SVGSVGElement;
        afterglow = ghost;
        field.appendChild(ghost);
        ghost.animate([{ opacity: svg.style.opacity }, { opacity: 0 }], { duration: 160, fill: "forwards" })
          .onfinish = () => { ghost.remove(); if (afterglow === ghost) afterglow = undefined; };
        releasing = false;
      }
      cancelAnimationFrame(frame);
      frame = 0;
    }
    const distance = (last?.distance ?? 0) + step;
    // Keep control points a few pixels apart to smooth small hand movements.
    // The newest point always stays exactly at the pointer.
    const prior = samples.at(-2);
    if (last && prior && last.distance - prior.distance < 4) samples.pop();
    samples.push({ x, y, distance, time: performance.now() });
    while (samples.length > 2 && (distance - samples[1].distance > tailLength || samples.length > 192)) {
      samples.shift();
    }
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(release, idleDelay);
    if (!frame) frame = requestAnimationFrame(follow);
  }

  field.addEventListener("pointermove", move, { passive: true });
  field.addEventListener("pointerleave", reset);
  field.addEventListener("pointercancel", reset);
  motion.addEventListener("change", reset);
  return () => {
    field.removeEventListener("pointermove", move);
    field.removeEventListener("pointerleave", reset);
    field.removeEventListener("pointercancel", reset);
    motion.removeEventListener("change", reset);
    reset();
  };
}
