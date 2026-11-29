import * as T from "three";

// The water, bottom stones and moving light share one shaded surface and one draw call.
export function paintWater(material: T.MeshStandardMaterial) {
  const time = { value: 0 },
    bloom = { value: 0 };
  material.color.set("#ffffff");
  material.roughness = 0.38;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.pondTime = time;
    shader.uniforms.pondBloom = bloom;
    shader.vertexShader =
      "varying vec2 pondXZ;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\npondXZ = position.xz;",
      );
    shader.fragmentShader =
      `
      varying vec2 pondXZ;
      uniform float pondTime;
      uniform float pondBloom;
      float hashBed(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float bedNoise(vec2 uv){
        vec2 cell=floor(uv), f=fract(uv); f=f*f*(3.-2.*f);
        return mix(mix(hashBed(cell),hashBed(cell+vec2(1.,0.)),f.x),
          mix(hashBed(cell+vec2(0.,1.)),hashBed(cell+vec2(1.)),f.x),f.y);
      }
    ` +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
      vec2 p=pondXZ;
      float edge=length(p/vec2(7.,3.74));
      float shelf=smoothstep(.62,1.04,edge+(.5-bedNoise(p*1.4))*.12);
      float bed=bedNoise(p*.88)*.62+bedNoise(p*3.7)*.38;
      vec3 deep=mix(vec3(.009,.226,.255),vec3(.023,.38,.28),pondBloom);
      vec3 shoreColor=mix(vec3(.20,.63,.40),vec3(.48,.73,.38),bed);
      vec3 lake=mix(deep*(.68+bed*.68),shoreColor,shelf);
      vec2 uv=p*2.7+vec2(pondTime*.092,pondTime*.048);
      uv+=.51*vec2(sin(uv.y*1.32+pondTime*.14),cos(uv.x*1.17-pondTime*.12));
      uv+=.39*vec2(bedNoise(uv*1.5+pondTime*.03),bedNoise(uv.yx*1.2));
      float rays=abs(sin(uv.x*1.34+uv.y*.41)+cos(uv.y*1.52-uv.x*.34));
      float light=(1.-smoothstep(.012,.13,rays))*(.22+.78*bedNoise(p*1.7+pondTime*.045));
      float glint=pow(max(0.,sin(p.x*7.+p.y*16.+sin(p.x*3.+pondTime*.7)+pondTime*.92)),18.)
         *smoothstep(.55,.86,bedNoise(vec2(p.x*1.85,p.y*4.7)-pondTime*.11));
      diffuseColor.rgb=lake+vec3(.105,.19,.105)*light*(.45+.55*shelf)+vec3(.25,.36,.30)*glint;
    `,
      );
  };
  return (seconds: number, algae: number) => {
    time.value = seconds;
    bloom.value = T.MathUtils.clamp((algae - 28) / 62, 0, 1);
  };
}
