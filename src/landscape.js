// The valley itself: sky, mountains, trees, banks and water. Used by the valley and the mirror scenes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { count, rand, shared } from './points.js';

const V = THREE.Vector3;
const { lerp, smoothstep } = THREE.MathUtils;
export const col = hex => new THREE.Color(hex);
export const between = (a, b) => a + rand() * (b - a);

export const palettes = {
  gold: { top: 0x4a2a6e, mid: 0xc8527a, low: 0xffa63c, sun: 0xfff0b0, far: 0xa0507a, near: 0x4a2044, fog: 0xd9786a, water: 0x2a1c2c },
  dusk: { top: 0x1c1248, mid: 0x6a3a86, low: 0xf08a62, sun: 0xffe2b0, far: 0x66407e, near: 0x2c1640, fog: 0x8a5286, water: 0x180f2a },
};

const noise = /* glsl */`
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}`;
const skyColor = /* glsl */`
uniform vec3 uTop, uMid, uLow, uSun;
const vec3 sunDir = normalize(vec3(0.0, 0.075, -1.0));
vec3 skyColor(vec3 d) {
  float h = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(uLow, uMid, smoothstep(0.02, 0.22, h));
  c = mix(c, uTop, smoothstep(0.18, 0.6, h));
  float near = max(dot(d, sunDir), 0.0);
  return c + uSun * (pow(near, 90.0) * 0.2 + smoothstep(0.9993, 0.9996, near) * 1.1);
}`;
const skyUniforms = p => ({ uTop: { value: col(p.top) }, uMid: { value: col(p.mid) }, uLow: { value: col(p.low) }, uSun: { value: col(p.sun) } });

export function createSky(palette) {
  return new THREE.Mesh(new THREE.SphereGeometry(70, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { ...skyUniforms(palette), uTime: shared.uTime },
    vertexShader: `varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime; varying vec3 vDir;
      ${noise} ${skyColor}
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = skyColor(d);
        vec2 q = vec2(d.x * 3.0 + uTime * 0.004, d.y * 16.0);
        float n = noise(q) * 0.6 + noise(q * 2.7) * 0.3 + noise(q * 6.1) * 0.1;
        float cloud = smoothstep(0.52, 0.78, n) * smoothstep(0.04, 0.14, d.y) * smoothstep(0.55, 0.25, d.y);
        c = mix(c, mix(uMid, uLow, 0.65) * 1.1, cloud * 0.75);
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
}

// A painted ridge: a jagged strip whose colour melts into the haze at its foot.
function ridge(z, height, gap, color, haze, phase) {
  const n = 160, pos = [], colors = [], index = [];
  for (let i = 0; i <= n; i++) {
    const x = lerp(-70, 70, i / n);
    const jag = 0.62 + 0.24 * Math.sin(x * 0.23 + phase) + 0.14 * Math.sin(x * 0.71 + phase * 3) + 0.05 * Math.sin(x * 2.3);
    const top = height * jag * lerp(0.08, 1, smoothstep(Math.abs(x), gap * 0.4, gap * 2.6));
    pos.push(x, -0.5, z, x, top, z);
    const tip = col(color);
    colors.push(haze.r, haze.g, haze.b, tip.r, tip.g, tip.b);
    if (i < n) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(index);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
}

export function instances(geometry, material, n, place) {
  const mesh = new THREE.InstancedMesh(geometry, material, n), o = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
    const color = place(o, i);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    if (color) mesh.setColorAt(i, color);
  }
  mesh.frustumCulled = false;
  return mesh;
}

function pines() {
  const tiers = [0, 1, 2, 3].map(i => new THREE.ConeGeometry(0.62 - i * 0.12, 1.1, 7).translate(0, 0.7 + i * 0.5, 0));
  return instances(mergeGeometries(tiers), new THREE.MeshBasicMaterial(), count(520), (o, i) => {
    const side = i % 2 ? 1 : -1, z = between(-38, -6), edge = 6.8 + (z + 38) * 0.03;
    const out = rand() * rand() * 22;
    o.position.set(side * (edge + out), out * 0.2 - 0.2, z);
    o.scale.setScalar(between(0.8, 1.7));
    return col(0x3a1830).lerp(col(0x6a3050), rand());
  });
}

const blossom = () => new THREE.CircleGeometry(0.11, 5);

function sakura() {
  const group = new THREE.Group(), trunk = [], canopies = [];
  const limb = (from, to, r0, r1) => {
    const d = to.clone().sub(from);
    const g = new THREE.CylinderGeometry(r1, r0, d.length(), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), d.clone().normalize()));
    return g.translate(...from.clone().addScaledVector(d, 0.5).toArray());
  };
  const spots = [[-5.6, -4], [6.0, -7], [-7.2, -12], [5.6, -15], [-6.0, -21], [7.4, -23], [-8, 1], [8.2, 0]];
  for (const [x, z] of spots) {
    const base = new V(x, 0, z), fork = new V(x + between(-0.2, 0.2), 1.1, z);
    trunk.push(limb(base, fork, 0.2, 0.13));
    for (let i = 0; i < 4; i++) {
      const tip = new V(x + between(-1.5, 1.5), between(1.9, 2.9), z + between(-0.9, 0.9));
      trunk.push(limb(fork, tip, 0.09, 0.03));
      canopies.push(tip);
    }
  }
  group.add(new THREE.Mesh(mergeGeometries(trunk), new THREE.MeshBasicMaterial({ color: 0x2a0f18 })));
  const petals = count(15000);
  group.add(instances(blossom(), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: 0x4a1426 }), petals, (o, i) => {
    const c = canopies[i % canopies.length];
    const a = rand() * 6.283, e = Math.acos(between(-1, 1)), r = Math.cbrt(rand()) * 0.95;
    o.position.set(c.x + Math.sin(e) * Math.cos(a) * r * 1.15, c.y + Math.cos(e) * r * 0.6, c.z + Math.sin(e) * Math.sin(a) * r);
    o.rotation.set(between(-1, 1), between(-1, 1), rand() * 6);
    o.scale.setScalar(between(0.7, 1.5));
    return col(0xe4588c).lerp(col(0xffd0de), rand() * rand() + (o.position.y - c.y) * 0.25);
  }));
  return group;
}

// low banks on both sides, sprinkled with flowers
function banks() {
  const group = new THREE.Group();
  const land = new THREE.MeshLambertMaterial({ color: 0x3a3a24 });
  for (const side of [-1, 1]) {
    const bank = new THREE.Mesh(new THREE.BoxGeometry(30, 0.3, 50), land);
    bank.position.set(side * 20.2, -0.05, -14);
    group.add(bank);
  }
  group.add(instances(blossom(), new THREE.MeshLambertMaterial({ emissive: 0x35101c, side: THREE.DoubleSide }), count(5000), (o, i) => {
    const side = i % 2 ? 1 : -1;
    o.position.set(side * (5.2 + rand() * rand() * 6), between(0.1, 0.28), between(-34, 9));
    o.rotation.set(-1.2 + between(-0.4, 0.4), 0, rand() * 6);
    return col(0xd4608e).lerp(col(0xffc4a0), rand());
  }));
  return group;
}

// Everything above the water line, so the mirror scene can flip it as one.
export function createLandscape(palette) {
  const world = new THREE.Group(), haze = col(palette.fog);
  const sun = new THREE.DirectionalLight(palette.low, 2.4);
  sun.position.set(0.2, 0.6, -1);
  const fill = new THREE.DirectionalLight(0xffd8e0, 0.9);
  fill.position.set(-0.3, 0.8, 1);
  world.add(createSky(palette),
    ridge(-52, 24, 4, palette.far, haze, 1.3), ridge(-44, 13, 6, palette.near, haze.clone().multiplyScalar(0.8), 4.1),
    pines(), banks(), sakura(), sun, fill, new THREE.HemisphereLight(0xffc0d0, 0x302030, 1.3));
  return world;
}

export const fogFor = palette => new THREE.Fog(palette.fog, 14, 60);

export function createWater(palette, reflection) {
  const ripples = Array.from({ length: 6 }, () => new V(0, 0, -100));
  const material = new THREE.ShaderMaterial({
    defines: reflection ? { MIRROR: '' } : {},
    uniforms: { ...skyUniforms(palette), uTime: shared.uTime, uDeep: { value: col(palette.water) }, uMap: { value: reflection }, uRipples: { value: ripples } },
    vertexShader: `varying vec3 vW;
      void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: `uniform float uTime; uniform vec3 uDeep, uRipples[6]; uniform sampler2D uMap; varying vec3 vW;
      ${noise} ${skyColor}
      void main() {
        vec2 w = vW.xz;
        vec2 slope = vec2(noise(w * vec2(0.9, 2.2) + uTime * 0.25) - 0.5, noise(w * vec2(1.1, 2.6) - uTime * 0.2) - 0.5) * 0.05;
        float ring = 0.0;
        for (int i = 0; i < 6; i++) {
          float age = uTime - uRipples[i].z;
          if (age < 0.0 || age > 4.0) continue;
          vec2 away = w - uRipples[i].xy;
          float r = length(away), x = r - age * 1.3;
          float wave = sin(x * 14.0) * exp(-x * x * 5.0) * (1.0 - age / 4.0);
          slope += away / max(r, 0.001) * wave * 0.16;
          ring += max(wave, 0.0);
        }
        vec3 view = normalize(vW - cameraPosition);
        float fres = pow(1.0 - abs(view.y), 4.0);
#ifdef MIRROR
        vec2 screen = gl_FragCoord.xy / vec2(textureSize(uMap, 0));
        vec3 c = texture2D(uMap, screen + slope * vec2(0.25, 0.5)).rgb;
        c = mix(uDeep, c, 0.55 + 0.4 * fres);
#else
        vec3 r = reflect(view, normalize(vec3(slope.x, 1.0, slope.y)));
        vec3 c = mix(uDeep, skyColor(r) * 0.75, 0.18 + 0.82 * fres);
#endif
        float glint = smoothstep(0.7, 0.95, noise(w * vec2(14.0, 34.0) + uTime * vec2(0.4, -0.7)));
        c += uSun * glint * exp(-w.x * w.x / (1.0 + abs(w.y) * 0.12)) * 0.3;
        gl_FragColor = vec4(c + uSun * ring * 0.35, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), material);
  mesh.rotation.x = -Math.PI / 2;
  let next = 0;
  mesh.ripple = (x, z, t) => ripples[next++ % ripples.length].set(x, z, t);
  return mesh;
}
