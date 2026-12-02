import * as T from "three";

type SolarBody={anchor:T.Group;radius:number;identification:number};

export function createSolarVisibility(bodies:SolarBody[],sun:T.Group,pixelRatio:number){
  // A luminous source can still register as a point after its disk is unresolved.
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute([0,0,0],3));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{strength:{value:0},pointSize:{value:5*pixelRatio}},
    vertexShader:`
      uniform float pointSize;
      void main(){
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=pointSize;
      }`,
    fragmentShader:`
      uniform float strength;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r2=dot(p,p);
        float light=(exp(-10.*r2)+.13*exp(-3.*r2))*(1.-smoothstep(.6,1.,r2));
        gl_FragColor=vec4(1.,.93,.82,strength*light);
        #include <colorspace_fragment>
      }`
  });
  const point=new T.Points(geometry,material);
  point.name="Distant Sun";
  point.visible=false;

  function update(camera:T.PerspectiveCamera,height:number,overviewDistance:number){
    const distance=camera.position.distanceTo(sun.position);
    // The local map exaggerates radii for selection. Beyond its framing distance,
    // account for the tour's compressed travel distances in the apparent sizes.
    const beyond=Math.max(0,distance-Math.max(100,overviewDistance*1.12));
    const localAssist=1-T.MathUtils.smoothstep(beyond,0,55);
    const scale=1/(1+(beyond/70)**2);
    const focal=height*camera.projectionMatrix.elements[5];
    for(const body of bodies){
      const range=camera.position.distanceTo(body.anchor.position);
      const diameter=focal*body.radius*scale/Math.max(camera.near,range);
      body.anchor.scale.setScalar(scale);
      body.identification=Math.max(localAssist,T.MathUtils.smoothstep(diameter,1,3));
      body.anchor.visible=localAssist>0 || diameter>.12;
      if(body.anchor===sun){
        point.position.copy(sun.position);
        material.uniforms.strength.value=(1-localAssist)*(1-T.MathUtils.smoothstep(diameter,.65,2))
          *(1-T.MathUtils.smoothstep(beyond,175,485));
        point.visible=material.uniforms.strength.value>.001;
      }
    }
    return localAssist;
  }
  return {point,update};
}
