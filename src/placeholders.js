// Stage 1 stand-ins: simple shapes that prove timing and camera. Each gets replaced in stages 3 and 4.
import * as THREE from 'three';
import { Cloud, count, rand } from './points.js';
import { glow } from './rose.js';

const V = THREE.Vector3;
const { lerp, smoothstep } = THREE.MathUtils;
const col = hex => new THREE.Color(hex);
const up = new V(0, 1, 0);

function box(c, n, w, h, d, at, color, size) {
  for (let i = 0; i < n; i++) {
    c.add(new V(at.x + (rand() - .5) * w, at.y + (rand() - .5) * h, at.z + (rand() - .5) * d), up, color, size);
  }
}

export function createBook() {
  const group = new THREE.Group(), c = new Cloud();
  for (let i = 0; i < count(9000); i++) {
    const end = new V((rand() - .5) * 2.4, rand() * 0.3, (rand() - .5) * 3);
    const start = new V(rand() - .5, rand() - .5, rand() - .5).multiplyScalar(9);
    c.add(start, up, col(rand() < 0.2 ? 0xffc46b : 0x7a1a20), 0.035, end, up);
  }
  const pts = c.build(0.2);
  group.add(pts);
  return {
    group,
    view: { target: new V(0, 0, 0), width: 3.4, height: 4.5, lift: 3 },
    update(p) {
      pts.material.uniforms.uMix.value = smoothstep(p, 0, 0.45);
      group.scale.setScalar(1 + smoothstep(p, 0.6, 1) * 2.5); // stand-in for flying into the page
    },
  };
}

export function createValley() {
  const group = new THREE.Group(), c = new Cloud();
  box(c, count(5000), 16, 0.05, 20, new V(0, 0, -6), col(0x2f5a3a), 0.07);
  box(c, count(2500), 1.6, 0.02, 20, new V(0, 0.05, -6), col(0xffb066), 0.07);
  for (let i = 0; i < 70; i++) {
    const x = (rand() < .5 ? -1 : 1) * (1.6 + rand() * 5), z = 3 - rand() * 17;
    for (let j = 0; j < count(90); j++) {
      const a = rand() * 6.283, r = Math.sqrt(rand()) * 0.5;
      c.add(new V(x + Math.cos(a) * r, 0.3 + rand() * 0.9, z + Math.sin(a) * r), up, col(0xe68aa8), 0.06);
    }
  }
  group.add(c.build(0.15), glow(0xffa040, 9, 6, 0.8, 0, 2, -15));
  return {
    group,
    view: { target: new V(0, 0.8, -3), width: 3.5, height: 4.5, lift: 1.6 },
    update(p) { group.position.z = lerp(0, 4, p); },
  };
}

export function createWater() {
  const group = new THREE.Group(), fish = [];
  for (let i = 0; i < 9; i++) {
    const c = new Cloud();
    for (let j = 0; j < count(450); j++) {
      const t = rand(), a = rand() * 6.283, r = Math.sin(Math.PI * Math.min(t * 0.85 + .1, 1)) * 0.11;
      c.add(new V(t * 0.7, Math.sin(a) * r, Math.cos(a) * r), up, col(t > 0.6 ? 0xfff1e0 : 0xff6a20), 0.03);
    }
    const f = c.build(0.3);
    f.userData = { y: (rand() - .5) * 3, z: -rand() * 4, o: rand() * 6 };
    fish.push(f);
    group.add(f);
  }
  group.add(glow(0x1d8a80, 14, 14, 0.5, 0, 2, -8));
  return {
    group,
    view: { target: new V(0, 0, -1), width: 3.6, height: 4.5, lift: 0.2 },
    update(p, t) {
      for (const f of fish) {
        const { y, z, o } = f.userData;
        f.position.set(((t * 0.35 + o) % 6) - 3, y + 0.08 * Math.sin(t * 2 + o), z);
        f.rotation.y = Math.PI;
      }
      group.position.y = lerp(-1.2, 1.2, p);
    },
  };
}

export function createLanterns() {
  const group = new THREE.Group(), lamps = new THREE.Group(), c = new Cloud();
  box(c, count(4000), 14, 0.02, 16, new V(0, 0, -5), col(0x4a2a55), 0.05);
  group.add(c.build(0.2), lamps, glow(0xff8a50, 8, 3, 0.6, 0, 0.6, -12));
  for (let i = 0; i < 40; i++) {
    const g = glow(0xffa84a, 0.45, 0.55, 0.9, (rand() - .5) * 7, rand() * 2, -rand() * 7);
    g.userData = { y: g.position.y, o: rand() * 6 };
    lamps.add(g);
  }
  return {
    group,
    view: { target: new V(0, 1.6, -2), width: 3.8, height: 5, lift: 0.6 },
    update(p, t) {
      for (const g of lamps.children) g.position.y = g.userData.y + p * 2.5 + 0.06 * Math.sin(t + g.userData.o);
    },
  };
}
