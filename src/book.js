import * as THREE from 'three';
import { Cloud, count, rand } from './points.js';
import { backing, solid } from './rose.js';

const V = THREE.Vector3;
const { lerp, smoothstep, degToRad } = THREE.MathUtils;
const col = hex => new THREE.Color(hex);

const W = 2.6, D = 3.4; // one page; the spine runs along z at x = 0
const PAGE_W = 2.4, PAGE_D = 3.2, TOP = 0.362;

const flat = (x0, x1, y, depth = D) => (u, v, out) => out.set(lerp(x0, x1, u), y, (0.5 - v) * depth);
const wine = col(0x4a0d18), gold = col(0xe0a94a), paper = col(0xc9ae7c), ink = col(0x3b1a10);

// the three visible sides of a block of pages or a board
function edges(c, n, x1, y0, y1, color) {
  c.surface(count(n), (u, v, o) => o.set(u * x1, lerp(y0, y1, v), D / 2), color, 0.022);
  c.surface(count(n), (u, v, o) => o.set(x1, lerp(y0, y1, v), (0.5 - u) * D), color, 0.022);
  c.surface(count(n / 2), (u, v, o) => o.set((1 - u) * x1, lerp(y0, y1, v), -D / 2), color, 0.022);
}
const stripes = (u, v) => (((v * 9) % 1) < 0.35 ? ink : paper);

// our own ornament: a double frame, corner diamonds and an eight-pointed star
function ornament(c, y) {
  const up = new V(0, 1, 0), cx = W / 2;
  const dot = (x, z, size = 0.02) => c.add(new V(x, y, z), up, gold, size);
  const line = (x0, z0, x1, z1, n) => {
    for (let i = 0; i < count(n); i++) {
      const t = rand();
      dot(lerp(x0, x1, t) + (rand() - 0.5) * 0.015, lerp(z0, z1, t) + (rand() - 0.5) * 0.015);
    }
  };
  for (const [inset, n] of [[0.14, 500], [0.25, 330]]) {
    const a = inset, b = W - inset, d = D / 2 - inset;
    line(a, -d, b, -d, n); line(a, d, b, d, n); line(a, -d, a, d, n); line(b, -d, b, d, n);
  }
  const diamond = (x, z, r, n) => {
    for (let i = 0; i < count(n); i++) {
      const u = rand() * 2 - 1, v = (rand() * 2 - 1) * (1 - Math.abs(u));
      dot(x + u * r, z + v * r);
    }
  };
  for (const x of [0.42, W - 0.42]) for (const z of [-D / 2 + 0.42, D / 2 - 0.42]) diamond(x, z, 0.11, 160);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, long = i % 2 ? 0.42 : 0.68;
    const tip = [cx + Math.cos(a) * long, Math.sin(a) * long];
    for (const side of [-1, 1]) {
      const b = a + side * Math.PI / 8;
      line(cx + Math.cos(b) * 0.17, Math.sin(b) * 0.17, ...tip, 120);
    }
  }
  diamond(cx, 0, 0.12, 200);
}

export function createBook(portalTarget) {
  const group = new THREE.Group(), clouds = [], solids = [];
  const build = (c, emit, parent = group) => {
    const points = c.build(emit);
    clouds.push(points);
    parent.add(points);
    return points;
  };
  const box = (parent, w, h, d, color, x, y) => {
    const mesh = solid(new THREE.BoxGeometry(w, h, d), color, x, y, 0);
    solids.push(mesh);
    parent.add(mesh);
  };

  // back board, page block and spine
  const base = new Cloud();
  edges(base, 2600, W + 0.08, -0.09, 0, wine);
  edges(base, 9000, W - 0.04, 0, 0.36, stripes);
  base.surface(count(9000), (u, v, o) => {
    const a = u * Math.PI;
    return o.set(-Math.sin(a) * 0.13, lerp(0.19, -0.09, 0) + Math.cos(a) * 0.27, (v - 0.5) * D);
  }, wine, 0.022);
  build(base);
  box(group, W, 0.07, D - 0.04, 0x1d0509, W / 2, -0.05);
  box(group, W - 0.1, 0.34, D - 0.1, 0x2e1c10, W / 2 - 0.02, 0.175);

  // front cover, hinged at the spine
  const cover = new THREE.Group();
  const front = new Cloud();
  front.surface(count(15000), flat(0, W + 0.08, 0.09), wine, 0.022);
  front.surface(count(9000), flat(0, W, -0.004), col(0x8a6a48), 0.022); // end paper
  edges(front, 1600, W + 0.08, 0, 0.09, wine);
  ornament(front, 0.104);
  build(front, 0.04, cover);
  box(cover, W, 0.06, D - 0.04, 0x1d0509, W / 2, 0.045);
  group.add(cover);

  // loose leaves that follow the cover, bending as they go
  const leaves = Array.from({ length: 4 }, (_, i) => {
    const pose = bend => (u, v, o) => o.set(u * PAGE_W, -bend * Math.sin(Math.PI * u), (0.5 - v) * PAGE_D);
    const leaf = new THREE.Group(), c = new Cloud(), mix = { value: 0 };
    c.surface(count(5200), pose(0), (u, v) => (((v * 24) % 1) < 0.3 && u > 0.1 && u < 0.9 ? col(0x6e5434) : paper), 0.018, pose(0.42));
    const points = build(c, 0.02, leaf);
    points.material.uniforms.uMix = mix;
    const sheet = backing(pose(0), pose(0.42), mix, col(0x3a2b18));
    solids.push(sheet);
    leaf.add(sheet);
    group.add(leaf);
    return { leaf, mix, i };
  });

  // lines of "writing" that lift off the page before it becomes a window
  const writing = new Cloud();
  writing.surface(count(4200), (u, v, o) => {
    const row = Math.floor(v * 18);
    return o.set(0.3 + u * (1.95 - (row % 4) * 0.16), TOP + 0.012, -1.35 + row * 0.155 + (v * 18 - row) * 0.035);
  }, col(0x8a6230), 0.018);
  const text = build(writing, 0.15);

  const page = new THREE.Mesh(new THREE.PlaneGeometry(PAGE_W, PAGE_D), new THREE.ShaderMaterial({
    uniforms: { map: { value: portalTarget.texture }, uLight: { value: 0 }, uView: { value: 0 } },
    vertexShader: `varying vec2 vUv, vPage; uniform float uLight;
      void main() { vPage = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    // screen coordinates, not page coordinates: full screen then equals the next scene exactly
    fragmentShader: `uniform sampler2D map; uniform float uLight, uView; varying vec2 vPage;
      void main() {
        vec2 screen = gl_FragCoord.xy / vec2(textureSize(map, 0));
        float middle = 1.0 - smoothstep(0.1, 0.75, length(vPage - 0.5));
        vec3 paper = vec3(0.23, 0.17, 0.09);
        vec3 lit = mix(paper, vec3(1.0, 0.55, 0.2) * (0.35 + 0.75 * middle), uLight);
        gl_FragColor = vec4(mix(lit, texture2D(map, screen).rgb, uView), 1.0);
      }`,
  }));
  page.rotation.x = -Math.PI / 2;
  page.position.set(W / 2, TOP, 0);
  group.add(page);

  const look = new V();
  return {
    group,
    // the next scene only shows on the page once uView leaves 0
    portal: p => p > 0.72,
    camera(camera, p) {
      const tan = Math.tan(degToRad(camera.fov / 2));
      const fit = (w, h) => Math.max(h / (2 * tan), w / (2 * tan * camera.aspect));
      const open = smoothstep(p, 0.46, 0.7), dive = smoothstep(p, 0.74, 0.985);
      // closed book, then the whole spread, then straight down into the right-hand page
      look.set(lerp(lerp(W / 2, camera.aspect < 1 ? 0.55 : 0, open), W / 2, dive), lerp(0.2, TOP, dive), 0);
      const wide = lerp(fit(3.6, 4.4), fit(camera.aspect < 1 ? 4.7 : 5.8, 4.2), open);
      const inside = 0.93 * Math.min(PAGE_D / (2 * tan), PAGE_W / (2 * tan * camera.aspect));
      // step back while the cover swings, and leave room for the caption on wide screens
      const swing = Math.sin(Math.PI * open), room = 1 - dive;
      const distance = wide * (1 + (camera.aspect > 1 ? 0.45 : 0.3) * swing * room) * Math.pow(inside / wide, dive);
      look.y += (camera.aspect > 1 ? 0.8 : 0.55) * swing * room;
      if (camera.aspect > 1) look.z += 0.5 * room * smoothstep(p, 0, 0.3);
      const tilt = degToRad(lerp(lerp(50, 60, open), 90, dive));
      camera.position.set(look.x, look.y + Math.sin(tilt) * distance, look.z + Math.cos(tilt) * distance);
      camera.up.set(0, Math.cos(tilt), -Math.sin(tilt));
      camera.lookAt(look);
    },
    update(p) {
      const scatter = 1 - smoothstep(p, 0, 0.4);
      for (const c of clouds) c.material.uniforms.uScatter.value = scatter;
      for (const s of solids) s.visible = p > 0.37;
      page.visible = p > 0.37;

      const open = smoothstep(p, 0.5, 0.68);
      cover.rotation.z = open * Math.PI;
      cover.position.y = lerp(0.37, 0.0, open);
      for (const { leaf, mix, i } of leaves) {
        const turn = smoothstep(p, 0.54 + i * 0.028, 0.7 + i * 0.02);
        leaf.rotation.z = turn * Math.PI;
        leaf.position.y = lerp(TOP + 0.03 - i * 0.006, 0.05 + i * 0.008, turn);
        mix.value = Math.sin(turn * Math.PI);
        leaf.visible = p > 0.37;
      }
      text.material.uniforms.uSize.value = 1 - smoothstep(p, 0.7, 0.8);
      text.visible = p < 0.8;

      page.material.uniforms.uLight.value = smoothstep(p, 0.56, 0.74);
      page.material.uniforms.uView.value = smoothstep(p, 0.72, 0.93);
    },
  };
}
