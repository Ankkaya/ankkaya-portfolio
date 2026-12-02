import * as T from "three";

type Target = { anchor: T.Group; radius: number };
type Phase = "flight" | "scan" | "positioning" | "report";
type Signal = (phase: Phase, index: number) => void;

// Four great circles are spaced 45° apart. A footprint wider than 22.5°
// to either side covers even the most distant point between neighboring passes.
const scanPlanes = Array.from({length:4},(_,i) => new T.Vector2(
  Math.cos(i*Math.PI/4), Math.sin(i*Math.PI/4)
));
const footprintAngle = .46;
const hullRadius = 1.52;
const projectorLensRadius = .13;

// Ease only at takeoff and arrival. Integrate a constant-speed cruise between them.
function sweepProgress(time:number) {
  const ramp = .04;
  if (time < ramp) return time*time/(2*ramp*(1-ramp));
  if (time > 1-ramp) return 1-(1-time)**2/(2*ramp*(1-ramp));
  return (time-ramp/2)/(1-ramp);
}

function scanSurface() {
  const material = new T.ShaderMaterial({
    transparent:true, depthWrite:false,
    uniforms:{
      planes:{value:scanPlanes}, lap:{value:0}, angle:{value:0}, head:{value:new T.Vector2(1,0)},
      threshold:{value:1}, opacity:{value:0}
    },
    vertexShader:`
      varying vec3 localPoint;
      void main() {
        localPoint = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader:`
      varying vec3 localPoint;
      uniform vec2 planes[${scanPlanes.length}], head;
      uniform float lap, angle, threshold, opacity;
      void main() {
        vec3 p = normalize(localPoint);
        float closest = p.z;
        for (int i = 0; i < ${scanPlanes.length}; i++) {
          if (float(i) > lap) break;
          float side = dot(p.xy, planes[i]);
          float onCircle = length(vec2(p.z, side));
          if (float(i) < lap) {
            closest = max(closest, onCircle);
          } else {
            // Closest point on the swept arc, including both end caps.
            float azimuth = atan(side, p.z);
            if (azimuth < 0.0) azimuth += 6.28318530718;
            float atHead = dot(vec2(p.z, side), head);
            closest = max(closest, azimuth <= angle ? onCircle : atHead);
          }
        }
        float covered = smoothstep(threshold-.002, threshold+.002, closest);
        float edge = 1.0-smoothstep(threshold, threshold+.014, closest);
        vec3 tint = mix(vec3(.48,.88,.89), vec3(.68,1.0,1.0), edge);
        gl_FragColor = vec4(tint, opacity * covered * (1.0+.45*edge));
        #include <colorspace_fragment>
      }`
  });
  return new T.Mesh(new T.SphereGeometry(1,96,64),material);
}

function flyingSaucer() {
  const ship = new T.Group();
  const alloy = new T.MeshStandardMaterial({color:0xb9d2dc, emissive:0x48596a, metalness:.56, roughness:.33});
  const shadowMetal = new T.MeshStandardMaterial({color:0x38455f, emissive:0x263248, metalness:.42, roughness:.46});
  const light = new T.MeshBasicMaterial({color:0x87ffff});
  function shell(profile:[number,number][], material:T.Material) {
    const points = profile.map(([radius,height]) => new T.Vector2(radius,height));
    ship.add(new T.Mesh(new T.LatheGeometry(points,64),material));
  }
  function collar(radius:number, thickness:number, height:number, material:T.Material) {
    const mesh = new T.Mesh(new T.TorusGeometry(radius,thickness,8,64),material);
    mesh.rotation.x = Math.PI/2;
    mesh.position.y = height;
    ship.add(mesh);
  }
  shell([[0,-.36],[.32,-.36],[.47,-.28],[.85,-.23],[1.35,-.09],[1.5,-.055]],shadowMetal);
  shell([[1.5,-.055],[hullRadius,-.03],[hullRadius,.052],[1.46,.095]],shadowMetal);
  shell([[1.46,.095],[1.31,.15],[.91,.27],[.69,.30],[.61,.34],[0,.34]],alloy);
  collar(1.49,.021,-.05,light);
  collar(.64,.037,.335,alloy);

  // View-dependent highlights keep the tinted canopy legible on the night side of a planet.
  const glass = new T.ShaderMaterial({
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vEye;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalMatrix * normal;
        vEye = -view.xyz;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vEye;
      void main() {
        vec3 n = normalize(vNormal);
        float edge = pow(1.0 - clamp(dot(n, normalize(vEye)), 0.0, 1.0), 2.1);
        float glint = pow(max(dot(n, normalize(vec3(-0.45, 0.68, 0.58))), 0.0), 10.0);
        vec3 tint = mix(vec3(0.026, 0.105, 0.18), vec3(0.21, 0.85, 0.92), edge);
        gl_FragColor = vec4(tint + glint * vec3(0.55, 0.83, 0.9), 1.0);
        #include <colorspace_fragment>
      }`
  });
  const dome = new T.Mesh(new T.SphereGeometry(.63,40,20,0,2*Math.PI,0,Math.PI/2),glass);
  dome.position.y = .335;
  dome.scale.y = .78;
  ship.add(dome);

  const lamps = new T.InstancedMesh(new T.SphereGeometry(1,10,8),light,16);
  const lamp = new T.Object3D();
  lamp.scale.set(.118,.038,.033);
  for (let i=0; i<lamps.count; i++) {
    const angle = i*2*Math.PI/lamps.count;
    lamp.position.set(hullRadius*Math.sin(angle),.02,hullRadius*Math.cos(angle));
    lamp.rotation.y = angle;
    lamp.updateMatrix();
    lamps.setMatrixAt(i,lamp.matrix);
  }
  ship.add(lamps);
  const lens = new T.Mesh(new T.SphereGeometry(.29,24,12),light);
  lens.position.y = -.357;
  lens.scale.y = .22;
  ship.add(lens);
  const emitter = new T.Object3D();
  emitter.position.y = lens.position.y-.29*lens.scale.y;
  ship.add(emitter);
  const projectorMount = new T.Group();
  const projectorHead = new T.Group();
  projectorHead.position.set(0,.018,1.25);
  const barrel = new T.Mesh(new T.CylinderGeometry(.13,.19,.2,20),shadowMetal);
  barrel.rotation.x = Math.PI/2;
  barrel.position.z = .10;
  const sideLens = new T.Mesh(new T.SphereGeometry(projectorLensRadius,20,12),light);
  sideLens.scale.z = .32;
  sideLens.position.z = .21;
  projectorHead.add(barrel,sideLens);
  projectorMount.add(projectorHead);
  ship.add(projectorMount);
  return {ship, lamps, emitter, projectorMount, projectorHead, sideLens};
}

export function createProbe(scene: T.Scene, camera: T.PerspectiveCamera, targets: Target[], signal: Signal) {
  const {ship, lamps, emitter, projectorMount, projectorHead, sideLens} = flyingSaucer();
  // The same craft visits every body. Set its world radius once from the scene's body scale.
  const saucerRadius = Math.min(...targets.map(target => target.radius)) / 3;
  ship.scale.setScalar(saucerRadius / hullRadius);
  const group = new T.Group();
  group.add(ship);
  group.visible = false;
  scene.add(group);
  const light = new T.MeshBasicMaterial({color:0x79ecff, transparent:true, opacity:.16,
    side:T.DoubleSide, depthWrite:false, blending:T.AdditiveBlending});
  const beam = new T.Mesh(new T.ConeGeometry(1,1,48,1,true).translate(0,-.5,0),light);
  beam.matrixAutoUpdate = false;
  const rim = new T.Mesh(new T.TorusGeometry(1,.024,6,64),
    new T.MeshBasicMaterial({color:0x9cf6ff,transparent:true,opacity:.86,depthWrite:false}));
  const coverage = scanSurface();
  const field = coverage.material.uniforms;
  group.add(beam,rim,coverage);
  const departure = new T.Vector3(), flyby = new T.Vector3(), approach = new T.Vector3();
  const right = new T.Vector3(), up = new T.Vector3(), forward = new T.Vector3();
  const radial = new T.Vector3(), dock = new T.Vector3(), scratch = new T.Vector3(), aim = new T.Vector3();
  const beamSide = new T.Vector3(), rimNormal = new T.Vector3(0,0,1);
  const saucerUp = new T.Vector3(0,1,0), flightNormal = new T.Vector3();
  const tangent = new T.Vector3(), scanAxis = new T.Vector3(), passAxis = new T.Vector3(), scanDirection = new T.Vector3();
  const steering = new T.Vector2(), shipAxis = new T.Vector3();
  const turn = new T.Quaternion(), arrivalPose = new T.Quaternion(), reportPose=new T.Quaternion();
  const exitRoute=new T.QuadraticBezierCurve3();
  const exitView=new T.Frustum(),exitMatrix=new T.Matrix4();
  const hullBounds=new T.Sphere(new T.Vector3(),saucerRadius*1.2);
  const inertialOrigin=new T.Vector3(), reportDock=new T.Vector3(), scanDeparture=new T.Vector3();
  let reportFrame=inertialOrigin, depthFraction=1, positioningMs=0;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const flightMs = reduced ? 440 : 2600;
  const deployMs = reduced ? 1100 : 700;
  const lapMs = reduced ? 2200 : 600;
  const retractMs = reduced ? 650 : 400;
  const sweepMs = lapMs*scanPlanes.length;
  let index = -1, phase: Phase | "exit" = "flight", started = 0;
  let distanceRatio=1;
  let departureFrame:T.Vector3|undefined;

  let previousAimTime:number|undefined;
  function aimProjector(target:T.Vector3,now:number,progress:number) {
    // The emitter aims at the hologram in the ship's frame, even as the observer flies past.
    aim.subVectors(target,ship.position).normalize().applyQuaternion(turn.copy(ship.quaternion).invert());
    const dt=Math.max(0,now-(previousAimTime??now))/1000;
    previousAimTime=now;
    if(Math.hypot(aim.x,aim.z)>.001){
      const delta=Math.atan2(aim.x,aim.z)-projectorMount.rotation.y;
      const shortestTurn=Math.atan2(Math.sin(delta),Math.cos(delta));
      projectorMount.rotation.y+=shortestTurn*(reduced ? 1 : -Math.expm1(-6*dt));
    }
    projectorHead.position.z=1.25+.40*T.MathUtils.smoothstep(progress,0,.32);
    sideLens.getWorldPosition(scratch).applyMatrix4(camera.matrixWorldInverse);
    return {x:scratch.x,y:scratch.y,depth:-scratch.z,radius:projectorLensRadius*ship.scale.x};
  }

  function launch(i:number, observerFrame?:T.Vector3) {
    const {anchor,radius} = targets[i];
    camera.updateMatrixWorld();
    camera.getWorldDirection(forward);
    right.setFromMatrixColumn(camera.matrixWorld,0);
    up.setFromMatrixColumn(camera.matrixWorld,1);
    const depth = scratch.subVectors(anchor.position,camera.position).dot(forward);
    if (depth <= camera.near) return false;
    const range=scratch.length(),surfaceGap=Math.max(0,range-radius);
    const departureAngle=Math.random()*2*Math.PI;
    const x = Math.cos(departureAngle), y = Math.sin(departureAngle);
    const edge = 1/Math.max(Math.abs(x),Math.abs(y));
    const clearance = Math.min(...targets.map(body=>camera.position.distanceTo(body.anchor.position)-body.radius));
    const tightView = 1-T.MathUtils.smoothstep(clearance,saucerRadius*2,saucerRadius*5);
    const nearPadding = saucerRadius*(1-.4*tightView);
    const closeView=T.MathUtils.smoothstep(radius/range,.04,.62);
    const entryDepth = Math.max(camera.near+nearPadding,Math.min(saucerRadius*(14-9*closeView),clearance*.28));
    const passDepth = Math.max(entryDepth,Math.min(entryDepth*1.8,clearance*.55));
    const slope = Math.tan(T.MathUtils.degToRad(camera.getEffectiveFOV()/2));
    // Camera-local offsets: the whole hull starts beyond the frame, then sweeps into the foreground.
    const frameHeight = (entryDepth+saucerRadius)*slope;
    departure.set(x*edge*(frameHeight*camera.aspect+saucerRadius*1.15),
      y*edge*(frameHeight+saucerRadius*1.15),-entryDepth);
    flyby.set(x*edge*.36*passDepth*slope*camera.aspect,y*edge*.36*passDepth*slope,-passDepth);
    // Freeze the departure view. Only orbital translation of the observer's
    // reference body carries the route along after dispatch.
    departureFrame=observerFrame;
    camera.localToWorld(departure);camera.localToWorld(flyby);
    if(departureFrame){departure.sub(departureFrame);flyby.sub(departureFrame);}
    distanceRatio = Math.max(1,depth/passDepth);
    flightNormal.copy(up).addScaledVector(forward,-.30).addScaledVector(right,-x*.28).normalize();
    flightNormal.lerp(scratch.copy(forward).negate(),tightView).normalize();
    scratch.subVectors(camera.position,anchor.position).normalize();
    // At close range use the visible hemisphere. Keep a clear optical path
    // from the belly lens to the edge of the spherical scan footprint.
    const minAltitude=radius*(1/Math.cos(footprintAngle)-1+.02)+saucerRadius*.30;
    let altitude=T.MathUtils.clamp(surfaceGap*.45,minAltitude,radius*.52);
    // Scan inside Jupiter's halo and the modeled inner dust band of Uranus.
    if(i===4 || i===6)altitude=Math.min(altitude,radius*.32);
    // Saturn's scan can run inside the inner ring or beyond the outer ring.
    if(i===5)altitude=surfaceGap<radius*2.5 ? Math.max(minAltitude,radius*.16) : radius*1.5;
    const orbitRadius=radius+altitude;
    const room=Math.max(0,range-orbitRadius);
    const side=Math.min(.808,room*slope*Math.min(1,camera.aspect)*.66/orbitRadius);
    // Leave room for the canopy between the docking point and a close observer.
    const maxFacing=(range-camera.near-saucerRadius*.72)/orbitRadius;
    const facing=T.MathUtils.clamp(Math.min(Math.sqrt(1-side*side),maxFacing),0,1);
    radial.copy(right).multiplyScalar(-.84).addScaledVector(up,.54);
    radial.addScaledVector(scratch,-radial.dot(scratch)).normalize().multiplyScalar(Math.sqrt(1-facing*facing))
      .addScaledVector(scratch,facing);
    dock.copy(radial).multiplyScalar(orbitRadius);
    tangent.copy(up).multiplyScalar(x).addScaledVector(right,-y);
    scanAxis.crossVectors(radial,tangent).normalize();
    tangent.crossVectors(scanAxis,radial);
    arrivalPose.setFromUnitVectors(saucerUp,radial);
    const dockDepth=depth+dock.dot(forward);
    const closeDock=1-T.MathUtils.smoothstep(dockDepth-camera.near,2*saucerRadius,5*saucerRadius);
    aim.copy(up).addScaledVector(forward,-.27).normalize()
      .lerp(scratch.copy(forward).negate(),closeDock).normalize();
    reportPose.setFromUnitVectors(saucerUp,aim);
    coverage.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(tangent,scanAxis,radial));
    coverage.scale.setScalar(radius*1.007);
    field.opacity.value = 0;
    approach.copy(dock).addScaledVector(radial,Math.min(radius*6,depth*.12,room*.4));
    index = i;
    phase = "flight";
    started = performance.now();
    group.visible = true;
    beam.visible = rim.visible = coverage.visible = false;
    update(started,observerFrame);
    return true;
  }

  function leave(now:number,observerFrame?:T.Vector3){
    if(index<0 || phase==="exit")return;
    if(reduced){cancel();return;}
    camera.updateMatrixWorld();
    const {v0,v1,v2}=exitRoute;
    camera.worldToLocal(v0.copy(ship.position));
    const pad=hullBounds.radius;
    const depth=Math.max(camera.near+2*pad,-v0.z*.48);
    const halfHeight=(depth+pad)*Math.tan(T.MathUtils.degToRad(camera.getEffectiveFOV()/2));
    const edge=Math.floor(Math.random()*4),along=Math.random()*1.7-.85;
    const sign=edge%2===0 ? -1 : 1;
    const x=edge<2 ? sign : along,y=edge<2 ? along : sign;
    v2.set(x*(halfHeight*camera.aspect+pad),y*(halfHeight+pad),-depth);
    v1.lerpVectors(v0,v2,.24);
    v1.z=Math.min(-camera.near-pad,Math.max(v1.z,v0.z*.65));
    camera.localToWorld(v0);camera.localToWorld(v1);camera.localToWorld(v2);
    departureFrame=observerFrame;
    if(observerFrame){v0.sub(observerFrame);v1.sub(observerFrame);v2.sub(observerFrame);}
    arrivalPose.copy(ship.quaternion);
    flightNormal.set(-.3*x,1,.2*y).normalize().applyQuaternion(camera.quaternion);
    reportPose.setFromUnitVectors(saucerUp,flightNormal);
    beam.visible=rim.visible=coverage.visible=false;
    phase="exit";started=now;
  }

  function finishScan(now:number,observerFrame?:T.Vector3){
    camera.updateMatrixWorld();
    const start=camera.worldToLocal(scratch.copy(ship.position));
    const depth=-start.z;
    // A saucer spanning 8% of the shorter viewport dimension has a readable silhouette.
    const slope=Math.tan(T.MathUtils.degToRad(camera.getEffectiveFOV()/2));
    const readableDepth=Math.max(camera.near+2*hullBounds.radius,
      saucerRadius/(.08*slope*Math.min(1,camera.aspect)));
    started=now;
    reportFrame=targets[index].anchor.position;
    reportDock.copy(dock);
    if(depth>readableDepth*1.02){
      depthFraction=readableDepth/depth;
      reportFrame=observerFrame ?? inertialOrigin;
      scanDeparture.copy(ship.position).sub(reportFrame);
      // Pick a berth once, beside the sightline, then fly there in world space.
      const side=start.x>0 ? 1 : -1;
      reportDock.copy(start).multiplyScalar(depthFraction);
      reportDock.x=T.MathUtils.lerp(reportDock.x,side*.42*readableDepth*slope*camera.aspect,1-depthFraction);
      reportDock.y=T.MathUtils.lerp(reportDock.y,.18*readableDepth*slope,1-depthFraction);
      camera.localToWorld(reportDock).sub(reportFrame);
      if(!reduced){
        positioningMs=Math.min(2200,1250*Math.log(depth/readableDepth)**.6);
        phase="positioning";
        signal(phase,index);
        return;
      }
      ship.position.copy(reportDock).add(reportFrame);
    }
    phase="report";
    signal(phase,index);
  }

  function update(now: number,observerFrame?:T.Vector3) {
    if (index < 0) return;
    const {anchor} = targets[index];
    if (!reduced) lamps.rotation.y = (now%12000)/12000*Math.PI*2;
    if(phase==="exit"){
      const elapsed=Math.max(0,(now-started)/1450);
      const u=Math.min(1,elapsed)**1.5;
      exitRoute.getPoint(u,ship.position);
      if(elapsed>1){
        // Carry on along the exit tangent if the viewer turns to follow the ship.
        scratch.subVectors(exitRoute.v2,exitRoute.v1);
        ship.position.addScaledVector(scratch,3*(elapsed-1));
      }
      if(departureFrame)ship.position.add(departureFrame);
      ship.quaternion.slerpQuaternions(arrivalPose,reportPose,T.MathUtils.smoothstep(u,0,.7));
      if(elapsed>=1){
        camera.updateMatrixWorld();
        exitView.setFromProjectionMatrix(exitMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        hullBounds.center.copy(ship.position);
        if(!exitView.intersectsSphere(hullBounds))cancel();
      }
      return;
    }
    if (phase === "flight") {
      const t = T.MathUtils.clamp((now-started)/flightMs,0,1);
      ship.position.lerpVectors(departure,flyby,1-(1-t)**9);
      if(departureFrame)ship.position.add(departureFrame);
      // Give the flyby time to read at any range. Then accelerate in depth towards the moving target.
      const cruise=T.MathUtils.smoothstep(t,.32,1);
      const u=Math.expm1(Math.log1p(distanceRatio)*cruise)/distanceRatio;
      scratch.copy(approach).lerp(dock,u).add(anchor.position);
      ship.position.lerp(scratch,u*(2-u));
      aim.lerpVectors(flightNormal,radial,t*t*(3-2*t)).normalize();
      ship.quaternion.setFromUnitVectors(saucerUp,aim);
      if (t<1) return;
      phase = "scan";
      started = now;
      signal(phase,index);
    }
    coverage.position.copy(anchor.position);
    if(phase==="positioning"){
      const t=T.MathUtils.smoothstep(now-started,0,positioningMs);
      // Interpolate depth geometrically so the craft grows progressively even from overview.
      const u=-Math.expm1(Math.log(depthFraction)*t)/(1-depthFraction);
      ship.position.lerpVectors(scanDeparture,reportDock,u).add(reportFrame);
      ship.quaternion.slerpQuaternions(arrivalPose,reportPose,t);
      if(t===1){
        arrivalPose.copy(reportPose);
        phase="report";signal(phase,index);
      }
      return;
    }
    if (phase === "report") {
      ship.position.copy(reportDock).add(reportFrame);
      ship.quaternion.slerpQuaternions(arrivalPose,reportPose,reduced ? 1 : T.MathUtils.smoothstep(now-started,0,950));
      return;
    }
    const elapsed = now-started;
    const sweepTime = T.MathUtils.clamp((elapsed-deployMs)/sweepMs,0,1);
    const laps = scanPlanes.length*sweepProgress(sweepTime);
    const pass = Math.min(Math.floor(laps),scanPlanes.length-1);
    const fraction = laps-pass;
    const angle = 2*Math.PI*fraction;
    const plane = scanPlanes[pass];
    passAxis.copy(scanAxis).multiplyScalar(plane.x).addScaledVector(tangent,-plane.y);
    scanDirection.copy(radial).applyAxisAngle(passAxis,angle);
    // Bank into the next plane while the scanner tracks its precise surface lane.
    const previousPlane = scanPlanes[Math.max(0,pass-1)];
    steering.lerpVectors(previousPlane,plane,T.MathUtils.smoothstep(fraction,0,.10)).normalize();
    shipAxis.copy(scanAxis).multiplyScalar(steering.x).addScaledVector(tangent,-steering.y);
    turn.setFromAxisAngle(shipAxis,angle);
    ship.position.copy(dock).applyQuaternion(turn).add(anchor.position);
    ship.quaternion.copy(turn).multiply(arrivalPose);
    emitter.getWorldPosition(beam.position);
    // Extend a narrow ray to the surface, then open its footprint. Reverse this after the final lap.
    const deploy = elapsed/deployMs;
    const retract = (elapsed-deployMs-sweepMs)/retractMs;
    const reach = T.MathUtils.smoothstep(deploy,0,.55)*(1-T.MathUtils.smoothstep(retract,.5,1));
    const opened = T.MathUtils.smoothstep(deploy,.55,1);
    const aperture = footprintAngle*opened*(1-T.MathUtils.smoothstep(retract,0,.5));
    const surface = coverage.scale.x;
    rim.position.copy(anchor.position).addScaledVector(scanDirection,surface*Math.cos(aperture));
    const width = surface*Math.sin(aperture);
    const beamWidth = Math.max(width,surface*.012)*reach;
    // An oblique cone keeps the apex at the moving emitter and the base tangent to the sphere.
    aim.subVectors(beam.position,rim.position);
    beamSide.crossVectors(passAxis,scanDirection);
    beam.matrix.makeBasis(passAxis,aim,beamSide).scale(beam.scale.set(beamWidth,reach,beamWidth)).setPosition(beam.position);
    beam.matrixWorldNeedsUpdate = true;
    light.opacity = reach*(.28-.14*opened);
    rim.quaternion.setFromUnitVectors(rimNormal,scanDirection);
    rim.scale.setScalar(width);
    beam.visible = reach>0;
    rim.visible = width>0;
    field.lap.value = Math.floor(laps);
    field.angle.value = angle;
    field.head.value.set(Math.cos(angle),Math.sin(angle));
    field.threshold.value = Math.cos(footprintAngle*opened);
    field.opacity.value = opened*(.36-.10*T.MathUtils.smoothstep(retract,0,1));
    coverage.visible = opened>0;
    if(retract>=1)finishScan(now,observerFrame);
  }
  function cancel() { index = -1; group.visible = false; }
  function dispose(){
    group.removeFromParent();
    const materials=new Set<T.Material>();
    group.traverse(object=>{
      if(object instanceof T.InstancedMesh)object.dispose();
      if(object instanceof T.Mesh){
        object.geometry.dispose();
        materials.add(object.material);
      }
    });
    materials.forEach(material=>material.dispose());
  }
  return {launch,leave,update,dispose,ship,aimProjector,get finished(){return index<0;},get reportFrame(){return reportFrame;}};
}
