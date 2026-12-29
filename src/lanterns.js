import * as THREE from 'three';
import { count, rand } from './points.js';
import { col, between, instances, palettes, createLandscape, createWater, fogFor } from './landscape.js';

const { lerp, smoothstep } = THREE.MathUtils;

// A paper sky lantern, brightest at its open mouth.
function lanternGeometry() {
  const profile = [[0.1, 0], [0.17, 0.08], [0.21, 0.26], [0.19, 0.4], [0.12, 0.47], [0.001, 0.49]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(profile, 14), p = g.attributes.position, colors = [];
  for (let i = 0; i < p.count; i++) {
    const h = p.getY(i) / 0.49, seam = i % 6 === 0 ? 0.75 : 1;
    const c = col(0xffd070).multiplyScalar(1.4).lerp(col(0xff6a24), Math.pow(h, 0.55)).multiplyScalar(seam);
    colors.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return g;
}

export function createLanterns(reflection) {
  const group = new THREE.Group(), world = createLandscape(palettes.dusk), water = createWater(palettes.dusk, reflection);
  const seeds = Array.from({ length: count(130) }, () => ({
    x: between(-7, 7), z: 4 - rand() * 26, delay: rand(), lift: between(2.5, 6), sway: rand() * 6.283, size: between(0.6, 1.15),
  }));
  const lamps = instances(lanternGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }), seeds.length, () => {});
  const petals = instances(new THREE.CircleGeometry(0.05, 5), new THREE.MeshBasicMaterial({ color: 0xffa8c4, side: THREE.DoubleSide }), count(260), o => {
    o.position.set(between(-6, 6), between(0.2, 5), between(-16, 5));
    o.rotation.set(rand() * 6, rand() * 6, rand() * 6);
  });
  world.add(lamps, petals);
  group.add(world, water);

  const o = new THREE.Object3D();
  return {
    group,
    water,
    fog: fogFor(palettes.dusk),
    fov: aspect => (aspect < 1 ? 62 : 46),
    // The water is a true mirror: draw the flipped world first, then let the water sample it.
    mirror: {
      before() { water.visible = false; world.scale.y = -1; },
      after() { water.visible = true; world.scale.y = 1; },
    },
    camera(camera, p) {
      camera.position.set(0, lerp(1.0, 1.7, p), lerp(8.5, 7, p));
      camera.lookAt(0, lerp(1.0, 2.6, smoothstep(p, 0.15, 1)), -8);
    },
    update(p, t) {
      seeds.forEach((s, i) => {
        const rise = smoothstep(p * 1.5 - s.delay * 0.55, 0, 1);
        o.position.set(s.x + 0.15 * Math.sin(t * 0.5 + s.sway), 0.06 + rise * s.lift + 0.06 * Math.sin(t * 0.9 + s.sway), s.z);
        o.rotation.z = 0.07 * Math.sin(t * 0.7 + s.sway);
        o.scale.setScalar(s.size);
        o.updateMatrix();
        lamps.setMatrixAt(i, o.matrix);
      });
      lamps.instanceMatrix.needsUpdate = true;
      petals.position.y = 0.2 * Math.sin(t * 0.3);
    },
  };
}
