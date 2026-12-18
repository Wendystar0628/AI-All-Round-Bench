import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Toon shading kit: stepped gradient maps, wet-specular patch for
// MeshToonMaterial, and inverted-hull outlines.
// ---------------------------------------------------------------------------

export function makeGradientMap(steps) {
  // steps: array of 0..255 luminance values, sampled with NearestFilter
  const data = new Uint8Array(steps.length * 4);
  for (let i = 0; i < steps.length; i++) {
    data[i * 4 + 0] = steps[i];
    data[i * 4 + 1] = steps[i];
    data[i * 4 + 2] = steps[i];
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, steps.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// high-key, low contrast 4-step ramp (default look)
export const GRAD_SOFT = makeGradientMap([128, 180, 226, 255]);
// slightly deeper ramp for objects that need more form
export const GRAD_MID = makeGradientMap([110, 168, 222, 255]);
// strong ramp for small props
export const GRAD_HARD = makeGradientMap([80, 150, 215, 255]);

// Shared uniform objects so every patched material sees the same sun.
export const sunUniform = { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() };

/**
 * Patch a MeshToonMaterial with a posterized Blinn specular term (wet look)
 * and a fresnel sky-rim term. All lighting math happens in view space using
 * three's own directionalLights[0] uniform, so shadows/fog keep working.
 */
export function patchWet(material, opts = {}) {
  const o = Object.assign({
    specColor: new THREE.Color(0xfff6e8),
    specStrength: 0.35,
    shininess: 42,
    specSteps: 3,
    rimColor: new THREE.Color(0xdff2f4),
    rimStrength: 0.16
  }, opts);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSpecColor = { value: o.specColor };
    shader.uniforms.uSpecStrength = { value: o.specStrength };
    shader.uniforms.uShininess = { value: o.shininess };
    shader.uniforms.uSpecSteps = { value: o.specSteps };
    shader.uniforms.uRimColor = { value: o.rimColor };
    shader.uniforms.uRimStrength = { value: o.rimStrength };

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uSpecColor;
uniform float uSpecStrength;
uniform float uShininess;
uniform float uSpecSteps;
uniform vec3 uRimColor;
uniform float uRimStrength;`)
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
{
  vec3 viewDirW = normalize( vViewPosition );
  vec3 nW = normal;
  vec3 lDir = directionalLights[0].direction;
  vec3 hDir = normalize( lDir + viewDirW );
  float ndl = dot( nW, lDir );
  float spec = pow( max( dot( nW, hDir ), 0.0 ), uShininess );
  spec = floor( spec * uSpecSteps + 0.5 ) / uSpecSteps;
  spec *= smoothstep( 0.0, 0.12, ndl ) * uSpecStrength;
  outgoingLight += uSpecColor * spec;
  float fres = pow( 1.0 - clamp( dot( nW, viewDirW ), 0.0, 1.0 ), 3.0 );
  outgoingLight += uRimColor * fres * uRimStrength;
}`
      );
  };
  material.customProgramCacheKey = () => 'wet' + o.specStrength + '_' + o.shininess + '_' + o.specSteps + '_' + o.rimStrength;
  return material;
}

/**
 * Create a MeshToonMaterial with the standard look.
 * params: same as MeshToonMaterial plus:
 *   grad: gradient map (default GRAD_SOFT)
 *   wet: false | object of patchWet options
 */
export function toon(params = {}) {
  const { grad, wet, ...rest } = params;
  const m = new THREE.MeshToonMaterial(rest);
  m.gradientMap = grad || GRAD_SOFT;
  if (wet) patchWet(m, wet === true ? {} : wet);
  return m;
}

// ---------------------------------------------------------------------------
// Outlines: inverted hull with constant world-space thickness.
// ---------------------------------------------------------------------------
const outlineVert = `
uniform float uThickness;
void main() {
  vec3 pos = position + normal * uThickness;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( pos, 1.0 );
}`;
const outlineFrag = `
uniform vec3 uColor;
uniform float uOpacity;
void main() {
  gl_FragColor = vec4( uColor, uOpacity );
}`;

export function makeOutlineMaterial(thickness = 0.035, color = 0x33525c, opacity = 1.0) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uThickness: { value: thickness },
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity }
    },
    vertexShader: outlineVert,
    fragmentShader: outlineFrag,
    side: THREE.BackSide
  });
}

// cached outline materials per thickness/color
const outlineCache = new Map();
export function outlineMat(thickness = 0.035, color = 0x33525c) {
  const key = thickness + '_' + color;
  if (!outlineCache.has(key)) outlineCache.set(key, makeOutlineMaterial(thickness, color));
  return outlineCache.get(key);
}

/**
 * Add an inverted-hull outline child to a mesh.
 * Returns the outline mesh.
 */
export function addOutline(mesh, thickness = 0.035, color = 0x33525c) {
  const om = new THREE.Mesh(mesh.geometry, outlineMat(thickness, color));
  om.renderOrder = (mesh.renderOrder || 0) - 1;
  mesh.add(om);
  return om;
}

// convenience: mesh + outline in one call
export function outlined(geometry, material, thickness = 0.035, color = 0x33525c) {
  const mesh = new THREE.Mesh(geometry, material);
  if (thickness > 0) addOutline(mesh, thickness, color);
  return mesh;
}

// flat unlit color material (for decals, glass tints, glows)
export function flat(color, opts = {}) {
  return new THREE.MeshBasicMaterial(Object.assign({ color }, opts));
}
