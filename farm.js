import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { DRACOLoader } from './vendor/DRACOLoader.js';

const $ = (s) => document.querySelector(s);
const stage = $('#farm'), box = $('#view'), status = $('#status'), start = $('#start');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(max-width: 699px), (max-height: 480px)'), light3d = matchMedia('(pointer: coarse), (max-width: 699px)').matches;

// Places to look from. Plan coordinates in metres: x east, y north, z up. roof: false lifts the roof off.
const VIEWS = {
  farm:    { at: [39.5, -14, 15],      to: [17.5, 14, 1.5] },
  inside:  { at: [3.6, 24.7, 2.0],     to: [12, 23.9, 1.4], roof: true, light: 1.5 },
  yard:    { at: [20.6, 8.4, 3.9],     to: [10.5, 14.0, 0.8] },
  gate:    { at: [42.5, 24.5, 3.2],    to: [27, 25.2, 2.0] },
  above:   { at: [15.9, 6, 46],        to: [15.9, 15.6, 0], roof: false },
  beds:    { at: [9.5, 11.5, 8.5],     to: [12.2, 21.2, 0.8], roof: false },
  feed:    { at: [6.5, 32.5, 4.2],     to: [12.5, 26.6, 1.0], roof: false },
  milking: { at: [15.2, 17.6, 6.5],    to: [20.8, 23.4, 0.8], roof: false },
  calves:  { at: [34, 7.2, 5.2],       to: [27.3, 14.6, 0.8] },
  manure:  { at: [31.5, -3.5, 8.5],    to: [22.5, 5.4, 0.4] },
  back:    { at: [-9.5, 2.5, 8.2],     to: [11, 18.5, 1.6], roof: true },
};
const v3 = ([x, y, z]) => new THREE.Vector3(x, z, -y);

let api = null, loading = null;
const want = { view: 'farm', rain: false, roof: true };

function marks() {
  document.querySelectorAll('.set [data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === want.view));
  document.querySelectorAll('.set [data-rain]').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.rain === '1') === want.rain));
  const on = $('.views [aria-pressed=true]'); if (on) on.parentElement.scrollTo({ left: on.offsetLeft - on.parentElement.offsetLeft - 60, behavior: calm ? 'auto' : 'smooth' });
  $('#roof').setAttribute('aria-pressed', !want.roof);
  $('#roof').textContent = want.roof ? 'Lift off the roof' : 'Put the roof back';
}

function say(text) { status.hidden = !text; status.textContent = text || ''; }

async function open3d() {
  if (api) return api;
  start.hidden = true; $('#expand').hidden = false; say('Loading the 3D farm');
  loading ??= build().catch((e) => {
    console.error(e); loading = null; start.hidden = false; start.textContent = 'Try 3D again';
    $('.hint').textContent = 'The 3D farm did not load. Check your connection and try again, or try a newer browser. The pictures below show the same farm.';
    say(''); return null;
  });
  return loading;
}

// The land around the plot. Its soil, grass and tar are small soft pieces of the farm's own ground picture, so they match at the edge.
const PIECES = { red: [260, 2600, 2200, 190], green: [300, 10, 2200, 190], dry: [2562, 760, 172, 1090], road: [2770, 300, 170, 2200] };
function fields(m, pic) {
  const n = 2048, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d');
  const X = (x) => ((x - 16 + m / 2) / m) * n, Y = (y) => ((16 - y + m / 2) / m) * n, k = n / m, pick = (a) => a[Math.floor(Math.random() * a.length)];
  const box = (x0, y0, x1, y1) => [Math.round(X(x0)), Math.round(Y(y1)), Math.round((x1 - x0) * k), Math.round((y1 - y0) * k)];
  const stamps = {};
  for (const [kind, [sx, sy, w, h]] of Object.entries(PIECES)) stamps[kind] = Array.from({ length: 14 }, () => {
    const q = document.createElement('canvas'); q.width = q.height = 64; const p = q.getContext('2d');
    p.drawImage(pic, sx + Math.random() * (w - 170), sy + Math.random() * (h - 170), 170, 170, 0, 0, 64, 64);
    const f = p.createRadialGradient(32, 32, 12, 32, 32, 32); f.addColorStop(0, '#000'); f.addColorStop(1, 'transparent'); p.globalCompositeOperation = 'destination-in'; p.fillStyle = f; p.fillRect(0, 0, 64, 64); return q;
  });
  const cover = (kind, x0, y0, x1, y1, flat) => {
    const b = box(x0, y0, x1, y1), size = Math.max(14, 3.4 * k), step = size * 0.42; g.save(); g.beginPath(); g.rect(...b); g.clip(); g.fillStyle = flat; g.fillRect(...b);
    const a0 = Math.max(0, b[0]), b0 = Math.max(0, b[1]), a1 = Math.min(n, b[0] + b[2]), b1 = Math.min(n, b[1] + b[3]);
    for (let y = b0; y < b1 + step; y += step) for (let x = a0; x < a1 + step; x += step) { const z = size * (0.8 + Math.random() * 0.5); g.setTransform(1, 0, 0, 1, x + (Math.random() - 0.5) * step, y + (Math.random() - 0.5) * step); g.rotate(Math.random() * 6.28); g.drawImage(pick(stamps[kind]), -z / 2, -z / 2, z, z); }
    g.restore();
  };
  if (m > 300) {
    const tones = ['#5f5e35', '#6b6a3c', '#7d7548', '#976c48', '#9c774f', '#56592f', '#8d6444'];
    for (let x = -284; x < 316; x += 50) for (let y = -284; y < 316;) { const h = 18 + Math.random() * 34; g.fillStyle = pick(tones); g.fillRect(...box(x, y, x + 50.4, y + h + 0.4)); y += h; }
  }
  cover('red', -60, -80, 33, 33, '#976c48'); cover('green', -60, 32.4, 33, 112, '#5f5e35'); cover('dry', 31.8, -284, 70, 316, '#a78e6e'); cover('road', 34.4, -284, 37.6, 316, '#8c8079');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

async function build() {
  const draco = new DRACOLoader().setDecoderPath('./vendor/draco/');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const loader = new GLTFLoader().setDRACOLoader(draco), got = {};
  const load = (name) => loader.loadAsync(`./model/${name}.glb`, (e) => {
    got[name] = e.loaded; const all = Object.values(got).reduce((a, b) => a + b, 0);
    say(`Loading the 3D farm, ${(all / 1e6).toFixed(1)} MB`);
  });
  const [gltf, trees, around, farTex] = await Promise.all([load('farm'), load('trees'), fetch('./model/around.json').then((x) => { if (!x.ok) throw new Error('around.json'); return x.json(); }), new THREE.TextureLoader().loadAsync('./model/far-trees.webp')]);

  let ratio = Math.min(devicePixelRatio, light3d ? 1.75 : 2); renderer.setPixelRatio(ratio);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const dry = { sky: new THREE.Color('#b9d3e6'), near: 70, far: 260, sun: 3.4, fill: 1.8, exposure: 0.9 };
  const wet = { sky: new THREE.Color('#9fabb2'), near: 22, far: 120, sun: 0.35, fill: 2.1, exposure: 0.8 };
  scene.background = dry.sky.clone(); scene.fog = new THREE.Fog(dry.sky.clone(), dry.near, dry.far);

  const fill = new THREE.HemisphereLight('#e6f1fa', '#cbb8a0', dry.fill); scene.add(fill);
  const sun = new THREE.DirectionalLight('#fff1dc', dry.sun);
  sun.position.copy(v3([44, -14, 42])); sun.target.position.copy(v3([16, 16, 0])); scene.add(sun, sun.target);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(light3d ? 2048 : 4096); sun.shadow.bias = -0.0006; sun.shadow.normalBias = light3d ? 0.09 : 0.05;
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 26, bottom: -26, near: 5, far: 110 });

  const part = {};
  const add = (model) => { model.traverse((o) => {
    if (!o.isMesh) return;
    let g = o; while (g.parent && g.parent !== model) g = g.parent;
    part[g.name] = g;
    o.receiveShadow = true; o.castShadow = g.name !== 'Ground' && !o.material.transparent;
    o.material.side = THREE.DoubleSide;
    if (o.material.map) o.material.map.anisotropy = 8;
    if (o.material.name === 'WMesh') { o.material.opacity = 0.2; o.material.depthWrite = false; }
  });
  scene.add(model); };
  add(gltf.scene);

  let pic; part.Ground.traverse((o) => { if (o.material?.map) pic = o.material.map.image; });
  for (const [size, h] of [[600, -0.5], [112, -0.42]]) {
    const land = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: fields(size, pic), roughness: 1 }));
    land.rotation.x = -Math.PI / 2; land.position.copy(v3([16, 16, h])); land.receiveShadow = size < 300; scene.add(land);
  }

  // Small copies of a leaf picture lose their thin leaves, so trees far away would look bare. This fills them out again.
  const fuller = (p, px, k) => { p.fragmentShader = p.fragmentShader.replace('#include <alphatest_fragment>', `{ vec2 t = vMapUv * ${px}.0, a = dFdx(t), b = dFdy(t); diffuseColor.a *= 1.0 + ${k} * max(0.0, 0.5 * log2(max(dot(a, a), dot(b, b)))); }
#include <alphatest_fragment>`); };
  // Trees and hedges: real leaf branches on light cards. Both sides of a leaf take the same soft light.
  trees.scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material; o.castShadow = o.receiveShadow = true; if (m.map) m.map.anisotropy = 4;
    if (!/leaves/.test(m.name)) return;
    m.side = THREE.DoubleSide; m.transparent = false; m.alphaTest = 0.32; m.alphaToCoverage = true; m.color.setScalar(1.15); m.envMapIntensity = 0;
    m.onBeforeCompile = (p) => { p.fragmentShader = p.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;'); fuller(p, 1024, 0.6); };
  });
  scene.add(trees.scene);

  // Trees and palms far away are pictures that always turn towards you.
  farTex.colorSpace = THREE.SRGBColorSpace; farTex.anisotropy = 4;
  const farMat = new THREE.MeshBasicMaterial({ map: farTex, alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide });
  farMat.onBeforeCompile = (p) => {
    fuller(p, 1024, 0.3);
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 place; attribute vec2 cell;')
      .replace('#include <uv_vertex>', 'vMapUv = uv * 0.5 + cell;')
      .replace('#include <project_vertex>', 'vec3 toEye = cameraPosition - place.xyz; vec2 side = normalize(vec2(toEye.z, -toEye.x)); vec3 spot = place.xyz + vec3(side.x, 0.0, side.y) * position.x * place.w + vec3(0.0, position.y * place.w, 0.0); vec4 mvPosition = viewMatrix * vec4(spot, 1.0); gl_Position = projectionMatrix * mvPosition;');
  };
  {
    const q = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), geo = new THREE.InstancedBufferGeometry(); geo.index = q.index; geo.attributes = { ...q.attributes };
    const L = around.trees, a = new Float32Array(L.length * 4), c = new Float32Array(L.length * 2);
    L.forEach(([kind, x, y, z, h], i) => { a.set([x, z - 0.4, -y, h * around.wide[kind]], i * 4); c.set([(kind % 2) * 0.5, Math.floor(kind / 2) * 0.5], i * 2); });
    geo.setAttribute('place', new THREE.InstancedBufferAttribute(a, 4)); geo.setAttribute('cell', new THREE.InstancedBufferAttribute(c, 2)); geo.instanceCount = L.length;
    const far = new THREE.Mesh(geo, farMat); far.frustumCulled = false; scene.add(far);
  }

  // The curtains come down by moving one cutting plane from the eave to the floor.
  const cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), -3.7);
  // The herd under the roof and the closed curtains load the first time someone asks for rain.
  let rainParts = null;
  const needRain = () => (rainParts ??= load('rain').then((m) => {
    add(m.scene); part.CowsStorm.visible = part.CurtainsClosed.visible = false;
    part.CurtainsClosed.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.clippingPlanes = [cut]; } }); say('');
  }).catch((e) => { rainParts = null; say('The rain view did not load. Try again.'); setTimeout(() => say(''), 4000); throw e; }));

  // With the roof lifted, beams and gutters above head height over the shed are cut away too.
  const over = [[0, -1, 0, 3.15], [-1, 0, 0, 2.4], [1, 0, 0, -26], [0, 0, 1, 16], [0, 0, -1, -29.2]].map(([a, b, c, d]) => new THREE.Plane(new THREE.Vector3(a, b, c), d));
  const frameMats = [];
  part.Farm?.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.clipIntersection = true; o.material.clipShadows = true; frameMats.push(o.material); } });

  const N = light3d ? 1500 : 2600, p = new Float32Array(N * 6), drop = [];
  for (let i = 0; i < N; i++) drop.push([Math.random() * 60 - 14, Math.random() * 60 - 14, Math.random() * 22, 11 + Math.random() * 4]);
  const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#eef4f7', transparent: true, opacity: 0.5 }));
  rain.frustumCulled = false; rain.visible = false; scene.add(rain);
  const underRoof = (x, y, z) => want.roof && x > 2.7 && x < 25.8 && y > 16.4 && y < 28.8 && z < 5.6;
  function moveRain(dt) {
    for (let i = 0; i < N; i++) {
      const d = drop[i]; d[2] -= d[3] * dt; d[0] += d[3] * 0.6 * dt;
      if (d[2] < 0) { d[2] += 22; d[0] = Math.random() * 60 - 14; d[1] = Math.random() * 60 - 14; }
      const hide = underRoof(d[0], d[1], d[2]), L = hide ? 0 : 0.45, k = i * 6;
      p[k] = d[0]; p[k + 1] = hide ? -50 : d[2]; p[k + 2] = -d[1];
      p[k + 3] = d[0] - L * 0.6; p[k + 4] = (hide ? -50 : d[2]) + L; p[k + 5] = -d[1];
    }
    rainGeo.attributes.position.needsUpdate = true;
  }
  moveRain(0);

  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 700);
  const canvas = renderer.domElement; canvas.tabIndex = 0; canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '3D farm. Drag, or use the arrow keys, to turn it. Use the buttons below to change the view.');
  const controls = new OrbitControls(camera, canvas);
  const touchMode = () => { canvas.style.touchAction = stage.classList.contains('full') ? 'none' : 'pan-y'; }; touchMode();   // on the page, up and down still scrolls
  controls.enableDamping = true; controls.dampingFactor = 0.09; controls.maxPolarAngle = 1.53; controls.minDistance = 2; controls.maxDistance = 75;
  // On the page the wheel scrolls the page. It zooms only when the farm fills the screen.
  box.addEventListener('wheel', (e) => { if (!stage.classList.contains('full')) e.stopPropagation(); }, { capture: true });

  let slow = 0, fly = null, light = 1, storm = 0, stormTo = 0, dirty = true, last = 0, seen = true;
  const ease = (t) => t * t * (3 - 2 * t);
  const touch = () => { dirty = true; };
  controls.addEventListener('change', touch); controls.addEventListener('start', () => { fly = null; });

  function size() {
    touchMode();
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    camera.fov = camera.aspect < 1.5 ? Math.min(68, 48 * Math.pow(1.5 / camera.aspect, 0.8)) : 48;   // keep the width in view on phones
    camera.updateProjectionMatrix(); touch();
  }
  function shadows() { renderer.shadowMap.needsUpdate = true; touch(); }
  function goTo(name, jump) {
    const v = VIEWS[name], a = v3(v.at), t = v3(v.to), l1 = v.light ?? 1;
    if (jump || calm) { camera.position.copy(a); controls.target.copy(t); controls.update(); fly = null; light = l1; look(); return; }
    fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: a, t1: t, l0: light, l1, k: 0 };
  }
  function setRoof(on) { if (part.Roof) part.Roof.visible = on; if (part.CurtainsOpen) part.CurtainsOpen.visible = on && !stormTo;
    frameMats.forEach((m) => { m.clippingPlanes = on ? null : over; m.needsUpdate = true; }); shadows();
  }
  async function setRain(on, jump) {
    if (on) { try { await needRain(); } catch { want.rain = false; marks(); return; } if (!want.rain) return; }
    stormTo = on ? 1 : 0; if (jump || calm) storm = stormTo;
    const s = (n, x) => { if (part[n]) part[n].visible = x; };
    s('CowsDry', !on); s('CowsStorm', on); s('CurtainsOpen', !on && want.roof); rain.visible = on; look(); shadows();
  }
  function look() {
    const e = ease(storm), mix = (k) => dry[k] + (wet[k] - dry[k]) * e;
    scene.background.lerpColors(dry.sky, wet.sky, e); scene.fog.color.copy(scene.background); scene.fog.near = mix('near'); scene.fog.far = mix('far');
    farMat.color.setScalar(1.5 - 0.75 * e); sun.intensity = mix('sun'); fill.intensity = mix('fill'); renderer.toneMappingExposure = mix('exposure') * light;
    cut.constant = -(3.8 - 3.9 * e);
    if (part.CurtainsClosed) part.CurtainsClosed.visible = storm > 0.001;
    touch();
  }
  canvas.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] }[e.key]; if (!d) return;
    e.preventDefault(); fly = null;
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    s.theta += d[0]; s.phi = Math.min(1.53, Math.max(0.05, s.phi + d[1])); camera.position.setFromSpherical(s).add(controls.target); controls.update(); touch();
  });

  new ResizeObserver(size).observe(box);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; touch(); }).observe(box);

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
    if (!seen || document.hidden) return;
    if (fly) {
      fly.k = Math.min(1, fly.k + dt / 1.5); const e = ease(fly.k);
      camera.position.lerpVectors(fly.p0, fly.p1, e); controls.target.lerpVectors(fly.t0, fly.t1, e); light = fly.l0 + (fly.l1 - fly.l0) * e; look();
      if (fly.k === 1) fly = null; touch();
    }
    controls.update();
    if (storm !== stormTo) {
      storm = stormTo > storm ? Math.min(1, storm + dt / 2.2) : Math.max(0, storm - dt / 1.4); look();
      if (storm === stormTo) shadows();
    }
    if (rain.visible && !calm) { moveRain(dt); touch(); }
    if (dirty) {
      dirty = false; renderer.render(scene, camera);
      // A slow phone gets a slightly softer picture instead of a jerky one.
      if (dt > 0 && ratio > 1) { slow = dt > 0.04 ? slow + 1 : Math.max(0, slow - 1); if (slow > 24) { slow = 0; ratio = Math.max(1, ratio * 0.8); renderer.setPixelRatio(ratio); size(); } }
    }
  }

  size(); goTo(want.view, true); setRoof(want.roof); await setRain(want.rain, true); draco.setWorkerLimit(1);
  await renderer.compileAsync(scene, camera); renderer.render(scene, camera);
  box.prepend(canvas); size(); $('#poster').hidden = true; $('#poster').style.display = 'none';
  $('#zoom').hidden = false; say('');
  renderer.setAnimationLoop(frame);
  api = {
    goTo, setRoof, setRain, settled: () => !fly && storm === stormTo && (stormTo === 1) === want.rain, still: () => !want.rain && !fly && storm === stormTo && !dirty, info: () => renderer.info.render.triangles,
    zoom(f) { fly = null; const d = camera.position.clone().sub(controls.target); d.setLength(Math.min(75, Math.max(2, d.length() * f))); camera.position.copy(controls.target).add(d); controls.update(); touch(); },
  };
  return api;
}

async function change(next, scroll) {
  const roofBefore = want.roof, rainBefore = want.rain, first = !api;
  Object.assign(want, next);
  if (next.view && next.roof === undefined) want.roof = VIEWS[next.view].roof ?? true;
  marks();
  if (phone.matches && (scroll || first)) full(true); else if (scroll) stage.scrollIntoView({ block: 'start' });
  const a = await open3d(); if (!a || first) { if (a) { a.goTo(want.view, true); a.setRoof(want.roof); a.setRain(want.rain, true); } return; }
  if (next.view) a.goTo(next.view);
  if (want.roof !== roofBefore) a.setRoof(want.roof);
  if (want.rain !== rainBefore) a.setRain(want.rain);
}

start.addEventListener('click', () => change({}));
$('#roof').addEventListener('click', () => change({ roof: !want.roof }));
document.querySelectorAll('[data-view],[data-rain]').forEach((b) => b.addEventListener('click', () => {
  const n = {}; if (b.dataset.view) n.view = b.dataset.view; if (b.dataset.rain) n.rain = b.dataset.rain === '1';
  change(n, !b.closest('.set'));
}));
document.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', () => api?.zoom(+b.dataset.zoom)));
// On a phone the farm opens over the whole screen. The phone's back button closes it.
function full(on, fromBack) {
  if (on === stage.classList.contains('full')) return;
  stage.classList.toggle('full', on); document.body.classList.toggle('locked', on); $('#expand').textContent = on ? 'Close' : 'Fill the screen';
  if (on) history.pushState({ farm: 1 }, ''); else if (!fromBack && history.state?.farm) history.back();
}
addEventListener('popstate', () => full(false, true));
$('#expand').addEventListener('click', () => full(!stage.classList.contains('full')));
addEventListener('keydown', (e) => { if (e.key === 'Escape') full(false); });
if (history.state?.farm) history.replaceState(null, '');
marks();
window.farm3d = () => api;
