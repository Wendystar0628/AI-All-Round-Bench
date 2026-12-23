// 天空：清澈的淡蓝，高处几缕卷云；底座像浮在秋空里，下方渐入暖白的雾。
import { THREE, shader, ENV } from '../core/materials.js';

export function buildSky(scene) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const m = shader({
    depthWrite: false,
    vertexShader: `out vec3 vD; void main(){ vec4 p = inverse(projectionMatrix)*vec4(position.xy, 1.0, 1.0); vD = transpose(mat3(viewMatrix))*(p.xyz/p.w); gl_Position = vec4(position.xy, 1.0, 1.0); }`,
    fragmentShader: `${ENV}
      in vec3 vD; layout(location=0) out vec4 oC; layout(location=1) out vec4 oG;
      void main(){
        vec3 d = normalize(vD); float e = d.y, u = atan(d.x, -d.z)/6.2831853 + 0.5;
        vec3 c = mix(vec3(0.990,0.925,0.820), vec3(0.955,0.950,0.900), smoothstep(-0.95, -0.55, e));
        c = mix(c, vec3(0.790,0.905,0.950), smoothstep(-0.62, -0.30, e));
        c = mix(c, vec3(0.625,0.835,0.945), smoothstep(-0.36, -0.06, e));
        c = mix(c, vec3(0.470,0.730,0.910), smoothstep(-0.06, 0.42, e));
        c = mix(c, vec3(0.330,0.600,0.840), smoothstep(0.35, 1.0, e));
        float w = texture(uBrush, vec2(u*2.0 + uTime*0.0004, e*0.6)).r - 0.5;
        // 卷云：沿风向拉长的薄丝，端头散开
        float h = e + 0.10*sin(u*18.85 + 0.6) + w*0.10;
        float f = textureLod(uBrush, vec2(u*2.0 + uTime*0.0005, h*1.3 + 0.12), 1.5).r;
        float s = textureLod(uBrush, vec2(u*2.0 + h*0.35 + uTime*0.0009, h*7.5), 0.5).r, s2 = textureLod(uBrush, vec2(u*5.0 + h*0.8 + uTime*0.0012, h*21.0), 0.0).r;
        float k = smoothstep(0.56, 0.92, f)*(0.30 + 0.70*smoothstep(0.42, 0.85, s*0.62 + s2*0.38));
        float band = smoothstep(-0.66, -0.34, e)*(1.0 - smoothstep(0.55, 0.95, e));
        float a = (k*0.34 + smoothstep(0.42, 0.62, k)*0.26)*band;
        c = mix(c, vec3(1.0,0.985,0.955), a);
        float sd = dot(d, uSun);
        c += vec3(1.0,0.80,0.46)*(smoothstep(0.60, 1.0, sd)*0.16 + smoothstep(0.93, 0.99, sd)*0.16) ;
        c = mix(c, vec3(1.6,1.45,1.12), smoothstep(0.9985, 0.9990, sd));
        oC = vec4(c, 0.0); oG = vec4(0.5, 0.5, 0.0, 0.0);
      }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 50; mesh.userData = { depth: false, reflect: 3 };
  scene.add(mesh);
}
