import * as T from "three";
import { textures, imageSource, previewMap } from "./textures";

// The sky and water use the same bearing, horizon colour and cloud motion.
// The texture covers the hemisphere above the horizon with the sun at (0.48, 0.17).
export const sunDirection = new T.Vector3(0.49, 0.124, -1).normalize();
export const skyGLSL = `
  uniform sampler2D sky;
  uniform vec3 sun;
  uniform float time;
  vec3 skyLight(vec3 dir) {
    float angle=atan(dir.x,-dir.z)-.456;
    // Project a panoramic strip with a continuous wrap behind the camera.
    float u=fract(.48+angle*.159155+.119*sin(angle));
    float h=max(dir.y,0.);
    u+=.003*sin(time*.018+h*4.);
    vec3 clouds=texture2D(sky,vec2(u,.018+1.22*h+.9*h*h)).rgb;
    float mu=max(0.,dot(dir,sun));
    float glow=pow(mu,14.);
    vec3 mist=mix(vec3(.47,.639,.733),vec3(1.,.636,.29),glow);
    vec3 col=mix(mist,clouds,smoothstep(-.018,.082,h));
    col=mix(col,vec3(.009,.066,.183),smoothstep(.72,1.,h));
    col+=vec3(1.,.55,.2)*(.128*glow+.35*pow(mu,190.));
    return col;
  }
`;

export function atmosphere() {
  const sky = { value: previewMap("sky") };
  const cancel = imageSource(textures.sky, (image) => {
    // Crossfade the extreme edges where the panorama closes to the south.
    const strip = document.createElement("canvas");
    strip.width = image.width;
    strip.height = image.height;
    const ctx = strip.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    const seam = 110;
    for (let x = 0; x < seam; x++) {
      ctx.globalAlpha = (x + 1) / seam;
      ctx.drawImage(image, seam - 1 - x, 0, 1, image.height, image.width - seam + x, 0, 1, image.height);
    }
    const map = new T.CanvasTexture(strip);
    map.wrapS = T.RepeatWrapping;
    map.colorSpace = T.SRGBColorSpace;
    sky.value.dispose();
    sky.value = map;
  });
  const uniforms = { sky, sun: { value: sunDirection }, time: { value: 0 } };
  const dome = new T.Mesh(
    new T.SphereGeometry(319, 40, 24),
    new T.ShaderMaterial({
      uniforms,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position.z=gl_Position.w*.999999;
      }`,
      fragmentShader: `
      ${skyGLSL}
      varying vec3 direction;
      void main(){
        vec3 dir=normalize(direction);
        float d=length(dir-sun);
        vec3 col=skyLight(dir);
        col+=vec3(1.,.81,.54)*(.36*exp(-48.*d)+1.8*(1.-smoothstep(.011,.013,d)));
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  );
  dome.renderOrder = 1000;
  dome.frustumCulled = false;
  return {
    dome,
    uniforms,
    disposeSky() {
      cancel();
      sky.value.dispose();
    },
  };
}

// A single draw for the circling terns, with independent bank and wing beat.
export function flock(time: { value: number }) {
  const positions: number[] = [],
    phases: number[] = [];
  for (let n = 0; n < 25; n++) {
    for (const sign of [-1, 1]) {
      positions.push(
        0,
        0,
        -0.28,
        sign * 0.32,
        0.09,
        0,
        0,
        0,
        0.11,
        sign * 0.32,
        0.09,
        0,
        sign * 0.68,
        0,
        0.18,
        0,
        0,
        0.11,
        0,
        0,
        -0.24,
        0,
        0,
        0.25,
        sign * 0.081,
        -0.07,
        0,
      );
      for (let k = 0; k < 9; k++) phases.push(n);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("bird", new T.Float32BufferAttribute(phases, 1));
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { time },
    vertexShader: `
      attribute float bird;
      uniform float time;
      varying float depth;
      void main() {
        float phase=time*(.106+.027*sin(bird))+bird*3.35;
        float cs=cos(phase),sn=sin(phase);
        vec3 p=position;
        float beat=sin(time*6.+bird)*smoothstep(-.2,.9,sin(time*1.2+bird));
        p.y+=abs(p.x)*beat*.57+p.x*.22;
        p.xz=mat2(cs,sn,-sn,cs)*p.xz;
        vec3 center=bird<12.?vec3(6.,9.,-52.):vec3(98.,12.,3.);
        center.xz+=vec2(cs,sn)*(14.+mod(bird*2.81,26.));
        center.y+=sin(phase*3.+bird)*2.+cos(bird)*2.8;
        vec4 eye=modelViewMatrix*vec4(center+p,1.);
        gl_Position=projectionMatrix*eye;
        depth=-eye.z;
      }`,
    fragmentShader: `
      varying float depth;
      void main(){
        gl_FragColor=vec4(mix(vec3(.045,.042,.037),vec3(.52,.618,.674),smoothstep(48.,191.,depth)),1.);
        #include <colorspace_fragment>
      }`,
  });
  const birds = new T.Mesh(geometry, material);
  birds.frustumCulled = false;
  return birds;
}
