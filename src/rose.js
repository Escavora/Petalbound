import * as THREE from 'three';
import { Cloud, count, rand, shared } from './points.js';

const V = THREE.Vector3;
const { lerp, smoothstep } = THREE.MathUtils;
const col = hex => new THREE.Color(hex);
const HEAD = new V(0.04, 2.45, 0);

// One petal: a strip wrapped around the flower axis along a bending meridian.
// k = 0 is the innermost petal, 1 the outermost. open = 0 is a bud.
function petal(k, theta, open) {
  const len = lerp(0.62, 0.95, Math.pow(k, 0.7));
  const tilt = lerp(lerp(-0.3, 0.02, k), lerp(-0.02, 1.05, Math.pow(k, 1.7)), open);
  const curl = lerp(-0.5, lerp(0.05, 1.25, k * k), open);
  const wide = lerp(0.3, 0.66, k);
  return (u, v, out) => {
    const s = u * 2 - 1;
    const reach = v * (1 - 0.2 * Math.pow(Math.abs(s), 3)); // rounded tip
    let r = 0.01 + 0.13 * k, y = -0.02 * k;
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      const t = ((i + 0.5) / steps) * reach;
      const a = lerp(lerp(1.15, 1.45, open), tilt, smoothstep(t, 0, lerp(0.3, 0.55, k))) + curl * smoothstep(t, 0.68, 1) * (1 - 0.35 * s * s);
      r += Math.sin(a) * len * reach / steps;
      y += Math.cos(a) * len * reach / steps;
    }
    const w = wide * Math.pow(Math.sin(Math.min(v * 0.62 + 0.04, 0.5) * Math.PI), 0.7);
    const half = Math.min(w / Math.max(r, 0.12), lerp(2.0, 1.0, k));
    const ang = theta + s * half;
    const wave = 0.02 * Math.sin(s * 7 + theta * 3) * v * v * k;
    r += 0.035 * s * s * v + wave; // edges lift away so layers stay readable
    return out.set(Math.cos(ang) * r, y + wave, Math.sin(ang) * r);
  };
}

const petalColor = (k, i) => (u, v) => {
  // dark at the heart of each petal, a thin bright lip, alternating shade so neighbours separate
  const c = col(0x1c0003).lerp(col(0xb0030e), smoothstep(v, 0.15, 0.85));
  if (v > 0.93 || Math.abs(u - 0.5) > 0.485) c.lerp(col(0xff5a48), 0.8);
  return c.multiplyScalar((i % 2 ? 0.78 : 1.08) * lerp(0.75, 1.05, k));
};

export function backing(open0, open1, uMix, color) {
  const nu = 16, nv = 16, pos = [], pos2 = [], index = [], q = new V();
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const u = 0.03 + 0.94 * i / nu, v = 0.96 * j / nv;
      pos.push(...open0(u, v, q).toArray());
      pos2.push(...open1(u, v, q).toArray());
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
  g.setAttribute('position2', new THREE.Float32BufferAttribute(pos2, 3));
  g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uMix, color: { value: color } }, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2,
    vertexShader: `attribute vec3 position2; uniform float uMix;
      void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(mix(position, position2, uMix), 1.0); }`,
    fragmentShader: `uniform vec3 color; void main() { gl_FragColor = vec4(color, 1.0); }`,
  }));
  mesh.frustumCulled = false;
  return mesh;
}

function head() {
  const c = new Cloud(), shells = [], uMix = { value: 0 };
  const n = 28;
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1), theta = i * 2.39996;
    c.surface(count(2600 + 3800 * k), petal(k, theta, 0), petalColor(k, i), 0.014, petal(k, theta, 1));
    shells.push(backing(petal(k, theta, 0), petal(k, theta, 1), uMix, col(0x2a0005).lerp(col(0x5c0209), k)));
  }
  const points = c.build();
  points.material.uniforms.uMix = uMix;
  const group = new THREE.Group();
  group.add(points, ...shells);
  group.position.copy(HEAD);
  group.rotation.x = 0.55; // face the viewer a little
  group.scale.setScalar(0.98);
  return { group, uMix };
}

function leaf(c, from, dir, len, width) {
  const d = dir.clone().normalize();
  const side = new V(0, 0, 1).cross(d).normalize();
  const up = d.clone().cross(side);
  const f = (u, v, out) => {
    const s = u * 2 - 1;
    const w = width * Math.sin(Math.PI * Math.pow(v, 0.8)) * (1 + 0.07 * ((v * 11) % 1));
    return out.copy(from).addScaledVector(d, v * len).addScaledVector(side, s * w)
      .addScaledVector(up, 0.11 * s * s - 0.22 * v * v);
  };
  c.surface(count(3200), f, (u, v) => {
    const vein = Math.abs(u - 0.5) < 0.025 || (Math.abs(((v * 7 - Math.abs(u - 0.5) * 3) % 1)) < 0.09);
    return col(vein ? 0x6fbf6a : 0x17602c);
  }, 0.015);
}

function tube(c, curve, radius, n, color, size) {
  const frames = curve.computeFrenetFrames(100);
  c.surface(n, (u, v, out) => {
    const i = Math.min(Math.floor(v * 100), 100), a = u * Math.PI * 2;
    return out.copy(curve.getPointAt(Math.min(v, 1)))
      .addScaledVector(frames.normals[i], Math.cos(a) * radius)
      .addScaledVector(frames.binormals[i], Math.sin(a) * radius);
  }, color, size);
}

// Surface of revolution around the y axis at (x, z); profile(v) returns [radius, height].
function turned(c, n, profile, color, size, x = 0, z = 0) {
  c.surface(n, (u, v, out) => {
    const [r, y] = profile(v), a = -u * Math.PI * 2;
    return out.set(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
  }, color, size);
}

function stemAndLeaves() {
  const c = new Cloud();
  const stem = new THREE.CatmullRomCurve3([
    new V(0, 0.42, 0), new V(0.09, 1.0, 0.02), new V(-0.06, 1.7, 0), new V(0.04, 2.5, -0.02),
  ]);
  tube(c, stem, 0.035, count(5000), col(0x2b7a33), 0.014);
  const at = t => stem.getPointAt(t);
  leaf(c, at(0.32), new V(-1, 0.25, 0.35), 0.82, 0.2);
  leaf(c, at(0.48), new V(1, 0.5, 0.25), 0.8, 0.21);
  leaf(c, at(0.66), new V(-0.8, 0.55, -0.1), 0.55, 0.15);
  leaf(c, at(0.72), new V(0.65, 0.7, -0.35), 0.5, 0.14);
  for (let i = 0; i < 5; i++) { // sepals under the flower
    const a = i * 1.2566;
    leaf(c, at(0.97), new V(Math.cos(a), -0.35, Math.sin(a)), 0.34, 0.055);
  }
  return c.build();
}

export const solid = (geometry, color, x, y, z) => {
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
  mesh.position.set(x, y, z);
  return mesh;
};

function plinthAndBook() {
  const c = new Cloud();
  const gold = col(0xb9842f), dark = col(0x3b1a10), wine = col(0x4a0d18), paper = col(0xb59a6a);
  // floor inside the dome
  turned(c, count(5000), v => [Math.sqrt(v) * 1.1, 0.36], col(0x24090d), 0.02);
  // moulded ring
  const profile = [[1.1, 0.37], [1.24, 0.38], [1.27, 0.31], [1.2, 0.27], [1.22, 0.1], [1.34, 0.06], [1.34, -0.02], [1.18, -0.03]];
  turned(c, count(16000), v => {
    const f = v * (profile.length - 1), i = Math.min(Math.floor(f), profile.length - 2), t = f - i;
    return [lerp(profile[i][0], profile[i + 1][0], t), lerp(profile[i][1], profile[i + 1][1], t)];
  }, (u, v) => (v > 0.45 && v < 0.6 ? dark : gold), 0.018);
  // our own ornament: a row of small diamonds
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    for (let j = 0; j < count(70); j++) {
      const x = rand() * 2 - 1, y = (rand() * 2 - 1) * (1 - Math.abs(x));
      const b = a + x * 0.045, nor = new V(Math.cos(b), 0, Math.sin(b));
      c.add(nor.clone().multiplyScalar(1.235).setY(0.185 + y * 0.065), nor, col(0xffd47a), 0.015);
    }
  }
  // closed book under everything: the page the story started on
  const slab = (w, h, d, y, color, n) => {
    const faces = [
      [(u, v, o) => o.set((u - .5) * w, y + h / 2, (.5 - v) * d), w * d],
      [(u, v, o) => o.set((u - .5) * w, y + (v - .5) * h, d / 2), w * h],
      [(u, v, o) => o.set(w / 2, y + (v - .5) * h, (.5 - u) * d), d * h],
      [(u, v, o) => o.set(-w / 2, y + (v - .5) * h, (u - .5) * d), d * h],
    ];
    const total = faces.reduce((s, f) => s + f[1], 0);
    for (const [f, area] of faces) c.surface(count((n * area) / total), f, color, 0.022);
  };
  slab(3.9, 0.07, 2.9, -0.09, wine, 12000);
  slab(3.7, 0.3, 2.72, -0.27, (u, v) => (((v * 9) % 1) < 0.35 ? dark : paper), 30000);
  slab(3.9, 0.09, 2.9, -0.47, wine, 7000);
  const group = new THREE.Group();
  group.add(c.build(),
    solid(new THREE.BoxGeometry(3.84, 0.06, 2.84), 0x1d0509, 0, -0.095, 0),
    solid(new THREE.BoxGeometry(3.66, 0.3, 2.68), 0x2e1c10, 0, -0.27, 0),
    solid(new THREE.BoxGeometry(3.84, 0.08, 2.84), 0x1d0509, 0, -0.47, 0),
    solid(new THREE.CylinderGeometry(1.17, 1.3, 0.38, 64), 0x241206, 0, 0.155, 0));
  return group;
}

function candle(x, top) {
  const c = new Cloud(), gold = col(0xc08a34), wax = col(0xe8cf9a), z = 0.45;
  const holder = [[0.2, -0.05], [0.17, 0.04], [0.05, 0.1], [0.05, 0.28], [0.1, 0.36], [0.04, 0.44], [0.05, 0.56], [0.13, 0.62]];
  turned(c, count(3500), v => {
    const f = v * (holder.length - 1), i = Math.min(Math.floor(f), holder.length - 2), t = f - i;
    return [lerp(holder[i][0], holder[i + 1][0], t), lerp(holder[i][1], holder[i + 1][1], t)];
  }, gold, 0.016, x, z);
  turned(c, count(4500), v => [0.085 + 0.006 * Math.sin(v * 40), 0.6 + v * (top - 0.75)], wax, 0.016, x, z);
  const group = new THREE.Group();
  group.add(c.build(0.04), solid(new THREE.CylinderGeometry(0.07, 0.07, top - 0.77, 16), 0x6b5a38, x, 0.6 + (top - 0.75) / 2, z));
  return group;
}

const glowTexture = (() => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) {
    const x = i / 10;
    r.addColorStop(x, `rgba(255,255,255,${(Math.exp(-5 * x * x) - Math.exp(-5)) / (1 - Math.exp(-5))})`);
  }
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
})();

export function glow(color, w, h, opacity, x, y, z) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  s.scale.set(w, h, 1);
  s.position.set(x, y, z);
  return s;
}

function dome() {
  const R = 1.14, H = 2.55, pts = [new THREE.Vector2(R, 0.36), new THREE.Vector2(R, H)];
  for (let i = 1; i <= 24; i++) {
    const a = (i / 24) * Math.PI / 2;
    pts.push(new THREE.Vector2(Math.cos(a) * R, H + Math.sin(a) * R));
  }
  const glass = new THREE.Mesh(new THREE.LatheGeometry(pts, 96), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vN, vView; varying vec3 vP;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal); vView = cameraPosition - w.xyz; vP = position;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      varying vec3 vN, vView, vP;
      void main() {
        vec3 n = normalize(vN), v = normalize(vView);
        float facing = abs(dot(n, v));
        float fres = pow(1.0 - facing, 3.0);
        float a = atan(vP.x, vP.z);
        float body = smoothstep(3.7, 3.1, vP.y) * smoothstep(0.4, 0.8, vP.y);
        float streak = (exp(-pow((a + 0.85) * 13.0, 2.0)) + 0.4 * exp(-pow((a - 1.0) * 22.0, 2.0))) * body;
        vec3 tint = mix(vec3(1.0, 0.25, 0.35), vec3(0.45, 0.55, 1.0), smoothstep(1.2, 3.6, vP.y));
        gl_FragColor = vec4(tint * fres * 0.5 + vec3(0.8, 0.85, 1.0) * streak * 0.09 + vec3(0.002, 0.002, 0.005), 1.0);
      }`,
  }));
  const g = new THREE.Group();
  g.add(glass);
  const c = new Cloud();
  turned(c, count(1800), v => [Math.sin(v * Math.PI) * 0.13, H + R + 0.1 - Math.cos(v * Math.PI) * 0.13], col(0x8d93b8), 0.018);
  turned(c, count(1500), () => [R, 0.385], col(0xcfd6ff), 0.014);
  g.add(c.build(0.15));
  return g;
}

function loosePetal(color) {
  const c = new Cloud();
  c.surface(count(1600), (u, v, out) => {
    const s = u * 2 - 1, w = 0.15 * Math.pow(Math.sin(Math.PI * (v * 0.8 + 0.08)), 0.7);
    return out.set(s * w, 0.09 * s * s + 0.07 * v * v, (v - 0.5) * 0.34 * (1 - 0.15 * s * s));
  }, (u, v) => col(0x6a0309).lerp(col(color), v), 0.016);
  return c.build();
}

function motes() {
  const c = new Cloud(), n = new V(0, 1, 0);
  for (let i = 0; i < 160; i++) {
    const y = 0.5 + rand() * 2.9, limit = y < 2.55 ? 1.02 : Math.sqrt(1.05 ** 2 - (y - 2.55) ** 2);
    const a = rand() * 6.283, r = Math.sqrt(rand()) * limit;
    c.add(new V(Math.cos(a) * r, y, Math.sin(a) * r), n, col(0xffd9a0), 0.007 + rand() * 0.012);
  }
  return c.build(1.6);
}

export function createRose() {
  const group = new THREE.Group();
  const { group: flower, uMix } = head(), dust = motes(), falling = loosePetal(0xff3b30);
  group.add(flower, stemAndLeaves(), plinthAndBook(), dome(), dust, falling,
    candle(-1.55, 1.75), candle(1.55, 1.4));

  for (const [x, z, ry] of [[-0.62, 0.45, 0.7], [-0.4, 0.62, -0.9], [0.3, 0.3, 2.4]]) {
    const p = loosePetal(0xc00c18);
    p.position.set(x, 0.39, z);
    p.rotation.y = ry;
    group.add(p);
  }

  const flames = [[-1.55, 1.75], [1.55, 1.4]].map(([x, top]) => {
    const core = glow(0xfff0c0, 0.16, 0.34, 1, x, top + 0.02, 0.45);
    const halo = glow(0xff8a2a, 1.3, 1.3, 0.4, x, top + 0.02, 0.45);
    group.add(core, halo);
    return { core, halo };
  });
  group.add(glow(0x7a1030, 6, 6.5, 0.3, 0, 2.2, -1.6), glow(0x3a2a8a, 3.4, 2.6, 0.3, 0, 3.6, -1.2));

  return {
    group,
    view: { target: new V(0, 1.45, 0), width: 3.9, height: 6.3, lift: 1.3 },
    // p: story progress inside this scene (pure), t: seconds, only for ambient motion
    update(p, t) {
      uMix.value = smoothstep(p, 0.05, 0.6);

      const f = smoothstep(p, 0.55, 0.95);
      falling.visible = f > 0;
      falling.position.set(lerp(0.45, 0.72, f) + 0.16 * Math.sin(f * 9) * (1 - f), lerp(2.45, 0.4, f), lerp(0.35, 0.5, f));
      falling.rotation.set((1 - f) * Math.sin(f * 11), f * 4, (1 - f) * 1.1);

      shared.uFlicker.value = 1 + 0.06 * Math.sin(t * 9) + 0.04 * Math.sin(t * 23);
      flames.forEach(({ core, halo }, i) => {
        const k = 1 + 0.1 * Math.sin(t * 11 + i * 2) + 0.06 * Math.sin(t * 27 + i);
        core.scale.set(0.16, 0.42 * k, 1);
        core.material.color.set(0xfff0c0).multiplyScalar(1.8);
        halo.material.opacity = 0.36 * k;
      });
      dust.rotation.y = t * 0.05;
      dust.position.y = 0.03 * Math.sin(t * 0.6);
    },
  };
}
