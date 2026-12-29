import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { shared, quality } from './points.js';
import { createRose } from './rose.js';
import { createBook } from './book.js';
import { createValley, createWater, createLanterns } from './placeholders.js';

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality < 1 ? 1.5 : 2));
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050207);
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 80);

const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: quality < 1 ? 2 : 4 });
const composer = new EffectComposer(renderer, target);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), quality < 1 ? 0.4 : 0.5, 0.5, 0.72));
composer.addPass(new OutputPass());

const portalTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: quality < 1 ? 2 : 4 });

const chapters = [
  [0.00, () => createBook(portalTarget), ['Every world begins as a page.', 'Turn it, and the light comes in.']],
  [0.30, createValley, ['Here, the evening takes its time.']],
  [0.55, createWater, ['Quiet things live below.']],
  [0.70, createLanterns, ['Let the small lights go.']],
  [0.85, createRose, ['And keep one that stays.']],
].map(([start, create, lines], i, all) => {
  const chapter = { start, lines, ...create(), end: all[i + 1]?.[0] ?? 1 };
  scene.add(chapter.group);
  return chapter;
});

const canvas = renderer.domElement, caption = document.querySelector('#caption');
let width = 0, height = 0;
function resize() {
  if (canvas.clientWidth === width && canvas.clientHeight === height) return;
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  renderer.setSize(width, height, false);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(width, height);
  portalTarget.setSize(Math.floor(width * renderer.getPixelRatio()), Math.floor(height * renderer.getPixelRatio()));
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  shared.uScale.value = height * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
}

// ?p=0.9&t=2 freezes the story and the clock for repeatable screenshots.
const query = new URLSearchParams(location.search);
const fixedP = query.has('p') ? Number(query.get('p')) : null;
const fixedT = query.has('t') ? Number(query.get('t')) : null;
const scrolled = () => THREE.MathUtils.clamp(scrollY / (document.documentElement.scrollHeight - canvas.clientHeight), 0, 1);

let p = fixedP ?? scrolled(), last = performance.now();
// Frame a scene so it fits both tall and wide screens, unless it drives its own camera.
function frame(chapter, local) {
  camera.up.set(0, 1, 0);
  if (chapter.camera) return chapter.camera(camera, local);
  const { target, width: w, height: h, lift } = chapter.view;
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const distance = Math.max(h / (2 * tan), w / (2 * tan * camera.aspect));
  camera.position.set(target.x, target.y + lift * distance / 9, target.z + distance);
  camera.lookAt(target);
}

renderer.setAnimationLoop(now => {
  resize();
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  p = fixedP ?? p + (scrolled() - p) * (1 - Math.exp(-dt * 8));
  const t = fixedT ?? now / 1000;

  let index = chapters.findIndex(c => p < c.end);
  if (index < 0) index = chapters.length - 1;
  const chapter = chapters[index];
  const local = THREE.MathUtils.clamp((p - chapter.start) / (chapter.end - chapter.start), 0, 1);

  for (const c of chapters) c.group.visible = c === chapter;
  shared.uFlicker.value = 0;
  chapter.update(local, t);

  frame(chapter, local);

  // While the book's page is a window, draw the next scene into it first.
  if (chapter.portal?.(local)) {
    const next = chapters[index + 1];
    chapter.group.visible = false;
    next.group.visible = true;
    next.update(0, t);
    frame(next, 0);
    renderer.setRenderTarget(portalTarget);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    next.group.visible = false;
    chapter.group.visible = true;
    frame(chapter, local);
  }

  // Dip to dark between chapters; the first and last edges stay lit.
  const fadeIn = index === 0 ? 1 : THREE.MathUtils.smoothstep(local, 0, 0.12);
  const fadeOut = index === chapters.length - 1 ? 1 : 1 - THREE.MathUtils.smoothstep(local, 0.88, 1);
  canvas.style.opacity = (index === 1 ? 1 : fadeIn) * (chapter.portal ? 1 : fadeOut);
  const line = chapter.lines[Math.floor(local * chapter.lines.length * 0.999)];
  if (caption.textContent !== line) caption.textContent = line;
  // two-line chapters also dim the caption while the line changes
  const swap = chapter.lines.length > 1 ? THREE.MathUtils.smoothstep(Math.abs(local - 0.5), 0, 0.07) : 1;
  caption.style.opacity = Math.min(fadeIn, fadeOut, swap);

  composer.render();
  document.body.dataset.ready = '1';
});
