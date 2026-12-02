import * as T from "three";

export type SkyLens = {
  direction:T.Vector3; radius:number; strength:number;
  sinkDirection:T.Vector3; sinkDepth:number;
};

// Only the distant sky lies behind this lens. Capture it before drawing any solar-system objects.
export function createLensRenderer(renderer:T.WebGLRenderer, scene:T.Scene, camera:T.PerspectiveCamera, backdrop:T.Object3D[]) {
  const skyLayer=1;
  for(const root of backdrop) root.traverse(object=>object.layers.set(skyLayer));
  camera.layers.enable(skyLayer);
  const state:SkyLens={direction:new T.Vector3(),radius:.12,strength:0,sinkDirection:new T.Vector3(1,0,0),sinkDepth:0};
  const size=new T.Vector2();
  let capture:T.FramebufferTexture|null=null;
  const uniforms={
    sky:{value:null as T.FramebufferTexture|null}, center:{value:new T.Vector3()},
    projectionScale:{value:new T.Vector2()}, radius:{value:0}, strength:{value:0}, pixelRadius:{value:0},
    sinkAxis:{value:new T.Vector3()},sinkDepth:{value:0}
  };
  const material=new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,
    vertexShader:`
      varying vec2 screenUV;
      void main(){
        screenUV=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D sky;
      uniform vec3 center;
      uniform vec2 projectionScale;
      uniform float radius,strength,pixelRadius;
      uniform vec3 sinkAxis;
      uniform float sinkDepth;
      varying vec2 screenUV;
      void main(){
        vec3 ray=normalize(vec3((screenUV*2.-1.)/projectionScale,-1.));
        float facing=dot(center,ray);
        if(facing<=0.) discard;
        vec3 tangent=ray/facing-center;
        float r=length(tangent)/radius;
        if(r>=1.) discard;

        // Trace the observed ray back through a softened point-mass lens.
        // Inner rays can cross the axis and show a second, inverted image.
        float falloff=1.-smoothstep(.46,1.,r);
        float deflection=.092*strength*falloff/(r*r+.0036*strength);
        vec3 bent=tangent*(1.-deflection);
        float coreRadius=r, wallLight=1.;
        if(sinkDepth>0.){
          // Tilt the throat inside the lens while the outer star field stays continuous.
          vec3 downhill=normalize(sinkAxis-center*dot(sinkAxis,center));
          float depth=sinkDepth*(1.-smoothstep(0.,.84,r));
          vec3 throat=tangent-downhill*(.27*radius*depth);
          coreRadius=length(throat)/radius;
          // Sample farther up the wall to draw the observed stars towards the throat.
          bent=mix(bent,throat*(1.+1.5*depth),depth);
          float slope=clamp(dot(throat,downhill)/radius*3.,-1.,1.);
          wallLight-=depth*(.36-.24*slope);
        }
        vec3 sourceRay=center+bent;
        vec2 sourceUV=.5+.5*projectionScale*sourceRay.xy/max(-sourceRay.z,.0001);
        vec2 edge=min(sourceUV,1.-sourceUV);
        float coverage=smoothstep(0.,.012,min(edge.x,edge.y));
        vec3 light=mix(texture2D(sky,screenUV).rgb,texture2D(sky,sourceUV).rgb,coverage);
        float shadow=.105*sqrt(strength);
        float penumbra=.018*sqrt(strength)+pixelRadius;
        float transmission=mix(1.,smoothstep(shadow-penumbra,shadow+penumbra,coreRadius),
                               smoothstep(0.,pixelRadius,shadow));
        // The captured pixels already use the canvas display transfer function.
        gl_FragColor=vec4(light*transmission*wallLight,1.);
      }`
  });
  const geometry=new T.PlaneGeometry(2,2);
  const quad=new T.Mesh(geometry,material);
  quad.layers.set(skyLayer);
  quad.frustumCulled=false;
  const overlay=new T.Scene();
  overlay.add(quad);

  function render(){
    if(state.strength<=0){
      renderer.render(scene,camera);
      return;
    }
    camera.updateMatrixWorld();
    uniforms.center.value.copy(state.direction).transformDirection(camera.matrixWorldInverse);
    if(uniforms.center.value.z>=0){
      renderer.render(scene,camera);
      return;
    }
    renderer.getDrawingBufferSize(size);
    if(!size.x || !size.y) return;
    if(!capture || capture.image.width!==size.x || capture.image.height!==size.y){
      capture?.dispose();
      capture=new T.FramebufferTexture(size.x,size.y);
      capture.minFilter=capture.magFilter=T.LinearFilter;
      uniforms.sky.value=capture;
    }
    const projection=camera.projectionMatrix.elements;
    uniforms.projectionScale.value.set(projection[0],projection[5]);
    uniforms.radius.value=state.radius;
    uniforms.strength.value=state.strength;
    uniforms.sinkDepth.value=state.sinkDepth;
    uniforms.sinkAxis.value.copy(state.sinkDirection).transformDirection(camera.matrixWorldInverse);
    uniforms.pixelRadius.value=2/(size.y*projection[5]*state.radius);
    const layers=camera.layers.mask;
    const autoClear=renderer.autoClear;
    camera.layers.set(skyLayer);
    renderer.render(scene,camera);
    renderer.copyFramebufferToTexture(capture);
    renderer.autoClear=false;
    renderer.render(overlay,camera);
    renderer.clearDepth();
    camera.layers.mask=layers;
    camera.layers.disable(skyLayer);
    renderer.render(scene,camera);
    camera.layers.mask=layers;
    renderer.autoClear=autoClear;
  }
  return {state,render,dispose(){capture?.dispose();geometry.dispose();material.dispose();}};
}
