import * as THREE from 'three';
import { Cloud, count, rand, shared } from './points.js';
import { col, between, instances } from './landscape.js';
import { glow } from './rose.js';

const V = THREE.Vector3;
const { lerp, smoothstep } = THREE.MathUtils;

const deep = col(0x04242a), shallow = col(0x2a8c84);
// everything underwater fades into the same blue-green with distance
const murk = /* glsl */`
uniform vec3 uDeep, uShallow;
vec3 water(vec3 dir) { return mix(uDeep, uShallow, smoothstep(-0.35, 0.75, dir.y)); }
vec3 sink(vec3 c, vec3 world) {
  vec3 ray = world - cameraPosition;
  return mix(c, water(normalize(ray)), smoothstep(4.0, 20.0, length(ray)));
}`;
const base = { uDeep: { value: deep }, uShallow: { value: shallow }, uTime: shared.uTime };

function surface(nu, nv, f, color, alpha) {
  const pos = [], colors = [], index = [], p = new V();
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      f(u, v, p);
      pos.push(p.x, p.y, p.z);
      colors.push(...color(u, v, p).toArray(), alpha(u, v));
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + nu + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  g.setIndex(index);
  return g;
}

// A koi facing +x: nose at x = 0.5, tail fan trailing past x = -0.5.
function koi(seed) {
  const orange = col(seed % 3 === 2 ? 0xd9261a : 0xff6a14), white = col(0xe8d8c8);
  const patch = (x, a) => (Math.sin(x * 9 + seed * 2.1) + Math.sin(x * 4 + a * 2 + seed * 5.3) + Math.sin(a * 3 + seed) > 0.35 ? orange : white);
  const girth = t => 0.17 * Math.pow(Math.sin(Math.PI * Math.min(0.08 + t * 0.84, 1)), 0.8) * (0.55 + 0.45 * t) + 0.004;
  const group = new THREE.Group();
  const material = new THREE.ShaderMaterial({
    uniforms: { ...base, uSeed: { value: seed } }, vertexColors: true, transparent: true, side: THREE.DoubleSide,
    vertexShader: `uniform float uTime, uSeed; varying vec4 vColor; varying vec3 vW;
      void main() {
        vec3 p = position;
        float back = clamp(0.5 - p.x, 0.0, 1.6);
        p.z += sin(uTime * 4.0 + uSeed - back * 4.0) * back * back * 0.13;
        vColor = color;
        vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `varying vec4 vColor; varying vec3 vW; ${murk}
      void main() { gl_FragColor = vec4(sink(vColor.rgb, vW), vColor.a); }`,
  });
  const add = (g, order) => {
    const m = new THREE.Mesh(g, material);
    m.renderOrder = order;
    group.add(m);
  };
  add(surface(36, 20, (u, v, o) => {
    const a = v * 6.283, r = girth(u);
    return o.set(u - 0.5, Math.sin(a) * r, Math.cos(a) * r * 0.75);
  }, (u, v, p) => {
    const a = v * 6.283;
    if (u > 0.86 && u < 0.91 && Math.abs(Math.cos(a)) > 0.85 && Math.sin(a) > 0) return col(0x0a0a0c);
    return patch(p.x, a).clone().multiplyScalar(0.55 + 0.5 * (Math.sin(a) * 0.5 + 0.5));
  }, () => 1), 0);
  const veil = (u, v) => (0.75 - v * 0.55) * (0.75 + 0.25 * Math.sin(u * 60));
  const fin = (f, order = 1) => add(surface(24, 8, f, (u, v) => orange.clone().lerp(white, v * 0.85), veil), order);
  // forked, flowing tail
  fin((u, v, o) => {
    const s = u * 2 - 1, reach = v * (0.42 + 0.22 * s * s);
    return o.set(-0.46 - reach, s * (0.03 + v * 0.3), 0.05 * Math.sin(s * 5) * v);
  });
  // back fin
  fin((u, v, o) => o.set(0.18 - u * 0.45 - v * 0.14, girth(0.68 - u * 0.45) * 0.9 + v * 0.14 * Math.sin(Math.PI * (u * 0.8 + 0.1)), 0));
  for (const side of [-1, 1]) {
    fin((u, v, o) => o.set(0.2 - v * 0.3 - u * 0.08, -0.07 - v * 0.08, side * (0.09 + v * (0.14 + u * 0.1))));
  }
  return group;
}

function room() {
  return new THREE.Mesh(new THREE.SphereGeometry(40, 32, 24), new THREE.ShaderMaterial({
    uniforms: base, side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vDir; ${murk}
      void main() { gl_FragColor = vec4(water(normalize(vDir)), 1.0); }`,
  }));
}

function floor() {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShaderMaterial({
    uniforms: base,
    vertexShader: `varying vec3 vW; void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: `uniform float uTime; varying vec3 vW; ${murk}
      void main() {
        vec2 q = vW.xz * 1.7;
        for (int i = 1; i < 4; i++) q += sin(q.yx * 0.9 + uTime * 0.5 + float(i)) * 0.55;
        float caustic = pow(1.0 - abs(sin(q.x) * sin(q.y)), 7.0);
        vec3 c = vec3(0.03, 0.12, 0.1) + vec3(0.25, 0.55, 0.45) * caustic * 0.4;
        gl_FragColor = vec4(sink(c, vW), 1.0);
      }`,
  }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -3.2;
  return mesh;
}

function weeds() {
  const g = new THREE.PlaneGeometry(0.11, 1, 1, 12).translate(0, 0.5, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - p.getY(i) * 0.85));
  const material = new THREE.ShaderMaterial({
    uniforms: base, side: THREE.DoubleSide,
    vertexShader: `uniform float uTime; varying vec3 vW; varying float vH;
      void main() {
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        w.x += sin(uTime * 0.9 + w.z * 2.0 + position.y * 3.0) * 0.28 * position.y * position.y;
        vW = w.xyz; vH = position.y;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `varying vec3 vW; varying float vH; ${murk}
      void main() { gl_FragColor = vec4(sink(mix(vec3(0.004, 0.035, 0.02), vec3(0.04, 0.2, 0.08), vH), vW), 1.0); }`,
  });
  return instances(g, material, count(520), o => {
    o.position.set(between(-10, 10), -3.2, between(-18, 2.5));
    o.rotation.y = between(-0.8, 0.8);
    const edge = Math.min(Math.abs(o.position.x) / 4, 1);
    o.scale.set(between(0.8, 1.8), between(0.8, 2.2) + edge * between(0, 2.5), 1);
  });
}

function shafts() {
  const group = new THREE.Group();
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uTime: shared.uTime },
    vertexShader: `varying vec2 vUv; varying float vX; void main() { vUv = uv; vX = (modelMatrix * vec4(position, 1.0)).x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uTime; varying vec2 vUv; varying float vX;
      void main() {
        float side = sin(vUv.x * 3.14159);
        float a = side * side * smoothstep(0.0, 0.9, vUv.y) * (0.6 + 0.4 * sin(uTime * 0.7 + vX * 3.0));
        gl_FragColor = vec4(vec3(0.35, 0.8, 0.7) * a * 0.1, 1.0);
      }`,
  });
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(between(0.5, 1.4), 12), material);
    m.position.set(-5 + i * 2 + between(-0.5, 0.5), 2, between(-9, -3));
    m.rotation.z = -0.35;
    group.add(m);
  }
  return group;
}

export function createKoi() {
  const group = new THREE.Group();
  const bubbles = new Cloud(), up = new V(0, 1, 0);
  for (let i = 0; i < count(350); i++) {
    bubbles.add(new V(between(-6, 6), between(-3, 4), between(-10, 3)), up, col(0x9fe8d8), between(0.01, 0.035));
  }
  const specks = bubbles.build(0.3);
  // each koi swims its own closed loop: centre, radii, height, speed (negative turns the other way)
  const loops = [
    [0.1, 0.5, 1.5, 1.0, -0.25, 0.34], [-0.2, -0.5, 1.9, 1.4, 0.55, -0.27], [0.4, -1.5, 2.6, 1.8, -0.9, 0.22],
    [0, -2.5, 3.2, 2.0, 0.9, -0.2], [-0.8, -1, 1.3, 1.1, -1.5, -0.3], [1.0, -3.5, 2.8, 1.6, 0.1, 0.19],
    [-1.4, -4, 2.2, 2.2, 1.6, 0.24], [0.6, -5, 4.0, 2.0, -0.4, -0.16], [0, 1.2, 1.1, 0.7, 1.15, 0.3],
  ].map(([cx, cz, rx, rz, y, speed], i) => {
    const fish = koi(i + 1);
    fish.scale.setScalar(between(1.0, 1.45));
    group.add(fish);
    return { fish, cx, cz, rx, rz, y, speed, offset: i * 2.4 };
  });
  group.add(room(), floor(), weeds(), shafts(), specks, glow(0x8ff0d8, 9, 5, 0.28, 0, 5.5, -9));

  return {
    group,
    fov: aspect => (aspect < 1 ? 56 : 46),
    camera(camera, p) {
      camera.position.set(0.3 * Math.sin(p * 4), lerp(1.7, -0.6, smoothstep(p, 0, 1)), lerp(6.8, 5.4, p));
      camera.lookAt(0, lerp(-0.6, 0.15, p), -1);
    },
    update(p, t, aspect) {
      const squeeze = Math.min(1, 0.3 + aspect * 0.6);
      for (const { fish, cx, cz, rx, rz, y, speed, offset } of loops) {
        const a = offset + t * speed;
        fish.position.set((cx + Math.cos(a) * rx) * squeeze, y + 0.12 * Math.sin(t * 0.8 + offset), cz + Math.sin(a) * rz);
        fish.rotation.set(0, Math.atan2(-Math.cos(a) * rz * speed, -Math.sin(a) * rx * squeeze * speed), 0.05 * Math.sin(t + offset));
      }
      specks.position.y = 0.15 * Math.sin(t * 0.3);
    },
  };
}
