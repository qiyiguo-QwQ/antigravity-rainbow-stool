const { app, BrowserWindow, ipcMain, Menu, screen, dialog, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const IS_PACKAGED = app.isPackaged;
const DATA_DIR = IS_PACKAGED ? path.dirname(app.getPath('exe')) : path.resolve(__dirname, '..');
const ASSETS_DIR = IS_PACKAGED ? path.join(__dirname, 'assets') : path.resolve(__dirname, '..');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const PREFS_FILE = path.join(DATA_DIR, 'prefs.json');
const CUSTOM_MODELS_DIR = path.join(DATA_DIR, 'custom_models');

const BASE_W = 240;
const BASE_H = 260;

fs.mkdirSync(CUSTOM_MODELS_DIR, { recursive: true });

const defaultPrefs = {
  workAnim: 'bounce',        // 'bounce' | 'flow'
  idleAnim: 'slow',          // 'slow' | 'static'
  soundEnabled: true,
  alwaysOnTop: true,
  gravityEnabled: true,      // 🌍 Desktop gravity ON/OFF
  antigravityFloat: true,    // 🪐 Levitate off taskbar while Antigravity works!
  scale: 1.0,
  maxInstances: 8,           // Editable in prefs.json (0 = unlimited 💀)
  maxStack: 6,               // Editable in prefs.json (0 = unlimited 💀)
  savedInstances: null,      // [{ x, y, items: [{model, skin}], rot: {x,y,z}, vacuumLocked }]
};

let prefs = loadPrefs();
let agyState = { state: 'idle', ts: 0 };
let isTestingWorking = false;
let testTimer = null;
let prevEffectiveStatus = 'idle';

const instances = new Map(); // id -> instance object
let nextId = 1;

function loadPrefs() {
  try {
    if (fs.existsSync(PREFS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(PREFS_FILE, 'utf8'));
      const merged = { ...defaultPrefs, ...raw };
      if (typeof merged.maxInstances !== 'number' || merged.maxInstances < 0) merged.maxInstances = 8;
      if (typeof merged.maxStack !== 'number' || merged.maxStack < 0) merged.maxStack = 6;
      return merged;
    }
  } catch (_) {}
  return { ...defaultPrefs };
}

function savePrefs() {
  try {
    const saved = [];
    for (const inst of instances.values()) {
      saved.push({
        x: Math.round(inst.x),
        y: Math.round(inst.y),
        items: inst.items,
        rot: inst.rot,
        vacuumLocked: inst.vacuumLocked,
      });
    }
    prefs.savedInstances = saved.length > 0 ? saved : prefs.savedInstances;
    fs.writeFileSync(PREFS_FILE, JSON.stringify(prefs, null, 2), 'utf8');
  } catch (_) {}
}

function listCustomModels() {
  try {
    return fs
      .readdirSync(CUSTOM_MODELS_DIR)
      .filter((f) => /\.(glb|gltf)$/i.test(f))
      .sort()
      .map((filename) => ({
        key: `custom:${filename}`,
        label: filename.replace(/\.(glb|gltf)$/i, ''),
        fileUrl: pathToFileURL(path.join(CUSTOM_MODELS_DIR, filename)).href,
      }));
  } catch (_) {
    return [];
  }
}

function resolveModelUrl(modelKey) {
  if (modelKey === 'tall') {
    return pathToFileURL(path.join(ASSETS_DIR, 'plastic_stool_tall_clay.glb')).href;
  }
  if (modelKey === 'chubby') {
    return pathToFileURL(path.join(ASSETS_DIR, 'plastic_stool_chubby_clay.glb')).href;
  }
  if (typeof modelKey === 'string' && modelKey.startsWith('custom:')) {
    const fname = modelKey.slice('custom:'.length);
    const full = path.join(CUSTOM_MODELS_DIR, fname);
    if (fs.existsSync(full)) return pathToFileURL(full).href;
  }
  return pathToFileURL(path.join(ASSETS_DIR, 'plastic_stool_tall_clay.glb')).href;
}

function getEffectiveState() {
  if (isTestingWorking) return 'working';
  const fresh = Date.now() - (agyState.ts || 0) < 90000;
  return agyState.state === 'working' && fresh ? 'working' : 'idle';
}

function getFixedSize(itemsOrCount) {
  let extraUnits = 0;
  if (Array.isArray(itemsOrCount)) {
    for (let i = 1; i < itemsOrCount.length; i++) {
      const prev = itemsOrCount[i - 1].model;
      const cur = itemsOrCount[i].model;
      const sameStool = (prev === 'tall' && cur === 'tall') || (prev === 'chubby' && cur === 'chubby');
      extraUnits += sameStool ? 26 : 44;
    }
  } else {
    extraUnits = Math.max(0, (itemsOrCount || 1) - 1) * 26;
  }
  const extraH = Math.min(260, extraUnits);
  return {
    w: Math.round(BASE_W * prefs.scale),
    h: Math.round((BASE_H + extraH) * prefs.scale),
  };
}

function sendUpdate(inst) {
  if (!inst || !inst.win || inst.win.isDestroyed()) return;
  const resolvedItems = inst.items.map((it) => ({
    model: it.model,
    skin: it.skin,
    url: resolveModelUrl(it.model),
  }));
  inst.win.webContents.send('pet-update', {
    id: inst.id,
    prefs,
    items: resolvedItems,
    rot: inst.rot,
    rotateMode: inst.rotateMode,
    vacuumLocked: inst.vacuumLocked,
    agyStatus: getEffectiveState(),
    isTestingWorking,
  });
}

function broadcastAll() {
  for (const inst of instances.values()) {
    sendUpdate(inst);
  }
}

function sendEvent(inst, event, data = {}) {
  if (!inst || !inst.win || inst.win.isDestroyed()) return;
  inst.win.webContents.send('pet-event', { event, data });
}

function syncInstanceBoundsKeepBottom(inst) {
  if (!inst || !inst.win || inst.win.isDestroyed()) return;
  const { w, h } = getFixedSize(inst.items);
  inst.x = inst.x + (inst.w - w) / 2;
  inst.y = inst.y + (inst.h - h); // anchor bottom
  inst.w = w;
  inst.h = h;
  inst.win.setBounds(
    { x: Math.round(inst.x), y: Math.round(inst.y), width: w, height: h },
    false
  );
}

function createInstance(opts = {}) {
  if (prefs.maxInstances > 0 && instances.size >= prefs.maxInstances) {
    return null;
  }

  const id = nextId++;
  const items =
    Array.isArray(opts.items) && opts.items.length > 0
      ? opts.items.map((it) => ({ model: it.model || 'tall', skin: it.skin || 'rainbow' }))
      : [{ model: opts.model || 'tall', skin: opts.skin || 'rainbow' }];

  const { w, h } = getFixedSize(items);
  const wa = screen.getPrimaryDisplay().workArea;
  const x = typeof opts.x === 'number' ? opts.x : wa.x + wa.width - w - 28 - (instances.size * 36) % 240;
  const y = typeof opts.y === 'number' ? opts.y : wa.y + wa.height - h - 18;

  const win = new BrowserWindow({
    x: Math.round(x),
    y: Math.round(y),
    width: w,
    height: h,
    title: '',
    transparent: true,
    frame: false,
    thickFrame: false,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    focusable: false,
    alwaysOnTop: prefs.alwaysOnTop,
    skipTaskbar: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setAlwaysOnTop(prefs.alwaysOnTop, 'screen-saver');
  win.setIgnoreMouseEvents(false);
  win.loadFile(path.join(__dirname, 'index.html'));

  const inst = {
    id,
    win,
    items,
    rot: opts.rot ? { ...opts.rot } : { x: 0, y: 0, z: 0 },
    rotateMode: false,
    vacuumLocked: Boolean(opts.vacuumLocked && items.length >= 2),
    x,
    y,
    w,
    h,
    vx: opts.vx || 0,
    vy: opts.vy || 0,
    isDragging: false,
    dragState: null,
    snapCooldownUntil: opts.snapCooldownUntil || 0,
    floatBaseY: null,
    floatPhase: Math.random() * Math.PI * 2,
    resting: false,
  };

  instances.set(id, inst);

  win.webContents.on('did-finish-load', () => {
    sendUpdate(inst);
    if (opts.onSpawnToast) {
      sendEvent(inst, 'toast', { text: opts.onSpawnToast });
    }
  });

  win.on('closed', () => {
    instances.delete(id);
    if (instances.size === 0) {
      app.quit();
    }
  });

  savePrefs();
  return inst;
}

function removeInstance(inst) {
  if (!inst) return;
  instances.delete(inst.id);
  if (inst.win && !inst.win.isDestroyed()) {
    inst.win.destroy();
  }
  savePrefs();
}

function findInstanceByWebContents(wc) {
  for (const inst of instances.values()) {
    if (inst.win && !inst.win.isDestroyed() && inst.win.webContents === wc) {
      return inst;
    }
  }
  return null;
}

// ============================================================================
// Stacking, Splitting ("拆开变两把独立椅子"), & Fall-to-Snap Auto-Stacking
// ============================================================================
function stackOneOnInstance(inst) {
  if (prefs.maxStack > 0 && inst.items.length >= prefs.maxStack) {
    sendEvent(inst, 'toast', { text: `已达单摞上限 ${prefs.maxStack} 把（可在菜单调高）` });
    return;
  }
  const top = inst.items[inst.items.length - 1];
  inst.items.push({ model: top.model, skin: top.skin });

  let lockedNow = false;
  if (inst.items.length >= 2 && !inst.vacuumLocked && Math.random() < 0.45) {
    inst.vacuumLocked = true;
    lockedNow = true;
  }
  syncInstanceBoundsKeepBottom(inst);
  sendUpdate(inst);
  sendEvent(inst, 'stacked', { locked: lockedNow, count: inst.items.length });
  savePrefs();
}

function splitTopStoolOut(inst, fromVacuumPop = false) {
  if (inst.items.length <= 1) {
    sendEvent(inst, 'toast', { text: '只剩最后一把孤寡凳了' });
    return;
  }
  if (inst.vacuumLocked && !fromVacuumPop) {
    sendEvent(inst, 'stuck-tug');
    return;
  }

  const poppedItem = inst.items.pop();
  if (inst.items.length < 2) inst.vacuumLocked = false;
  syncInstanceBoundsKeepBottom(inst);
  sendUpdate(inst);

  // Spawn popped top stool as a REAL independent desktop pet window!
  const dir = Math.random() > 0.5 ? 1 : -1;
  const canSpawn = prefs.maxInstances === 0 || instances.size < prefs.maxInstances;
  if (canSpawn) {
    const { w: nw, h: nh } = getFixedSize(1);
    const spawnX = inst.x + (inst.w - nw) / 2 + dir * 24;
    const spawnY = Math.max(0, inst.y - 28);
    createInstance({
      items: [poppedItem],
      x: spawnX,
      y: spawnY,
      vx: dir * (7.5 + Math.random() * 4.5),
      vy: prefs.gravityEnabled ? -13.5 : -6.5,
      snapCooldownUntil: Date.now() + 950,
      onSpawnToast: fromVacuumPop ? '✨ 啵——！成功分离！' : '🪑 独立出厂！',
    });
    sendEvent(inst, 'split-pop', { count: inst.items.length, fromVacuumPop });
  } else {
    sendEvent(inst, 'toast', {
      text: `已达桌面实体上限 ${prefs.maxInstances}（可在菜单调高）`,
    });
    sendEvent(inst, 'split-pop', { count: inst.items.length, fromVacuumPop });
  }
  savePrefs();
}

function mergeIntoTarget(fallingInst, targetInst) {
  if (!fallingInst || !targetInst || fallingInst.id === targetInst.id) return;
  if (prefs.maxStack > 0 && targetInst.items.length + fallingInst.items.length > prefs.maxStack) {
    return;
  }

  targetInst.items.push(...fallingInst.items);
  let lockedNow = false;
  if (targetInst.items.length >= 2 && !targetInst.vacuumLocked && Math.random() < 0.42) {
    targetInst.vacuumLocked = true;
    lockedNow = true;
  }

  removeInstance(fallingInst);
  syncInstanceBoundsKeepBottom(targetInst);
  sendUpdate(targetInst);
  sendEvent(targetInst, 'stacked', {
    locked: lockedNow,
    count: targetInst.items.length,
    merged: true,
  });
  savePrefs();
}

function isStoolModel(modelKey) {
  return modelKey === 'tall' || modelKey === 'chubby';
}

function canStackAOnB(topOfBModel, bottomOfAModel) {
  // Same plastic stool -> realistic nested stacking
  if (isStoolModel(topOfBModel) && topOfBModel === bottomOfAModel) return 'nest';
  // Custom model / Antigravity Logo perching on a stool -> mini figurine perch!
  if (isStoolModel(topOfBModel) && !isStoolModel(bottomOfAModel)) return 'perch';
  // Mismatched plastic stools (tall on chubby, chubby on tall) or stacking onto a logo -> cannot balance, slide off!
  return 'slide';
}

function trySnapOnOthers(inst) {
  const now = Date.now();
  if (now < inst.snapCooldownUntil) return false;
  if (inst.isDragging) return false;

  const cxA = inst.x + inst.w / 2;
  const botA = inst.y + inst.h;
  const bottomAModel = inst.items[0].model;

  for (const other of instances.values()) {
    if (other.id === inst.id || other.isDragging) continue;
    if (now < other.snapCooldownUntil) continue;

    const cxB = other.x + other.w / 2;
    const topSeatB = other.y + other.h * 0.28;

    const horizDist = Math.abs(cxA - cxB);
    const vertDiff = botA - topSeatB;

    if (horizDist < 68 * prefs.scale && vertDiff >= -28 && vertDiff <= 58) {
      const topBModel = other.items[other.items.length - 1].model;
      const rule = canStackAOnB(topBModel, bottomAModel);

      if (rule === 'slide') {
        // Realistic physics: mismatched stool types can't nest -> clack and slide off!
        const dir = cxA >= cxB ? 1 : -1;
        inst.vx = dir * (6.5 + Math.random() * 2.5);
        inst.vy = -5.5;
        inst.resting = false;
        inst.snapCooldownUntil = now + 700;
        sendEvent(inst, 'wall-bounce', { intensity: 0.65 });
        sendEvent(inst, 'toast', { text: '🪑 型号不同摞不稳！滑下来了！' });
        sendEvent(other, 'wall-bounce', { intensity: 0.45 });
        return false;
      }

      if (prefs.maxStack > 0 && other.items.length + inst.items.length > prefs.maxStack) continue;
      mergeIntoTarget(inst, other);
      return true;
    }
  }
  return false;
}

// ============================================================================
// Unified 60fps Desktop Physics Loop (Gravity + Antigravity Float + Fling + Snap)
// ============================================================================
let physicsTick = 0;

function stepPhysics() {
  physicsTick += 1;
  const status = getEffectiveState();
  const antigravActive = prefs.gravityEnabled && prefs.antigravityFloat && status === 'working';

  // Trigger a gentle initial lift when Antigravity transitions idle -> working
  if (status !== prevEffectiveStatus) {
    if (antigravActive) {
      for (const inst of instances.values()) {
        inst.resting = false;
        inst.floatBaseY = Math.max(20, inst.y - (85 + Math.random() * 45));
        inst.vy = -5.5;
      }
    } else if (prevEffectiveStatus === 'working' && prefs.gravityEnabled) {
      // Gravity snaps back on! Drop back to taskbar!
      for (const inst of instances.values()) {
        inst.floatBaseY = null;
        inst.resting = false;
      }
    }
    prevEffectiveStatus = status;
  }

  const wa = screen.getPrimaryDisplay().workArea;
  const list = Array.from(instances.values());

  for (const inst of list) {
    if (!instances.has(inst.id)) continue; // might have been merged earlier in this frame
    if (!inst.win || inst.win.isDestroyed() || inst.isDragging) continue;

    const minX = wa.x;
    const maxX = wa.x + wa.width - inst.w;
    const minY = wa.y;
    const maxY = wa.y + wa.height - inst.h;

    if (antigravActive) {
      // 🪐 True Antigravity Float! Gently levitate & bob in mid-air
      if (inst.floatBaseY === null) {
        inst.floatBaseY = Math.max(minY + 30, inst.y - 95);
      }
      const targetY =
        inst.floatBaseY + Math.sin(physicsTick * 0.065 + inst.floatPhase) * 14;
      inst.vy += (targetY - inst.y) * 0.035;
      inst.vy *= 0.86;
      inst.vx *= 0.94;
      inst.x += inst.vx;
      inst.y += inst.vy;
    } else if (prefs.gravityEnabled) {
      // 🌍 Desktop Gravity ON
      if (!inst.resting || Math.abs(inst.vx) > 0.35 || Math.abs(inst.vy) > 0.35 || inst.y < maxY - 1) {
        inst.resting = false;
        inst.vy += 0.72; // gravity acceleration
        inst.x += inst.vx;
        inst.y += inst.vy;
        inst.vx *= 0.982;
      } else {
        continue;
      }
    } else {
      // 🪐 Zero-G Free Float (air-hockey fling physics)
      if (Math.hypot(inst.vx, inst.vy) < 0.45) {
        inst.vx = 0;
        inst.vy = 0;
        continue;
      }
      inst.x += inst.vx;
      inst.y += inst.vy;
      inst.vx *= 0.962;
      inst.vy *= 0.962;
    }

    let bounced = false;
    let bounceIntensity = 0;

    if (inst.x < minX) {
      inst.x = minX;
      bounceIntensity = Math.max(bounceIntensity, Math.abs(inst.vx) / 22);
      inst.vx = Math.abs(inst.vx) * 0.72;
      bounced = true;
    } else if (inst.x > maxX) {
      inst.x = maxX;
      bounceIntensity = Math.max(bounceIntensity, Math.abs(inst.vx) / 22);
      inst.vx = -Math.abs(inst.vx) * 0.72;
      bounced = true;
    }

    if (inst.y < minY) {
      inst.y = minY;
      bounceIntensity = Math.max(bounceIntensity, Math.abs(inst.vy) / 22);
      inst.vy = Math.abs(inst.vy) * 0.65;
      bounced = true;
    } else if (inst.y >= maxY) {
      inst.y = maxY;
      if (prefs.gravityEnabled && !antigravActive) {
        if (Math.abs(inst.vy) > 2.4) {
          bounceIntensity = Math.max(bounceIntensity, Math.abs(inst.vy) / 20);
          inst.vy = -Math.abs(inst.vy) * 0.42;
          inst.vx *= 0.84;
          bounced = true;
        } else {
          inst.vy = 0;
          inst.vx *= 0.78;
          if (Math.abs(inst.vx) < 0.35) {
            inst.vx = 0;
            inst.resting = true;
          }
        }
      } else {
        bounceIntensity = Math.max(bounceIntensity, Math.abs(inst.vy) / 22);
        inst.vy = -Math.abs(inst.vy) * 0.72;
        bounced = true;
      }
    }

    inst.win.setBounds(
      { x: Math.round(inst.x), y: Math.round(inst.y), width: inst.w, height: inst.h },
      false
    );

    if (bounced && bounceIntensity > 0.10) {
      sendEvent(inst, 'wall-bounce', { intensity: Math.min(1, bounceIntensity) });
    }

    // Check fall-to-snap stacking onto another stool!
    if (inst.vy >= 0 && trySnapOnOthers(inst)) {
      continue;
    }
  }
}

// ============================================================================
// Context Menu (Per Instance)
// ============================================================================
async function importCustomModelForInstance(inst) {
  const res = await dialog.showOpenDialog(inst.win, {
    title: '选择自定义 3D 模型 (.glb / .gltf)',
    filters: [{ name: 'glTF 3D 模型', extensions: ['glb', 'gltf'] }],
    properties: ['openFile'],
  });
  if (res.canceled || !res.filePaths || res.filePaths.length === 0) return;

  const src = res.filePaths[0];
  const baseName = path.basename(src);
  const dst = path.join(CUSTOM_MODELS_DIR, baseName);
  try {
    if (path.resolve(src) !== path.resolve(dst)) {
      fs.copyFileSync(src, dst);
    }
    const key = `custom:${baseName}`;
    for (const it of inst.items) it.model = key;
    sendUpdate(inst);
    sendEvent(inst, 'toast', { text: `✨ 已导入：${baseName}` });
    savePrefs();
  } catch (err) {
    sendEvent(inst, 'toast', { text: '导入失败，请确认文件可读' });
  }
}

function buildContextMenu(inst) {
  const status = getEffectiveState();
  const statusLabel =
    status === 'working'
      ? isTestingWorking
        ? '🌈 状态：试跑狂暴模式中...'
        : '⚡ 状态：反重力干活中！'
      : '💤 状态：反重力摸鱼中';

  const maxStackTxt = prefs.maxStack === 0 ? '∞' : prefs.maxStack;
  const maxInstTxt = prefs.maxInstances === 0 ? '∞' : prefs.maxInstances;
  const topItem = inst.items[inst.items.length - 1];

  const customModels = listCustomModels();
  const modelSubmenu = [
    {
      label: '🪑 高挑经典款（原味大排档）',
      type: 'radio',
      checked: topItem.model === 'tall',
      click: () => {
        for (const it of inst.items) it.model = 'tall';
        sendUpdate(inst);
        savePrefs();
      },
    },
    {
      label: '🪑 矮胖方墩款（Q萌桌宠）',
      type: 'radio',
      checked: topItem.model === 'chubby',
      click: () => {
        for (const it of inst.items) it.model = 'chubby';
        sendUpdate(inst);
        savePrefs();
      },
    },
    ...(customModels.length > 0
      ? [
          { type: 'separator' },
          ...customModels.map((cm) => ({
            label: `✨ 本地模型：${cm.label}`,
            type: 'radio',
            checked: topItem.model === cm.key,
            click: () => {
              for (const it of inst.items) it.model = cm.key;
              sendUpdate(inst);
              savePrefs();
            },
          })),
        ]
      : []),
    { type: 'separator' },
    {
      label: '📂 导入本地 3D 模型 (.glb / .gltf)...',
      click: () => importCustomModelForInstance(inst),
    },
    {
      label: '📁 打开 custom_models 文件夹',
      click: () => shell.openPath(CUSTOM_MODELS_DIR),
    },
  ];

  const setPose = (rx, ry, rz, label) => {
    inst.rot = { x: rx, y: ry, z: rz };
    sendUpdate(inst);
    sendEvent(inst, 'toast', { text: label });
    savePrefs();
  };

  return Menu.buildFromTemplate([
    { label: `🌈 彩虹塑料凳桌宠 #${inst.id}（桌面共 ${instances.size}/${maxInstTxt} 个）`, enabled: false },
    { label: statusLabel, enabled: false },
    {
      label: inst.vacuumLocked
        ? `🔒 国产马德堡半球已吸死（${inst.items.length}把）！狂甩或狂点拔开`
        : `🪑 当前已摞：${inst.items.length} / ${maxStackTxt} 把`,
      enabled: false,
    },
    { type: 'separator' },
    {
      label: `➕ 再摞一把（${inst.items.length}/${maxStackTxt}）`,
      enabled: prefs.maxStack === 0 || inst.items.length < prefs.maxStack,
      click: () => stackOneOnInstance(inst),
    },
    {
      label: inst.vacuumLocked ? '🧲 尝试拔下来一把（已吸死！）' : '➖ 拔下来一把（分裂成独立凳子）',
      enabled: inst.items.length > 1,
      click: () => splitTopStoolOut(inst, false),
    },
    {
      label: '🔒 手动真空吸死（体验马德堡半球）',
      enabled: inst.items.length >= 2 && !inst.vacuumLocked,
      click: () => {
        inst.vacuumLocked = true;
        sendUpdate(inst);
        sendEvent(inst, 'stuck-tug');
        savePrefs();
      },
    },
    {
      label: '💥 拔不动了，整摞端走重来',
      enabled: inst.items.length > 1,
      click: () => {
        inst.items = [inst.items[0]];
        inst.vacuumLocked = false;
        syncInstanceBoundsKeepBottom(inst);
        sendUpdate(inst);
        sendEvent(inst, 'stack-reset');
        savePrefs();
      },
    },
    { type: 'separator' },
    {
      label: `🪑 桌面再生成一把独立凳子（${instances.size}/${maxInstTxt}）`,
      enabled: prefs.maxInstances === 0 || instances.size < prefs.maxInstances,
      click: () => {
        const spawned = createInstance({
          model: topItem.model,
          skin: topItem.skin,
          x: inst.x - 110,
          y: Math.max(20, inst.y - 60),
          vx: -4.5,
          vy: -8.0,
          snapCooldownUntil: Date.now() + 800,
          onSpawnToast: '🪑 新凳子报到！',
        });
        if (!spawned) {
          sendEvent(inst, 'toast', { text: '已达桌面实体上限！' });
        }
      },
    },
    ...(instances.size > 1
      ? [
          {
            label: '🗑️ 收起当前这把凳子',
            click: () => removeInstance(inst),
          },
        ]
      : []),
    { type: 'separator' },
    { label: '造型预设 & 自定义导入', submenu: modelSubmenu },
    {
      label: '🎨 塑料皮肤盲盒',
      submenu: [
        ['rainbow', '🌈 炫彩原味彩虹'],
        ['stall_red', '🔴 大排档经典大红'],
        ['stall_blue', '🔵 塑料宝蓝'],
        ['night_green', '🟢 夜市荧光绿'],
        ['jelly', '🫧 透明果冻彩虹'],
        ['wireframe', '⚡ 赛博霓虹线框'],
      ].map(([key, label]) => ({
        label,
        type: 'radio',
        checked: topItem.skin === key,
        click: () => {
          for (const it of inst.items) it.skin = key;
          sendUpdate(inst);
          savePrefs();
        },
      })),
    },
    {
      label: '🧭 旋转与姿势（X/Y/Z）',
      submenu: [
        {
          label: '🖱️ 鼠标自由旋转模式（左键转XY / 滚轮转Z）',
          type: 'checkbox',
          checked: inst.rotateMode,
          click: (item) => {
            inst.rotateMode = item.checked;
            sendUpdate(inst);
            sendEvent(inst, 'toast', {
              text: inst.rotateMode
                ? '🧭 旋转模式已开：左键转XY，滚轮转Z'
                : '✋ 已切回拖拽移动模式',
            });
          },
        },
        { type: 'separator' },
        { label: '🧍 端正站姿（重置角度）', click: () => setPose(0, 0, 0, '🧭 角度已回正') },
        { label: '🙃 歪头卖萌', click: () => setPose(0.15, 0.35, -0.38, '🙃 歪头卖萌') },
        { label: '🛌 躺平摆烂', click: () => setPose(0, 0.3, Math.PI * 0.5, '🛌 躺平了，爱咋咋地') },
        { label: '🤸 四脚朝天', click: () => setPose(0, 0, Math.PI, '🤸 四脚朝天！') },
      ],
    },
    {
      label: '🌍 重力与上限设置',
      submenu: [
        {
          label: '🌍 开启桌面重力（落到任务栏）',
          type: 'checkbox',
          checked: prefs.gravityEnabled,
          click: (item) => {
            prefs.gravityEnabled = item.checked;
            for (const x of instances.values()) {
              x.resting = false;
              x.floatBaseY = null;
            }
            savePrefs();
            broadcastAll();
          },
        },
        {
          label: '🪐 反重力干活时自动浮空彩蛋',
          type: 'checkbox',
          checked: prefs.antigravityFloat,
          click: (item) => {
            prefs.antigravityFloat = item.checked;
            savePrefs();
            broadcastAll();
          },
        },
        { type: 'separator' },
        {
          label: `桌面独立实体上限（当前：${maxInstTxt}）`,
          submenu: [6, 12, 24, 0].map((v) => ({
            label: v === 0 ? '💀 无上限（后果自负）' : `${v} 个`,
            type: 'radio',
            checked: prefs.maxInstances === v,
            click: () => {
              prefs.maxInstances = v;
              savePrefs();
              broadcastAll();
            },
          })),
        },
        {
          label: `单摞叠叠乐上限（当前：${maxStackTxt}）`,
          submenu: [6, 12, 30, 0].map((v) => ({
            label: v === 0 ? '💀 无上限（直冲云霄）' : `${v} 把`,
            type: 'radio',
            checked: prefs.maxStack === v,
            click: () => {
              prefs.maxStack = v;
              savePrefs();
              broadcastAll();
            },
          })),
        },
        {
          label: '📝 打开 prefs.json 手动改任意上限',
          click: () => {
            savePrefs();
            shell.openPath(PREFS_FILE);
          },
        },
      ],
    },
    {
      label: '工作模式预设（反重力干活时）',
      submenu: [
        {
          label: '狂喜蹦跶（极速炫彩 + 开心蹦跶晃悠）',
          type: 'radio',
          checked: prefs.workAnim === 'bounce',
          click: () => {
            prefs.workAnim = 'bounce';
            savePrefs();
            broadcastAll();
          },
        },
        {
          label: '沉稳跑马灯（仅极速炫彩流动）',
          type: 'radio',
          checked: prefs.workAnim === 'flow',
          click: () => {
            prefs.workAnim = 'flow';
            savePrefs();
            broadcastAll();
          },
        },
      ],
    },
    {
      label: '待机模式（反重力空闲时）',
      submenu: [
        {
          label: '缓慢呼吸渐变',
          type: 'radio',
          checked: prefs.idleAnim === 'slow',
          click: () => {
            prefs.idleAnim = 'slow';
            savePrefs();
            broadcastAll();
          },
        },
        {
          label: '静止原味彩虹',
          type: 'radio',
          checked: prefs.idleAnim === 'static',
          click: () => {
            prefs.idleAnim = 'static';
            savePrefs();
            broadcastAll();
          },
        },
      ],
    },
    {
      label: '桌宠大小',
      submenu: [0.75, 1.0, 1.3].map((sc) => ({
        label: sc === 0.75 ? '小号 (75%)' : sc === 1.0 ? '标准 (100%)' : '大号 (130%)',
        type: 'radio',
        checked: prefs.scale === sc,
        click: () => {
          prefs.scale = sc;
          for (const x of instances.values()) {
            syncInstanceBoundsKeepBottom(x);
          }
          savePrefs();
          broadcastAll();
        },
      })),
    },
    { type: 'separator' },
    {
      label: '🔊 空心塑料音效',
      type: 'checkbox',
      checked: prefs.soundEnabled,
      click: (item) => {
        prefs.soundEnabled = item.checked;
        savePrefs();
        broadcastAll();
      },
    },
    {
      label: '✨ 预览工作状态 + 浮空彩蛋（6 秒）',
      click: () => {
        isTestingWorking = true;
        broadcastAll();
        if (testTimer) clearTimeout(testTimer);
        testTimer = setTimeout(() => {
          isTestingWorking = false;
          broadcastAll();
        }, 6000);
      },
    },
    {
      label: '📌 始终置顶',
      type: 'checkbox',
      checked: prefs.alwaysOnTop,
      click: (item) => {
        prefs.alwaysOnTop = item.checked;
        for (const x of instances.values()) {
          if (x.win && !x.win.isDestroyed()) {
            x.win.setAlwaysOnTop(prefs.alwaysOnTop, 'screen-saver');
          }
        }
        savePrefs();
      },
    },
    {
      label: '🔄 复位到右下角',
      click: () => {
        const wa = screen.getPrimaryDisplay().workArea;
        inst.vx = 0;
        inst.vy = 0;
        inst.resting = false;
        inst.x = wa.x + wa.width - inst.w - 28;
        inst.y = wa.y + wa.height - inst.h - 18;
        inst.win.setBounds(
          { x: Math.round(inst.x), y: Math.round(inst.y), width: inst.w, height: inst.h },
          false
        );
        savePrefs();
      },
    },
    { type: 'separator' },
    {
      label: '退出全部桌宠',
      click: () => {
        savePrefs();
        app.quit();
      },
    },
  ]);
}

// ============================================================================
// IPC Handlers
// ============================================================================
ipcMain.on('set-ignore-mouse', (evt, ignore) => {
  const inst = findInstanceByWebContents(evt.sender);
  if (!inst || inst.isDragging) return;
  inst.win.setIgnoreMouseEvents(ignore, { forward: true });
});

ipcMain.on('drag-start', (evt) => {
  const inst = findInstanceByWebContents(evt.sender);
  if (!inst) return;
  inst.isDragging = true;
  inst.vx = 0;
  inst.vy = 0;
  inst.resting = false;
  inst.floatBaseY = null;
  const cursor = screen.getCursorScreenPoint();
  const [wx, wy] = inst.win.getPosition();
  inst.x = wx;
  inst.y = wy;
  inst.dragState = {
    dx: cursor.x - wx,
    dy: cursor.y - wy,
    lastX: wx,
    lastY: wy,
    samples: [{ x: cursor.x, y: cursor.y, t: Date.now() }],
  };
});

ipcMain.on('drag-move', (evt) => {
  const inst = findInstanceByWebContents(evt.sender);
  if (!inst || !inst.dragState) return;
  const cursor = screen.getCursorScreenPoint();
  const now = Date.now();
  inst.dragState.samples.push({ x: cursor.x, y: cursor.y, t: now });
  if (inst.dragState.samples.length > 6) inst.dragState.samples.shift();

  const nx = Math.round(cursor.x - inst.dragState.dx);
  const ny = Math.round(cursor.y - inst.dragState.dy);
  if (nx === inst.dragState.lastX && ny === inst.dragState.lastY) return;

  const stepDist = Math.hypot(nx - inst.dragState.lastX, ny - inst.dragState.lastY);
  inst.dragState.lastX = nx;
  inst.dragState.lastY = ny;
  inst.x = nx;
  inst.y = ny;

  inst.win.setBounds({ x: nx, y: ny, width: inst.w, height: inst.h }, false);

  if (inst.vacuumLocked && stepDist > 16) {
    sendEvent(inst, 'shake-impulse', { strength: Math.min(1.8, stepDist / 28) });
  }
});

ipcMain.on('drag-end', (evt) => {
  const inst = findInstanceByWebContents(evt.sender);
  if (!inst) return;
  const st = inst.dragState;
  inst.dragState = null;
  inst.isDragging = false;
  if (!st) return;

  const [wx, wy] = inst.win.getPosition();
  inst.x = wx;
  inst.y = wy;
  inst.win.setBounds({ x: wx, y: wy, width: inst.w, height: inst.h }, false);

  // Immediately check if dropped right on top of another stool!
  if (trySnapOnOthers(inst)) return;

  // Release velocity
  const now = Date.now();
  const recent = st.samples.filter((s) => now - s.t < 90);
  if (recent.length >= 2) {
    const first = recent[0];
    const last = recent[recent.length - 1];
    const dt = Math.max(12, last.t - first.t);
    const vx = ((last.x - first.x) / dt) * 16;
    const vy = ((last.y - first.y) / dt) * 16;
    const speed = Math.hypot(vx, vy);
    if (speed > 6.0) {
      const cap = 34;
      const scale = speed > cap ? cap / speed : 1;
      inst.vx = vx * scale;
      inst.vy = vy * scale;
    }
  }
  savePrefs();
});

ipcMain.on('update-rot', (evt, rot) => {
  const inst = findInstanceByWebContents(evt.sender);
  if (!inst || !rot) return;
  inst.rot = {
    x: Number(rot.x) || 0,
    y: Number(rot.y) || 0,
    z: Number(rot.z) || 0,
  };
  savePrefs();
});

ipcMain.on('vacuum-popped', (evt) => {
  const inst = findInstanceByWebContents(evt.sender);
  if (!inst) return;
  splitTopStoolOut(inst, true);
});

ipcMain.on('show-context-menu', (evt) => {
  const inst = findInstanceByWebContents(evt.sender);
  if (!inst) return;
  buildContextMenu(inst).popup({ window: inst.win });
});

// ============================================================================
// Antigravity Status File Watcher & App Boot
// ============================================================================
function readAgyState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      if (parsed && typeof parsed.state === 'string') {
        agyState = parsed;
      }
    }
  } catch (_) {}
  broadcastAll();
}

app.whenReady().then(() => {
  if (Array.isArray(prefs.savedInstances) && prefs.savedInstances.length > 0) {
    for (const s of prefs.savedInstances) {
      createInstance(s);
    }
  } else {
    createInstance({ model: 'tall', skin: 'rainbow' });
  }

  try {
    if (!fs.existsSync(STATE_FILE)) {
      fs.writeFileSync(STATE_FILE, JSON.stringify({ state: 'idle', ts: Date.now() }), 'utf8');
    }
    fs.watch(DATA_DIR, (_evtType, filename) => {
      if (filename === 'state.json') readAgyState();
    });
  } catch (_) {}

  setInterval(readAgyState, 1000);
  setInterval(stepPhysics, 16);
});

app.on('window-all-closed', () => {
  app.quit();
});
