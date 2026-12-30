import * as T from "three";
import type { Empire } from "./empire";
import type { SwimMotion } from "./motion";
import { skyGLSL, type atmosphere } from "./atmosphere";
import { swells } from "./swell";
import { ships, islands, distance } from "./world";
import type { reflections } from "./reflection";

// Bake a periodic slope / breaking foam texture once. Mipmaps keep the
// horizon stable and replace many layers of noise per fragment on mobile.
function windMap() {
  const n = 256,
    height = new Float32Array(n * n);
  let seed = 61259;
  for (let size = 8; size <= 128; size *= 2) {
    const grid = new Float32Array(size * size);
    for (let i = 0; i < grid.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      grid[i] = (seed / 4294967296 - 0.5) * Math.pow(8 / size, 0.91);
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = (i * size) / n,
          y = (j * size) / n;
        const a = Math.floor(x),
          b = Math.floor(y),
          c = (a + 1) % size,
          d = (b + 1) % size;
        const u = x - a,
          v = y - b,
          s = u * u * (3 - 2 * u),
          t = v * v * (3 - 2 * v);
        const h0 = grid[b * size + a] * (1 - s) + grid[b * size + c] * s;
        const h1 = grid[d * size + a] * (1 - s) + grid[d * size + c] * s;
        height[j * n + i] += h0 * (1 - t) + h1 * t;
      }
  }
  const data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      data[i * 4] = 128 + 680 * (height[y * n + ((x + 1) % n)] - height[y * n + ((x + n - 1) % n)]);
      data[i * 4 + 1] = 128 + 680 * (height[((y + 1) % n) * n + x] - height[((y + n - 1) % n) * n + x]);
      data[i * 4 + 2] = 128 + 218 * height[i];
      data[i * 4 + 3] = 255;
    }
  const map = new T.DataTexture(new Uint8Array(data.buffer), n, n);
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

// Spray follows ballistic arcs from the bow and propellers. All droplets
// share one static buffer and use the same wave phase as the surface.
function boatSpray(uniforms: Record<string, T.IUniform>) {
  const geometry = new T.BufferGeometry();
  const seeds = new Float32Array(512 * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  geometry.setAttribute("position", new T.BufferAttribute(seeds, 3));
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float time;
      uniform vec4 stern;
      uniform vec4 waves[4];
      varying float opacity;
      void main() {
        float power=smoothstep(2.,13.,stern.w);
        float age=fract(position.z+time*(1.24+position.y*.96));
        float side=sign(position.x-.5);
        float spread=abs(position.x*2.-1.);
        float aft=step(.67,position.y);
        float x=mix(1.61,.66,aft)+spread*.31+age*power*(.73+1.61*spread);
        float z=mix(-2.35,4.29,aft)+position.z*1.4+age*(.6+.39*stern.w);
        vec2 p=stern.xy+mat2(cos(stern.z),sin(stern.z),-sin(stern.z),cos(stern.z))*vec2(x*side,z);
        float y=0.;
        for (int i=0;i<4;i++) y+=sin(dot(p,waves[i].xy)+time*waves[i].z)*waves[i].w;
        y*=.215+.785*smoothstep(-2.,53.,p.x);
        y+=.01+age*(1.-age)*power*(.56+2.65*position.z*position.z);
        gl_Position=projectionMatrix*viewMatrix*vec4(p.x,y,p.y,1.);
        gl_PointSize=clamp((29.+95.*position.y)*(.43+age)/max(.1,gl_Position.w),1.,17.);
        opacity=power*(1.-age)*(.78-.27*aft);
      }`,
    fragmentShader: `
      varying float opacity;
      void main(){
        vec2 delta=2.*gl_PointCoord-1.;
        gl_FragColor=vec4(.88,.97,1.,opacity*(1.-smoothstep(.0,1.,dot(delta,delta))));
        #include <colorspace_fragment>
      }`,
  });
  const spray = new T.Points(geometry, material);
  spray.frustumCulled = false;
  return spray;
}

export function ocean(
  light: ReturnType<typeof atmosphere>["uniforms"],
  mirror: ReturnType<typeof reflections>["uniforms"],
) {
  // Sub-metre spacing near the camera, stretching out past the far plane.
  const geometry = new T.PlaneGeometry(2, 2, 212, 212);
  const positions = geometry.attributes.position;
  const spread = (u: number) => 39 * u + 342 * u ** 5;
  for (let i = 0; i < positions.count; i++)
    positions.setXYZ(i, spread(positions.getX(i)), 0, -spread(positions.getY(i)));
  const wind = windMap();
  const uniforms = {
    ...light,
    ...mirror,
    wind: { value: wind },
    waves: { value: swells.map((w) => new T.Vector4(...w)) },
    detail: { value: 2 },
    stern: { value: new T.Vector4() },
    swimmer: { value: new T.Vector4() },
    crawl: { value: -1 },
    coast: { value: islands.map((a) => new T.Vector3(a.x, a.z, a.r)) },
    hulls: { value: [new T.Vector4(), new T.Vector4()] },
    spans: { value: [new T.Vector2(), new T.Vector2()] },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `
      uniform float time;
      uniform vec4 waves[4];
      uniform vec3 coast[3];
      varying vec3 pos;
      varying vec2 slope;
      varying vec2 depth;
      void main(){
        pos=(modelMatrix*vec4(position,1.)).xyz;
        float exposure=.215+.785*smoothstep(-2.,53.,pos.x);
        slope=vec2(0.);
        for(int i=0;i<4;i++){
          vec4 w=waves[i];
          float angle=dot(pos.xz,w.xy)+time*w.z;
          pos.y+=sin(angle)*w.w*exposure;
          slope-=w.xy*w.w*cos(angle)*exposure;
        }
        float shore=pos.x+9.;
        for(int i=0;i<3;i++) shore=min(shore,length(pos.xz-coast[i].xy)-coast[i].z);
        depth=vec2(shore,exposure);
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }`,
    fragmentShader: `
      ${skyGLSL}
      uniform float detail;
      uniform sampler2D wind;
      uniform vec4 stern;
      uniform vec4 swimmer;
      uniform float crawl;
      uniform vec4 hulls[2];
      uniform vec2 spans[2];
      uniform sampler2D reflected;
      uniform mat4 reflectionVP;
      uniform bool hasReflection;
      varying vec3 pos;
      varying vec2 slope;
      varying vec2 depth;
      void main() {
        vec3 v=cameraPosition-pos;
        float range=length(v);
        v/=max(.001,range);
        vec2 p=pos.xz;
        float t=time;
        vec2 q=mat2(.83,-.56,.56,.83)*p;
        vec3 a=texture2D(wind,q*vec2(.030,.057)+vec2(t*.012,-t*.021)).xyz;
        vec3 b=texture2D(wind,p*vec2(.109,.137)+vec2(-t*.027,t*.031)+a.xy*.011).xyz;
        vec2 ripples=(a.xy-.5)*.32+(b.xy-.5)*.18;
        if(detail>=1.) ripples+=(texture2D(wind,q*vec2(.34,.68)+t*.053).xy-.5)*.09;
        vec2 lateral=slope+ripples;
        vec3 n=normalize(vec3(lateral.x,1.,lateral.y));
        vec3 r=reflect(-v,n);
        float fresnel=pow(1.-clamp(dot(n,v),0.,1.),4.);
        r.y=abs(r.y);
        vec3 env=skyLight(r);
        if(hasReflection) {
          vec4 clip=reflectionVP*vec4(p.x,0.,p.y,1.);
          vec2 uv=.5+.5*clip.xy/max(.01,clip.w);
          uv+=vec2(lateral.x,-lateral.y)*vec2(.095,.31);
          float fade=clamp((.5-max(abs(uv.x-.5),abs(uv.y-.5)))*17.,0.,1.);
          vec4 scene=texture2D(reflected,uv);
          env=mix(env,scene.rgb,scene.a*fade*.94);
        }
        float shelf=1.-smoothstep(1.,36.,depth.x+pos.y*3.+a.b*3.);
        float light=clamp(.46+.44*pos.y+.45*dot(n,sun)+.20*(a.z-.5),0.,1.);
        vec3 deep=mix(vec3(.002,.032,.075),vec3(.002,.148,.169),light);
        vec3 shallows=mix(vec3(.003,.19,.195),vec3(.035,.47,.34),light);
        vec3 col=mix(deep,shallows,shelf);
        col+=vec3(.002,.19,.126)*smoothstep(.32,.9,pos.y)*max(0.,dot(sun,v)*-.9);
        col=mix(col,env*.88,.073+.62*fresnel);
        float glint=max(0.,dot(r,sun));
        col+=vec3(1.,.713,.31)*(.16*pow(glint,45.)+.56*pow(glint,330.)+3.3*pow(glint,2100.));
        vec2 delta=p-stern.xy;
        vec2 boat=mat2(cos(stern.z),-sin(stern.z),sin(stern.z),cos(stern.z))*delta;
        float wash=abs(boat.x)-1.72+smoothstep(-2.2,-.3,-boat.y-4.)*1.27;
        float hull=max(wash,abs(boat.y)-3.95);
        float speed=clamp(stern.w/11.,0.,1.);
        float transom=max(0.,boat.y-1.);
        float wake=abs(abs(boat.x)-1.69-transom*.257);
        float foam=(1.-smoothstep(-.35,.63,hull))*.65;
        foam+=speed*smoothstep(-3.8,.4,boat.y)*(1.-smoothstep(4.,26.,boat.y))*
          ((1.-smoothstep(.02,1.45,wake))+(1.-smoothstep(.12,3.2,abs(boat.x)))*smoothstep(3.7,4.4,boat.y));
        float contact=min(hull,depth.x);
        for(int i=0;i<2;i++){
          vec2 off=p-hulls[i].xy;
          vec2 ship=vec2(dot(off,hulls[i].zw),dot(off,vec2(-hulls[i].w,hulls[i].z)));
          float k=length(ship/spans[i]);
          float side=(k-1.)*spans[i].x;
          contact=min(contact,side);
          foam+=.75*(1.-smoothstep(.1,1.4,side));
        }
        if(crawl>=0.){
          vec2 off=p-swimmer.xy;
          float radius=length(off);
          if(radius<3.){
            float aft=-dot(off,swimmer.zw);
            float side=abs(dot(off,vec2(-swimmer.w,swimmer.z)));
            float trail=abs(side-.26-.19*aft+.19*ripples.x);
            float wash=crawl*smoothstep(-.25,.28,aft)*(1.-smoothstep(.25,2.05,aft));
            foam+=.31*wash*(1.-smoothstep(.015,.19,trail));
            foam+=(.22+.12*crawl)*(1.-smoothstep(.025,.18,abs(radius-.37+.4*ripples.y)));
            col+=vec3(.012,.062,.057)*wash*(1.-smoothstep(.12,.76,side));
            col*=.65+.35*smoothstep(.14,.52,radius);
          }
        }
        col*=.29+.71*smoothstep(-.5,2.1,contact);
        foam+=1.-smoothstep(.04,1.62,depth.x+pos.y);
        foam+=.74*smoothstep(.50,.92,pos.y+b.z*.16);
        float f=texture2D(wind,q*.31+ripples*.46+t*.034).z;
        float foamPattern=.41*a.z+.40*b.z+.46*f-.135;
        if(detail>=1.)foamPattern+=.35*(texture2D(wind,q*.72+ripples*.8-t*.06).z-.5);
        float coverage=smoothstep(.55,1.11,foamPattern+min(foam,.94)*.55)*min(foam*2.,1.);
        col=mix(col,vec3(.76,.916,.852)*(.67+.44*foamPattern),coverage);
        col=mix(col,mix(vec3(.44,.64,.73),vec3(1.,.64,.3),pow(max(0.,dot(sun,-v)),14.)),smoothstep(105.,330.,range)*.87);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const spray = boatSpray(uniforms);
  mesh.add(spray);
  return {
    mesh,
    update(t: number, s: Empire, eye: T.Vector3, tier: number, reduced: boolean, swim: SwimMotion) {
      mesh.position.set(eye.x, 0, eye.z);
      const b = s.boat;
      spray.visible = !reduced && tier > 0 && b.speed > 2 && distance(b, eye) < 48;
      light.time.value = t;
      uniforms.detail.value = tier;
      uniforms.crawl.value = s.player.mode === "swim" ? swim.effort : -1;
      if (s.player.mode === "swim") {
        uniforms.swimmer.value.set(s.player.x, s.player.z, Math.sin(swim.yaw), -Math.cos(swim.yaw));
      }
      uniforms.stern.value.set(b.x, b.z, b.yaw, Math.abs(b.speed));
      let first = -1,
        second = -1,
        near = Infinity,
        next = Infinity;
      for (let i = 0; i < s.ships.length; i++) {
        const a = s.ships[i];
        if (a.respawn) continue;
        const d = distance(a, eye);
        if (d < near) {
          second = first;
          next = near;
          first = i;
          near = d;
        } else if (d < next) {
          second = i;
          next = d;
        }
      }
      for (let j = 0; j < 2; j++) {
        const i = j === 0 ? first : second;
        const a = s.ships[i],
          shape = ships[i];
        const hull = uniforms.hulls.value[j],
          span = uniforms.spans.value[j];
        if (a) {
          hull.set(a.x, a.z, Math.cos(a.yaw), Math.sin(a.yaw));
          span.set(shape.w * 0.56, shape.d * 0.51);
        } else {
          hull.set(1000, 1000, 1, 0);
          span.set(1, 1);
        }
      }
    },
    dispose() {
      spray.material.dispose();
      wind.dispose();
      material.dispose();
    },
  };
}
