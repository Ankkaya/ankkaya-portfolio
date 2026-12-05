import * as T from "three";

// The texture on the upper half comes directly from this frame's solar renderer.
// Sample both views with the same angular coordinate so their shared edge cannot split.
export function createOpeningRoll(renderer:T.WebGLRenderer, sky:HTMLImageElement) {
  const duration = 1450;
  const atmosphere = new T.Texture(sky);
  atmosphere.generateMipmaps = false;
  atmosphere.minFilter = T.LinearFilter;
  atmosphere.needsUpdate = true;
  let space:T.FramebufferTexture | undefined;
  const size = new T.Vector2();
  const uniforms = {
    atmosphere:{value:atmosphere}, space:{value:null as T.Texture|null},
    aspect:{value:1}, progress:{value:0}
  };
  const material = new T.ShaderMaterial({
    uniforms, depthTest:false, depthWrite:false,
    vertexShader:`
      varying vec2 screen;
      void main() {
        screen = uv * 2.0 - 1.0;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader:`
      varying vec2 screen;
      uniform sampler2D atmosphere, space;
      uniform float aspect, progress;
      void main() {
        // Orthographic intersection with a unit sphere. Even the most distant
        // viewport corner lies inside its silhouette. Offset the optical axis
        // vertically so a parallel visibly bows as it rolls across the screen.
        float offset = 0.65;
        float fit = 0.94 / length(vec2(aspect, 1.0 + offset));
        vec2 xy = vec2(screen.x * aspect, screen.y + offset) * fit;
        float z = sqrt(1.0 - dot(xy, xy));
        float center = asin(offset * fit);
        float halfAngle = atan((1.0 + offset) * fit, sqrt(1.0 - 0.94 * 0.94)) - center;
        float curved = atan(xy.y, z) - center;
        // Match the flat, undistorted viewport exactly at both handoffs.
        float relief = sin(3.14159265 * progress);
        float angle = mix(atan(screen.y * tan(halfAngle)), curved, relief);
        float longitude = angle + 2.0 * halfAngle * progress;
        bool home = longitude >= halfAngle;
        float local = home ? longitude - 2.0 * halfAngle : longitude;
        float stretch = cos(angle) / cos(local);
        float x = screen.x * stretch / mix(1.0, stretch, screen.x * screen.x);
        vec2 uv = 0.5 + 0.5 * vec2(x, tan(local) / tan(halfAngle));
        vec3 rgb = home ? texture2D(space, uv).rgb : texture2D(atmosphere, uv).rgb;
        float edge = longitude - halfAngle;
        float pixel = 0.5 * fwidth(longitude);
        if (abs(edge) < pixel) {
          rgb = mix(texture2D(atmosphere, vec2(uv.x, 1.0)).rgb,
                    texture2D(space, vec2(uv.x, 0.0)).rgb, smoothstep(-pixel, pixel, edge));
        }
        gl_FragColor = vec4(rgb, 1.0);
      }`
  });
  const geometry = new T.PlaneGeometry(2,2);
  const quad = new T.Mesh(geometry, material);
  quad.frustumCulled = false;
  const scene = new T.Scene();
  scene.add(quad);
  const camera = new T.Camera();
  let start:number | undefined;
  return {
    draw(now:number) {
      renderer.getDrawingBufferSize(size);
      if (!size.x || !size.y) return false;
      if (!space || space.image.width !== size.x || space.image.height !== size.y) {
        space?.dispose();
        space = new T.FramebufferTexture(size.x,size.y);
        space.minFilter = space.magFilter = T.LinearFilter;
        uniforms.space.value = space;
      }
      start ??= now;
      const t = Math.min(1, (now - start) / duration);
      if (t === 1) return true; // The framebuffer already contains the live, unwarped homepage.
      uniforms.aspect.value = size.x / size.y;
      uniforms.progress.value = t*t*(3-2*t);
      renderer.copyFramebufferToTexture(space);
      renderer.render(scene, camera);
      return false;
    },
    dispose() {
      atmosphere.dispose();
      space?.dispose();
      geometry.dispose();
      material.dispose();
    }
  };
}
