import { DoubleSide, MeshStandardMaterial } from 'three';

type WhaleSkinRegion = 'body' | 'fin' | 'belly';

const surfaceVaryings = /* glsl */ `
varying vec3 vWhalePoint;
varying vec3 vWhaleSurfaceNormal;
`;

// Two families of refracted wave fronts cross at shallow angles. Their
// envelopes vary independently so that each filament can flare and disappear.
const causticField = /* glsl */ `
float whaleRipple(float phase, float width) {
  float distanceToFront = abs(sin(phase));
  float pixel = min(0.16, fwidth(phase)) * 0.5;
  return 1.0 - smoothstep(width * 0.3, width + pixel, distanceToFront);
}

float whaleNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 dots = dot(i, vec2(31.127, 73.711)) + vec4(0.0, 31.127, 73.711, 104.838);
  vec4 h = fract(sin(dots) * 3287.43);
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
`;

const skinColor = /* glsl */ `
vec3 p = vWhalePoint;
vec3 n = normalize(vWhaleSurfaceNormal);
float dorsal = smoothstep(0.20, 0.92, n.y);
float ventral = smoothstep(0.00, 0.78, -n.y);
vec2 pool = vec2(p.x, p.z - 0.45 * p.y);
vec2 distort = vec2(whaleNoise(pool * 4.8), whaleNoise(pool * 6.2 + 9.1));
vec2 warp = pool + 0.078 * distort + 0.013 * sin(pool.yx * 28.0 + distort * 4.0);
float frontA = dot(warp, vec2(14.0, -31.0)) + 2.7 * sin(dot(warp, vec2(3.2, 5.3)) + distort.x);
float frontB = dot(warp, vec2(26.0, 24.0)) + 3.5 * sin(dot(warp, vec2(3.5, -7.0)) + distort.y);
float flareA = smoothstep(0.23, 0.77, whaleNoise(pool * vec2(5.6, 3.7) + 7.1));
float flareB = smoothstep(0.27, 0.82, whaleNoise(pool * vec2(7.0, 3.1) - 2.4));
float threadA = whaleRipple(frontA, 0.105);
float threadB = whaleRipple(frontB, 0.115);
float core = threadA * flareA + threadB * flareB;
float haze = whaleRipple(frontA, 0.53) * flareA + whaleRipple(frontB, 0.68) * flareB;
float swell = whaleNoise(pool * vec2(2.1, 4.1) - 2.8);
float dapple = whaleNoise(pool * 11.0 + distort);
float lightPool = dorsal * (0.42 + 0.76 * swell);
vec3 pigment = mix(vec3(0.0015, 0.031, 0.21), vec3(0.004, 0.26, 0.66), dorsal);
pigment = mix(pigment, vec3(0.004, 0.115, 0.37), ventral);
pigment *= 0.76 + 0.22 * dapple + 0.21 * swell;

#ifdef WHALE_FIN
  lightPool = (0.11 + 0.89 * smoothstep(-0.10, 0.88, n.y)) * (0.58 + 0.79 * swell);
  pigment += vec3(0.001, 0.055, 0.13) * lightPool;
#endif
#ifdef WHALE_BELLY
  lightPool *= 0.18;
#endif

vec3 waterLight = lightPool * (
  vec3(0.011, 0.20, 0.40) * (dapple + 0.35 * swell)
  + vec3(0.035, 0.45, 0.63) * haze
  + vec3(0.91, 1.20, 1.13) * core
);
diffuseColor.rgb *= pigment + waterLight;
totalEmissiveRadiance += pigment * 0.33 + waterLight * 0.92;
`;

export function createWhaleMaterial(part: WhaleSkinRegion = 'body'): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    roughness: 0.37,
    metalness: 0.05,
    side: DoubleSide,
  });
  material.name = `Whale skin · ${part}`;
  material.defines = { ...material.defines, [`WHALE_${part.toUpperCase()}`]: 1 };
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = surfaceVaryings + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vWhalePoint = position;
       vWhaleSurfaceNormal = normal;`,
    );
    shader.fragmentShader = surfaceVaryings + causticField + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>\n${skinColor}`,
    );
  };
  return material;
}
