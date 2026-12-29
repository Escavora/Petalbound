import * as THREE from 'three';

export const quality = matchMedia('(pointer: coarse)').matches ? 0.55 : 1;
export const count = n => Math.round(n * quality);

// Shared by every point material, so resize and candle flicker are set once.
export const shared = { uScale: { value: 1000 }, uTime: { value: 0 }, uFlicker: { value: 1 } };

// Deterministic random numbers: every visit builds the same scene.
let seed = 7;
export const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const vertexShader = /* glsl */`
attribute vec3 position2, normal2, color;
attribute float size;
uniform float uScale, uMix, uFlicker, uEmit, uScatter, uSize;
varying vec3 vColor;
const vec3 candleL = vec3(-1.55, 1.7, 0.45), candleR = vec3(1.55, 1.35, 0.45);

void main() {
  vec3 p = mix(position, position2, uMix);
  vec3 n = normalize(mix(normal, normal2, uMix));
  // each dot gets its own path in from the dark, some arriving later than others
  vec3 h = fract(sin(vec3(dot(position, vec3(12.99, 78.23, 37.71)), dot(position, vec3(93.99, 67.35, 11.14)),
    dot(position, vec3(43.33, 27.17, 59.82)))) * 43758.55);
  float away = clamp(uScatter * 1.6 - h.x * 0.6, 0.0, 1.0);
  p += (h - 0.5) * vec3(7.0, 8.0, 7.0) * away;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vec3 wn = normalize(mat3(modelMatrix) * n);
  vec3 view = normalize(cameraPosition - world.xyz);
  if (dot(wn, view) < 0.0) wn = -wn;

  float key = max(dot(wn, normalize(vec3(-0.35, 0.75, 0.6))), 0.0);
  float rim = pow(1.0 - max(dot(wn, view), 0.0), 3.0);
  vec3 light = vec3(0.16, 0.12, 0.17) + vec3(1.0, 0.93, 0.88) * key * 0.95;
  for (int i = 0; i < 2; i++) {
    vec3 d = (i == 0 ? candleL : candleR) - world.xyz;
    float att = uFlicker / (1.0 + dot(d, d) * 0.7);
    light += vec3(1.0, 0.55, 0.2) * max(dot(wn, normalize(d)) * 0.7 + 0.3, 0.0) * att * 1.3;
  }
  vColor = color * light + vec3(0.35, 0.25, 0.6) * rim * 0.16 + color * uEmit;

  vec4 mv = viewMatrix * world;
  gl_PointSize = size * uSize * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const fragmentShader = /* glsl */`
varying vec3 vColor;
void main() {
  if (length(gl_PointCoord - 0.5) > 0.5) discard;
  gl_FragColor = vec4(vColor, 1.0);
}`;

export function material(emit = 0) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, uMix: { value: 0 }, uEmit: { value: emit }, uScatter: { value: 0 }, uSize: { value: 1 } },
    vertexShader, fragmentShader,
  });
}

// Collects surface samples. A sample is [position, normal]; `open` is the second pose used by uMix.
export class Cloud {
  constructor() { this.a = { position: [], normal: [], position2: [], normal2: [], color: [], size: [] }; }
  add(pos, nor, color, size, pos2 = pos, nor2 = nor) {
    const a = this.a;
    a.position.push(pos.x, pos.y, pos.z);
    a.normal.push(nor.x, nor.y, nor.z);
    a.position2.push(pos2.x, pos2.y, pos2.z);
    a.normal2.push(nor2.x, nor2.y, nor2.z);
    const j = 0.82 + rand() * 0.36;
    a.color.push(color.r * j, color.g * j, color.b * j);
    a.size.push(size * (0.8 + rand() * 0.4));
  }
  build(emit) {
    const g = new THREE.BufferGeometry();
    for (const [name, data] of Object.entries(this.a)) {
      g.setAttribute(name, new THREE.Float32BufferAttribute(data, name === 'size' ? 1 : 3));
    }
    const points = new THREE.Points(g, material(emit));
    points.frustumCulled = false;
    return points;
  }
  // Sample a parametric surface f(u, v, target) with u, v in 0..1.
  surface(n, f, color, size, f2) {
    const sample = (fn, u, v) => {
      const p = fn(u, v, new THREE.Vector3());
      const du = fn(u + 1e-3, v, new THREE.Vector3()).sub(p);
      const dv = fn(u, v + 1e-3, new THREE.Vector3()).sub(p);
      return [p, du.cross(dv).normalize()];
    };
    const area = (u, v) => {
      const p = f(u, v, new THREE.Vector3());
      return f(u + 1e-3, v, new THREE.Vector3()).sub(p).cross(f(u, v + 1e-3, new THREE.Vector3()).sub(p)).length();
    };
    let max = 0;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) max = Math.max(max, area(i / 8.01, j / 8.01));
    for (let i = 0; i < n; i++) {
      let u, v, tries = 0;
      do { u = rand(); v = rand(); } while (rand() * max > area(u, v) && ++tries < 8);
      const [p, nor] = sample(f, u, v);
      const [p2, nor2] = f2 ? sample(f2, u, v) : [p, nor];
      this.add(p, nor, typeof color === 'function' ? color(u, v) : color, size, p2, nor2);
    }
  }
}
