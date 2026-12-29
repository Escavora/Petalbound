import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Cloud, count, rand } from './points.js';
import { col, between, instances, palettes, createLandscape, createWater, fogFor } from './landscape.js';

const V = THREE.Vector3;
const { lerp, smoothstep } = THREE.MathUtils;

// Paint a geometry with colours chosen per vertex.
function paint(geometry, fn) {
  const p = geometry.attributes.position, colors = [];
  for (let i = 0; i < p.count; i++) colors.push(...fn(p.getX(i), p.getY(i), p.getZ(i), i).toArray());
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

// One pointed, cupped petal growing from the centre along +x.
function lotusPetal(length, width, tilt, angle, base, tip) {
  const g = new THREE.PlaneGeometry(1, 1, 8, 4), p = g.attributes.position, shade = [];
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) + 0.5, s = p.getY(i) * 2;
    const w = width * Math.sin(Math.PI * Math.pow(t, 0.75)) * (1 - t * 0.15);
    const lift = tilt + t * 0.45;
    p.setXYZ(i, Math.cos(lift) * t * length + 0.04, Math.sin(lift) * t * length + s * s * w * 0.55, s * w);
    shade.push(col(base).lerp(col(tip), smoothstep(t, 0.1, 0.85)).lerp(col(0xfff2e8), Math.abs(s) > 0.9 ? 0.6 : 0));
  }
  paint(g, (x, y, z, i) => shade[i]);
  g.computeVertexNormals();
  return g.rotateY(angle);
}

function lotusGeometry() {
  const parts = [];
  for (const [n, length, width, tilt, offset, base] of [
    [9, 0.62, 0.15, 0.08, 0, 0xffe4ea], [7, 0.5, 0.13, 0.5, 0.35, 0xffd6e0], [5, 0.36, 0.1, 0.95, 0.1, 0xffcfd8],
  ]) {
    for (let i = 0; i < n; i++) parts.push(lotusPetal(length, width, tilt, (i / n) * 6.283 + offset, base, 0xe85a8c));
  }
  const heart = new THREE.CylinderGeometry(0.11, 0.07, 0.14, 12).translate(0, 0.09, 0);
  parts.push(paint(heart, (x, y) => col(y > 0.14 ? 0xffc52e : 0xe09018)));
  return mergeGeometries(parts);
}

function padGeometry() {
  const g = new THREE.CircleGeometry(1, 40, 0.25, Math.PI * 2 - 0.5);
  paint(g, (x, y) => {
    const r = Math.hypot(x, y);
    if (r < 0.1) return col(0x6f9440);
    return col(r > 0.93 ? 0x7c9a48 : (Math.floor((Math.atan2(y, x) + 3.15) * 3.2) % 2 ? 0x2f5c2c : 0x38682f));
  });
  g.rotateX(-Math.PI / 2);
  return g;
}

function lilies() {
  const group = new THREE.Group();
  const leaf = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const petal = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x3a1020 });
  const spot = () => {
    const z = 8 - Math.pow(rand(), 1.4) * 34;
    return [between(-5, 5), z];
  };
  group.add(instances(padGeometry(), leaf, count(420), (o, i) => {
    const [x, z] = spot();
    o.position.set(x, 0.012 + (i % 7) * 0.002, z);
    o.rotation.y = rand() * 6.283;
    o.scale.setScalar(between(0.22, 0.55));
  }));
  // a few large blooms close to the path give the glide its depth
  const near = [[-1.15, 5.4], [1.0, 3.9], [-0.75, 1.6], [1.7, 1.0], [-1.9, -0.4], [0.55, -1.8], [1.35, 6.2], [-1.6, 3.0], [0.9, 0.0], [-0.7, -1.0]];
  group.add(instances(lotusGeometry(), petal, near.length + count(170), (o, i) => {
    const [x, z] = near[i] ?? spot();
    o.position.set(x, 0.03, z);
    o.rotation.y = rand() * 6.283;
    o.scale.setScalar(i < near.length ? between(0.75, 1.0) : between(0.3, 0.6));
  }));
  return group;
}

function motes() {
  const c = new Cloud(), up = new V(0, 1, 0);
  for (let i = 0; i < count(500); i++) {
    c.add(new V(between(-6, 6), Math.pow(rand(), 1.5) * 4 + 0.1, between(-22, 7)), up, col(0xffc46a), between(0.012, 0.04));
  }
  return c.build(1.8);
}

export function createValley() {
  const group = new THREE.Group(), world = createLandscape(palettes.gold), water = createWater(palettes.gold);
  const dust = motes();
  group.add(world, water, lilies(), dust);
  return {
    group,
    water,
    fog: fogFor(palettes.gold),
    fov: aspect => (aspect < 1 ? 62 : 46),
    camera(camera, p) {
      // glide over the flowers, then sink towards the water
      const sink = smoothstep(p, 0.55, 1);
      camera.position.set(0.25 * Math.sin(p * 3), lerp(2.3, 0.75, sink), lerp(9.5, 2.2, p));
      camera.lookAt(0, lerp(1.25, -0.35, sink), lerp(-8, -3, sink));
    },
    update(p, t) {
      dust.position.y = 0.12 * Math.sin(t * 0.4);
    },
  };
}
