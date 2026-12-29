import * as T from "three";
import type { Boat } from "./empire";

// Match the two long waves in deckHeight, then perturb only the lighting
// normal with finer wind ripples so detail changes cannot move a swimmer.
export function ocean(sky: T.Texture) {
  const geometry = new T.PlaneGeometry(480, 480, 240, 240);
  geometry.rotateX(-Math.PI / 2);
  const uniforms = {
    time: { value: 0 },
    detail: { value: 2 },
    sky: { value: sky },
    stern: { value: new T.Vector4() },
    sun: { value: new T.Vector3(0.47, 0.58, -0.68).normalize() },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `
   uniform float time;
   varying vec3 pos;
   varying float crest;
   void main(){
    pos=(modelMatrix*vec4(position,1.)).xyz;
    crest=sin(pos.x*.62+pos.z*.33+time*1.85)*.075+sin(pos.z*.79-pos.x*.27+time*1.55)*.055;
    pos.y+=crest;
    gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
   }`,
    fragmentShader: `
   uniform float detail;
   uniform float time;
   uniform sampler2D sky;
   uniform vec4 stern;
   uniform vec3 sun;
   varying vec3 pos;
   varying float crest;
   float hash(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*.1031);
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
   }
   float noise(vec2 p){
    vec2 i=floor(p),u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);
   }
   vec2 ripple(vec2 p,float t){
    vec2 q=vec2(p.x+p.y*.29,p.y*2.4);
    float a=noise(q+vec2(t,-t*.5)),b=noise(q*1.23+vec2(-t,t*.4));
    return vec2(a-.5,b-.5);
   }
   void main(){
    vec3 view=normalize(cameraPosition-pos);
    float range=length(cameraPosition-pos);
    vec2 p=pos.xz;
    float a=cos(p.x*.62+p.y*.33+time*1.85),b=cos(p.y*.79-p.x*.27+time*1.55);
    vec2 n=vec2(-.05*a+.015*b,-.025*a-.042*b);
    n+=ripple(p*1.5,time*.47)*.34;
    if(detail>=1.)n+=ripple(p*4.7,time*.93)*.17;
    if(detail>=2.)n+=ripple(p*12.3,time*1.6)*.086;
    if(detail>=3.)n+=ripple(p*27.3,time*1.9)*.054;
    vec3 norm=normalize(vec3(n.x,1.,n.y));
    vec3 r=reflect(-view,norm);
    vec2 uv=vec2(atan(r.z,r.x)*.159155+.5,asin(clamp(abs(r.y),0.,1.))*.31831+.5);
    vec3 reflection=texture2D(sky,uv).rgb;
    float F=pow(1.-max(0.,dot(norm,view)),4.);
    float shelf=1.-smoothstep(-8.,28.,p.x);
    vec3 base=mix(vec3(.003,.089,.135),vec3(.006,.235,.207),shelf);
    base*=1.+crest*1.18+n.y*.85;
    vec3 col=mix(base,reflection*.68,.086+.64*F);
    float spec=max(0.,dot(r,sun));
    col+=vec3(1.,.86,.65)*(pow(spec,66.)*.43+pow(spec,470.)*3.);
    vec2 delta=p-stern.xy;
    vec2 boat=vec2(dot(delta,vec2(cos(stern.z),sin(stern.z))),dot(delta,vec2(-sin(stern.z),cos(stern.z))));
    col*=.64+.36*smoothstep(1.6,3.1,length(boat*vec2(1.,.51)));
    float froth=noise(p*4.+time*.84)*.72+noise(p*10.-time)*.33;
    float wakes=(1.-smoothstep(0.,1.28,abs(abs(boat.x)-1.8-max(0.,boat.y-1.)*.23)))*smoothstep(-3.5,1.,boat.y)*(1.-smoothstep(3.,18.,boat.y));
    wakes+=smoothstep(3.8,4.3,boat.y)*(1.-smoothstep(0.,2.2,abs(boat.x)))*(1.-smoothstep(4.,13.,boat.y));
    float foam=(detail<1.?.38:1.)*clamp(stern.w/7.,0.,1.)*wakes;
    foam+=1.-smoothstep(0.,.95,abs(p.x+9.));
    col=mix(col,vec3(.72,.94,.93),smoothstep(.34,.91,froth)*clamp(foam,0.,1.));
    col=mix(col,vec3(.55,.74,.84),smoothstep(94.,294.,range));
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return {
    mesh,
    update(t: number, b: Boat, eye: T.Vector3, tier: number) {
      mesh.position.set(Math.floor(eye.x / 2) * 2, 0, Math.floor(eye.z / 2) * 2);
      uniforms.time.value = t;
      uniforms.detail.value = tier;
      uniforms.stern.value.set(b.x, b.z, b.yaw, Math.abs(b.speed));
    },
  };
}
