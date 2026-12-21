import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ============================================================================
// Hollow Plastic Synthesizer (Web Audio API)
// ============================================================================
let audioCtx = null;
function ensureAudio() {
  if (!currentPrefs.soundEnabled) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playPlasticTap(pitch = 1.0, vol = 0.26) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(290 * pitch, t);
  osc.frequency.exponentialRampToValueAtTime(115 * pitch, t + 0.085);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.10);
}

function playStackClick() {
  playPlasticTap(1.25, 0.22);
  setTimeout(() => playPlasticTap(0.92, 0.18), 48);
}

function playSqueak() {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1100, t);
  filter.Q.value = 6.0;
  osc.frequency.setValueAtTime(520, t);
  osc.frequency.linearRampToValueAtTime(790, t + 0.045);
  osc.frequency.linearRampToValueAtTime(430, t + 0.10);
  gain.gain.setValueAtTime(0.001, t);
  gain.gain.linearRampToValueAtTime(0.14, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
  osc.connect(filter).connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.12);
}

function playVacuumPop() {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(175, t);
  osc.frequency.exponentialRampToValueAtTime(760, t + 0.075);
  gain.gain.setValueAtTime(0.35, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + 0.10);
}

function playWallBonk(intensity = 0.7) {
  playPlasticTap(0.85 + Math.random() * 0.25, 0.14 + intensity * 0.22);
}

// ============================================================================
// UI Micro-Toasts & Rotation Mode Badge
// ============================================================================
const toastEl = document.getElementById('toast');
const rotBadgeEl = document.getElementById('rotBadge');
let toastTimer = null;
function showToast(text, duration = 1700) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), duration);
}

// ============================================================================
// Three.js Scene
// ============================================================================
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.05, 20);

scene.add(new THREE.HemisphereLight(0xfff6ff, 0x3b4260, 1.15));

const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.85);
keyLight.position.set(1.6, 2.4, 1.8);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xdce8ff, 0.85);
fillLight.position.set(-1.8, 1.1, 1.0);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xffffff, 1.25);
rimLight.position.set(-0.6, 1.6, -1.8);
scene.add(rimLight);

function createShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  g.addColorStop(0, 'rgba(10, 10, 22, 0.40)');
  g.addColorStop(0.55, 'rgba(10, 10, 22, 0.14)');
  g.addColorStop(1, 'rgba(10, 10, 22, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const shadowMesh = new THREE.Mesh(
  new THREE.PlaneGeometry(0.58, 0.58),
  new THREE.MeshBasicMaterial({
    map: createShadowTexture(),
    transparent: true,
    depthWrite: false,
  })
);
shadowMesh.rotation.x = -Math.PI / 2;
shadowMesh.position.y = 0.002;
scene.add(shadowMesh);

// ============================================================================
// Per-Layer Skin & Rainbow Shader
// ============================================================================
const SKIN_MODE = {
  rainbow: 0,
  stall_red: 1,
  stall_blue: 2,
  night_green: 3,
  jelly: 4,
  wireframe: 5,
};

const sharedUniforms = {
  uPhase: { value: 0.0 },
  uGlow: { value: 0.0 },
};

function createLayerMaterial(skinKey, maxY, stackPhaseOffset = 0.0) {
  const mode = SKIN_MODE[skinKey] ?? 0;
  const isJelly = skinKey === 'jelly';
  const isWire = skinKey === 'wireframe';

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: isJelly ? 0.14 : 0.42,
    metalness: 0.03,
    transparent: isJelly,
    opacity: isJelly ? 0.74 : 1.0,
    wireframe: isWire,
    depthWrite: !isJelly,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPhase = sharedUniforms.uPhase;
    shader.uniforms.uGlow = sharedUniforms.uGlow;
    shader.uniforms.uSkinMode = { value: mode };
    shader.uniforms.uMaxY = { value: maxY };
    shader.uniforms.uOffset = { value: stackPhaseOffset };

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying float vStoolY;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvStoolY = position.y;`);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying float vStoolY;
         uniform float uPhase;
         uniform float uGlow;
         uniform int uSkinMode;
         uniform float uMaxY;
         uniform float uOffset;

         vec3 rainbowPalette(float t) {
           float x = fract(t);
           vec3 c0 = vec3(0.40, 0.24, 0.90);
           vec3 c1 = vec3(0.16, 0.48, 0.96);
           vec3 c2 = vec3(0.14, 0.80, 0.72);
           vec3 c3 = vec3(0.46, 0.88, 0.24);
           vec3 c4 = vec3(0.98, 0.84, 0.16);
           vec3 c5 = vec3(0.98, 0.46, 0.16);
           vec3 c6 = vec3(0.94, 0.20, 0.24);
           float seg = x * 7.0;
           if (seg < 1.0) return mix(c0, c1, seg);
           if (seg < 2.0) return mix(c1, c2, seg - 1.0);
           if (seg < 3.0) return mix(c2, c3, seg - 2.0);
           if (seg < 4.0) return mix(c3, c4, seg - 3.0);
           if (seg < 5.0) return mix(c4, c5, seg - 4.0);
           if (seg < 6.0) return mix(c5, c6, seg - 5.0);
           return mix(c6, c0, seg - 6.0);
         }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float h = clamp(vStoolY / max(0.001, uMaxY), 0.0, 1.0);
         vec3 stoolCol;
         if (uSkinMode == 1) {
           float pulse = 0.5 + 0.5 * sin((h * 2.2 - uPhase * 4.5) * 6.2831);
           stoolCol = mix(vec3(0.84, 0.12, 0.14), vec3(1.0, 0.34, 0.22), pulse * uGlow * 0.65);
         } else if (uSkinMode == 2) {
           float pulse = 0.5 + 0.5 * sin((h * 2.2 - uPhase * 4.5) * 6.2831);
           stoolCol = mix(vec3(0.10, 0.38, 0.86), vec3(0.14, 0.78, 1.0), pulse * uGlow * 0.65);
         } else if (uSkinMode == 3) {
           float pulse = 0.5 + 0.5 * sin((h * 2.2 - uPhase * 4.5) * 6.2831);
           stoolCol = mix(vec3(0.12, 0.72, 0.28), vec3(0.62, 1.0, 0.22), pulse * uGlow * 0.65);
         } else {
           stoolCol = rainbowPalette(h * 0.86 - uPhase + uOffset);
         }
         diffuseColor.rgb *= stoolCol;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         float extraEmit = (uSkinMode == 5) ? 0.55 : 0.08;
         totalEmissiveRadiance += diffuseColor.rgb * (extraEmit + uGlow * 0.24);`
      );
  };

  return mat;
}

// ============================================================================
// Dynamic GLTF Model Cache (Built-in + Any Custom Imported .glb / .gltf)
// ============================================================================
const loader = new GLTFLoader();
const modelCache = new Map(); // url -> Promise<{ groupTemplate, height, stackStep }>

function loadNormalizedModel(url, modelKey) {
  if (modelCache.has(url)) return modelCache.get(url);

  const prom = new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        // Normalize custom models to ~0.42m height so ANY imported GLB fits nicely!
        const isBuiltIn = modelKey === 'tall' || modelKey === 'chubby';
        let scale = 1.0;
        if (!isBuiltIn) {
          const maxDim = Math.max(size.x, size.y, size.z, 0.001);
          scale = 0.42 / maxDim;
        }

        const wrapper = new THREE.Group();
        root.scale.multiplyScalar(scale);
        root.updateMatrixWorld(true);
        const nb = new THREE.Box3().setFromObject(root);
        const nc = new THREE.Vector3();
        const ns = new THREE.Vector3();
        nb.getCenter(nc);
        nb.getSize(ns);
        root.position.set(-nc.x, -nb.min.y, -nc.z);
        wrapper.add(root);

        const h = Math.max(0.15, ns.y);
        // True non-clipping nesting offsets derived from wall slope & thickness
        const nestStep =
          modelKey === 'tall' ? 0.138 : modelKey === 'chubby' ? 0.160 : h;

        resolve({ template: wrapper, height: h, nestStep });
      },
      undefined,
      reject
    );
  });

  modelCache.set(url, prom);
  return prom;
}

// ============================================================================
// Scene Hierarchy: petRoot (bounce/wobble) -> userRotPivot (X/Y/Z) -> stackGroup
// ============================================================================
const petRoot = new THREE.Group();
scene.add(petRoot);

const userRotPivot = new THREE.Group();
petRoot.add(userRotPivot);

const stackGroup = new THREE.Group();
userRotPivot.add(stackGroup);

let currentPrefs = {
  workAnim: 'bounce',
  idleAnim: 'slow',
  soundEnabled: true,
};
let currentItems = [];
let currentStatus = 'idle';
let vacuumLocked = false;
let rotateMode = false;
let userRot = { x: 0, y: 0, z: 0 };

let stackLayers = []; // [{ group, baseY }]
let hitMeshes = [];
let stackSignature = '';
let totalStackHeight = 0.44;

async function rebuildStack() {
  const sig = JSON.stringify(currentItems);
  if (sig === stackSignature) return;
  stackSignature = sig;

  const loaded = [];
  for (const item of currentItems) {
    try {
      const m = await loadNormalizedModel(item.url, item.model);
      loaded.push({ item, ...m });
    } catch (e) {
      console.error('Model load failed:', item.url, e);
    }
  }
  if (JSON.stringify(currentItems) !== sig) return; // superseded

  while (stackGroup.children.length > 0) {
    stackGroup.remove(stackGroup.children[0]);
  }
  stackLayers = [];
  hitMeshes = [];

  let cursorY = 0;
  let maxTopY = 0.44;
  let prevEntry = null;
  let prevBaseY = 0;
  let prevScale = 1.0;

  loaded.forEach((entry, idx) => {
    let layerScale = 1.0;
    if (idx === 0) {
      cursorY = 0;
    } else {
      const prevModel = prevEntry.item.model;
      const curModel = entry.item.model;
      const sameStool =
        (prevModel === 'tall' && curModel === 'tall') ||
        (prevModel === 'chubby' && curModel === 'chubby');

      if (sameStool) {
        // Same plastic stool: realistic nested stacking with zero wall clipping
        cursorY = prevBaseY + prevEntry.nestStep * prevScale;
        layerScale = prevScale;
      } else {
        // Custom model / Antigravity Logo perched cleanly in the center of the stool seat!
        cursorY = prevBaseY + prevEntry.height * prevScale - 0.002;
        layerScale = 0.66;
      }
    }

    const clone = entry.template.clone(true);
    clone.scale.multiplyScalar(layerScale);
    const mat = createLayerMaterial(entry.item.skin, entry.height, idx * 0.12);
    clone.traverse((child) => {
      if (child.isMesh) {
        child.material = mat;
        hitMeshes.push(child);
      }
    });
    clone.position.y = cursorY;
    stackGroup.add(clone);
    stackLayers.push({ group: clone, baseY: cursorY });

    maxTopY = Math.max(maxTopY, cursorY + entry.height * layerScale);
    prevEntry = entry;
    prevBaseY = cursorY;
    prevScale = layerScale;
  });

  totalStackHeight = maxTopY;
  // Center pivot vertically so 3-axis rotation spins nicely around center of mass!
  const midY = totalStackHeight * 0.5;
  userRotPivot.position.y = midY;
  stackGroup.position.y = -midY;

  updateCameraFraming();
}

function updateCameraFraming() {
  // Fit camera cleanly to actual totalStackHeight (handles tall mixed stacks too!)
  const extraH = Math.max(0, totalStackHeight - 0.44);
  const dist = 1.08 + extraH * 1.45;
  camera.position.set(dist * 0.72, totalStackHeight * 0.72 + 0.30, dist * 0.74);
  camera.lookAt(0, totalStackHeight * 0.48, 0);
}

// ============================================================================
// Vacuum-Lock & Animations
// ============================================================================
let unstickProgress = 0.0;
let stuckTugAnim = 0.0;
let wallBounceAnim = 0.0;
let spinBurst = 0.0;

function addUnstickEffort(amount) {
  if (!vacuumLocked || currentItems.length < 2) return;
  unstickProgress = Math.min(100, unstickProgress + amount);
  stuckTugAnim = 1.0;
  playSqueak();

  if (unstickProgress >= 100) {
    unstickProgress = 0;
    playVacuumPop();
    showToast('✨ 啵——！分裂成功！', 1600);
    window.stoolPet.vacuumPopped();
  } else {
    showToast(`🔒 国产马德堡半球！拔出进度 ${Math.round(unstickProgress)}%`, 1400);
  }
}

// ============================================================================
// IPC Listeners
// ============================================================================
window.stoolPet.onUpdate((payload) => {
  if (payload.prefs) currentPrefs = { ...currentPrefs, ...payload.prefs };
  if (payload.agyStatus) currentStatus = payload.agyStatus;
  if (typeof payload.vacuumLocked === 'boolean') {
    vacuumLocked = payload.vacuumLocked;
    if (!vacuumLocked) unstickProgress = 0;
  }
  if (typeof payload.rotateMode === 'boolean') {
    rotateMode = payload.rotateMode;
    rotBadgeEl.classList.toggle('show', rotateMode);
    renderer.domElement.classList.toggle('rotating', rotateMode);
  }
  if (payload.rot) {
    userRot = { ...payload.rot };
  }
  if (Array.isArray(payload.items)) {
    currentItems = payload.items;
    rebuildStack();
  }
});

window.stoolPet.onEvent(({ event, data }) => {
  if (event === 'stacked') {
    playStackClick();
    if (data.locked) {
      setTimeout(() => playSqueak(), 120);
      showToast('🔒 真空吸死了！国产马德堡半球！', 2200);
    } else if (data.merged) {
      showToast(`🧲 咔嗒！自动吸附（${data.count} 把）`, 1500);
    } else {
      showToast(`🪑 已摞 ${data.count} 把`, 1300);
    }
  } else if (event === 'split-pop') {
    playVacuumPop();
    if (!data.fromVacuumPop) {
      showToast(`✨ 拆出去了！（剩 ${data.count} 把）`, 1300);
    }
  } else if (event === 'stuck-tug') {
    stuckTugAnim = 1.0;
    playSqueak();
    showToast('🔒 吸死了拔不动！狂甩鼠标或狂点拔开！', 2200);
  } else if (event === 'shake-impulse') {
    addUnstickEffort(14 * (data.strength || 1));
  } else if (event === 'stack-reset') {
    playPlasticTap(0.75, 0.30);
    showToast('💥 整摞端走，重新做凳！', 1600);
  } else if (event === 'wall-bounce') {
    wallBounceAnim = 1.0;
    playWallBonk(data.intensity || 0.7);
  } else if (event === 'toast' && data.text) {
    showToast(data.text, 1700);
  }
});

// ============================================================================
// Mouse Interaction (Move vs 3-Axis Rotation)
// ============================================================================
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2(-99, -99);
let isHoveringStool = false;
let isDraggingMove = false;
let isDraggingRot = false;
let downPos = { x: 0, y: 0 };
let lastRotPos = { x: 0, y: 0 };

function hitTestStool(clientX, clientY) {
  if (hitMeshes.length === 0) return false;
  pointerNDC.x = (clientX / window.innerWidth) * 2 - 1;
  pointerNDC.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);
  return raycaster.intersectObjects(hitMeshes, false).length > 0;
}

window.addEventListener('pointermove', (e) => {
  if (isDraggingRot) {
    const dx = e.clientX - lastRotPos.x;
    const dy = e.clientY - lastRotPos.y;
    lastRotPos = { x: e.clientX, y: e.clientY };
    userRot.y += dx * 0.015;
    userRot.x += dy * 0.015;
    return;
  }
  if (isDraggingMove) {
    window.stoolPet.dragMove();
    return;
  }
  const hit = hitTestStool(e.clientX, e.clientY);
  if (hit !== isHoveringStool) {
    isHoveringStool = hit;
    window.stoolPet.setIgnoreMouse(!hit);
  }
});

window.addEventListener('pointerdown', (e) => {
  if (!hitTestStool(e.clientX, e.clientY)) return;
  const wantRotate = rotateMode || e.shiftKey || e.button === 1;
  if ((e.button === 0 && wantRotate) || e.button === 1) {
    e.preventDefault();
    isDraggingRot = true;
    lastRotPos = { x: e.clientX, y: e.clientY };
    renderer.domElement.classList.add('rotating');
    return;
  }
  if (e.button === 0) {
    isDraggingMove = true;
    downPos = { x: e.clientX, y: e.clientY };
    renderer.domElement.classList.add('dragging');
    window.stoolPet.dragStart();
  }
});

window.addEventListener('pointerup', (e) => {
  if (isDraggingRot) {
    isDraggingRot = false;
    renderer.domElement.classList.toggle('rotating', rotateMode);
    window.stoolPet.updateRot(userRot);
    return;
  }
  if (isDraggingMove) {
    isDraggingMove = false;
    renderer.domElement.classList.remove('dragging');
    window.stoolPet.dragEnd();

    const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
    if (moved < 5) {
      if (vacuumLocked && currentItems.length >= 2) {
        addUnstickEffort(16);
      } else {
        playPlasticTap(1.0 + Math.random() * 0.14, 0.22);
      }
    }
  }
});

window.addEventListener(
  'wheel',
  (e) => {
    if ((rotateMode || e.shiftKey) && hitTestStool(e.clientX, e.clientY)) {
      e.preventDefault();
      userRot.z += (e.deltaY > 0 ? 1 : -1) * 0.14;
      window.stoolPet.updateRot(userRot);
    }
  },
  { passive: false }
);

window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (hitTestStool(e.clientX, e.clientY)) {
    window.stoolPet.showContextMenu();
  }
});

window.addEventListener('dblclick', (e) => {
  if (rotateMode) return;
  if (hitTestStool(e.clientX, e.clientY)) {
    if (vacuumLocked && currentItems.length >= 2) {
      addUnstickEffort(22);
    } else {
      spinBurst = 1.0;
      playPlasticTap(1.35, 0.26);
    }
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  updateCameraFraming();
});

// ============================================================================
// Main Animation Loop
// ============================================================================
const clock = new THREE.Clock();
let phase = 0.0;
let glowMix = 0.0;
let bounceMix = 0.0;
let baseRotY = 0.0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  const isWorking = currentStatus === 'working';
  const wantBounce = isWorking && currentPrefs.workAnim === 'bounce';

  glowMix += ((isWorking ? 1.0 : 0.0) - glowMix) * Math.min(1, dt * 6.0);
  bounceMix += ((wantBounce ? 1.0 : 0.0) - bounceMix) * Math.min(1, dt * 6.0);

  let phaseSpeed = 0.0;
  if (isWorking) {
    phaseSpeed = currentPrefs.workAnim === 'bounce' ? 1.15 : 0.95;
  } else if (currentPrefs.idleAnim === 'slow') {
    phaseSpeed = 0.08;
  } else {
    const nearestZero = Math.round(phase);
    phase += (nearestZero - phase) * Math.min(1, dt * 3.5);
  }
  if (spinBurst > 0.001) phaseSpeed += 1.6 * spinBurst;
  phase += phaseSpeed * dt;
  sharedUniforms.uPhase.value = phase;
  sharedUniforms.uGlow.value = Math.max(glowMix, spinBurst * 0.9);

  let burstRotY = 0.0;
  let burstY = 0.0;
  if (spinBurst > 0.001) {
    spinBurst = Math.max(0.0, spinBurst - dt * 1.45);
    const p = 1.0 - spinBurst;
    const ease = 1.0 - Math.pow(1.0 - p, 3);
    burstRotY = ease * Math.PI * 2.0;
    burstY = Math.sin(p * Math.PI) * 0.11;
    if (spinBurst === 0) burstRotY = 0.0;
  }

  let wallSquash = 0.0;
  let wallTilt = 0.0;
  if (wallBounceAnim > 0.001) {
    wallBounceAnim = Math.max(0.0, wallBounceAnim - dt * 3.8);
    wallSquash = Math.sin(wallBounceAnim * Math.PI) * 0.14;
    wallTilt = Math.sin(wallBounceAnim * Math.PI * 3.0) * 0.22 * wallBounceAnim;
  }

  const hopWave = Math.abs(Math.sin(elapsed * 7.2));
  const hopY = hopWave * 0.065 * bounceMix;
  const wobbleZ = Math.sin(elapsed * 7.2) * 0.11 * bounceMix + wallTilt;
  const wobbleX = Math.cos(elapsed * 3.6) * 0.05 * bounceMix;

  const squash = (1.0 - hopWave) * 0.07 * bounceMix + wallSquash;
  const sy = 1.0 - squash + hopWave * 0.04 * bounceMix;
  const sxz = 1.0 + squash * 0.55;

  if (wantBounce && !rotateMode) {
    baseRotY += dt * 0.75;
  } else if (isWorking && !rotateMode) {
    baseRotY += (Math.sin(elapsed * 1.4) * 0.12 - baseRotY) * Math.min(1, dt * 3.0);
  } else {
    const targetRot = Math.round(baseRotY / (Math.PI * 2)) * (Math.PI * 2);
    baseRotY += (targetRot - baseRotY) * Math.min(1, dt * 3.0);
  }

  petRoot.position.y = hopY + burstY;
  petRoot.rotation.set(wobbleX, baseRotY + burstRotY, wobbleZ);
  petRoot.scale.set(sxz, sy, sxz);

  // Apply user's custom 3-axis rotation on the inner pivot
  userRotPivot.rotation.set(userRot.x, userRot.y, userRot.z);

  // Vacuum-lock stubborn tug animation on top layer
  if (stuckTugAnim > 0.001) {
    stuckTugAnim = Math.max(0.0, stuckTugAnim - dt * 4.5);
  }
  if (stackLayers.length >= 2) {
    const top = stackLayers[stackLayers.length - 1];
    const tugLift = Math.sin(stuckTugAnim * Math.PI) * 0.028 + (unstickProgress / 100) * 0.022;
    const tugJitter = Math.sin(elapsed * 48) * 0.06 * stuckTugAnim;
    top.group.position.y = top.baseY + tugLift;
    top.group.rotation.z = tugJitter;
  }

  if (unstickProgress > 0 && stuckTugAnim <= 0.01) {
    unstickProgress = Math.max(0, unstickProgress - dt * 6.5);
  }

  const heightFactor = Math.max(0.65, 1.0 - (hopY + burstY) * 2.4);
  shadowMesh.scale.setScalar(heightFactor);
  shadowMesh.material.opacity = heightFactor;

  renderer.render(scene, camera);
}

animate();
