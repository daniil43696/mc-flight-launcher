const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const { Client, Auth } = require('minecraft-launcher-core');
const AdmZip = require('adm-zip');

let win;

const SETTINGS_FILE = () => path.join(app.getPath('userData'), 'settings.json');
const GAME_DIR = () => path.join(app.getPath('userData'), 'minecraft');
const SKIN_FILE = () => path.join(app.getPath('userData'), 'current_skin.png');

const defaults = {
  nickname: 'Player',
  version: '1.21.11',
  ramMax: 4096,
  ramMin: 2048,
  fpsLimit: 120,
  unlimitedFps: false,
  width: 1280,
  height: 720,
  fullscreen: false,
  javaPath: '',
  loginMode: 'offline',
  accent: '#7c4dff',
  theme: 'midnight',
  servers: [],
  useFabric: false,
  skinApplied: false
};

function loadSettings() {
  try {
    return Object.assign({}, defaults, JSON.parse(fs.readFileSync(SETTINGS_FILE(), 'utf-8')));
  } catch (e) {
    return Object.assign({}, defaults);
  }
}

function saveSettings(s) {
  fs.mkdirSync(path.dirname(SETTINGS_FILE()), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE(), JSON.stringify(s, null, 2));
}

function send(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

function log(msg) { send('log', String(msg)); }

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'MC-Flight-Launcher/9.0' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return fetchJson(new URL(res.headers.location, url).href).then(resolve, reject);
      }
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode + ' ' + url));
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

function download(url, dest, onProgress) {
  return new Promise((resolve, reject) => {
    const get = u => {
      https.get(u, { headers: { 'User-Agent': 'MC-Flight-Launcher/9.0' } }, res => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return get(new URL(res.headers.location, u).href);
        }
        if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode + ' ' + u)); }
        const total = parseInt(res.headers['content-length']) || 0;
        let cur = 0;
        const ws = fs.createWriteStream(dest);
        res.on('data', c => { cur += c.length; if (onProgress && total) onProgress(cur, total); });
        res.pipe(ws);
        ws.on('finish', () => ws.close(resolve));
        ws.on('error', reject);
      }).on('error', reject);
    };
    get(url);
  });
}

function buildSkinPack(skinFile) {
  const rps = path.join(GAME_DIR(), 'resourcepacks');
  fs.mkdirSync(rps, { recursive: true });
  const zip = new AdmZip();
  const meta = { pack: { pack_format: 34, supported_formats: [1, 999], description: 'MC Flight Skin' } };
  zip.addFile('pack.mcmeta', Buffer.from(JSON.stringify(meta, null, 2)));
  zip.addLocalFile(skinFile, 'assets/minecraft/textures/entity/', 'steve.png');
  zip.writeZip(path.join(rps, 'mcflight_skin.zip'));
}

function patchOptions(s) {
  const dir = GAME_DIR();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'options.txt');
  let lines = [];
  try {
    if (fs.existsSync(file)) lines = fs.readFileSync(file, 'utf-8').split(/\r?\n/).filter(Boolean);
  } catch (e) {}
  const set = (k, v) => {
    const i = lines.findIndex(l => l.trim().startsWith(k + ':'));
    if (i >= 0) lines[i] = k + ':' + v;
    else lines.push(k + ':' + v);
  };
  set('maxFps', s.unlimitedFps ? 260 : Math.max(10, Math.min(259, s.fpsLimit)));
  set('fullscreen', s.fullscreen);
  if (s.skinApplied && fs.existsSync(SKIN_FILE())) {
    try {
      buildSkinPack(SKIN_FILE());
      set('resourcePacks', '["vanilla","file/mcflight_skin.zip"]');
      log('Скин применён через ресурс-пак');
    } catch (e) { log('Не удалось собрать ресурс-пак скина: ' + e.message); }
  }
  try { fs.writeFileSync(file, lines.join('\n')); } catch (e) {}
}

function findFabricVersion(mcVersion) {
  const vdir = path.join(GAME_DIR(), 'versions');
  try {
    const ids = fs.readdirSync(vdir)
      .filter(d => d.startsWith('fabric-loader-') && d.endsWith('-' + mcVersion))
      .filter(d => fs.existsSync(path.join(vdir, d, d + '.json')));
    if (!ids.length) return null;
    return ids[ids.length - 1];
  } catch (e) { return null; }
}

async function installFabric(mcVersion) {
  log('Получаем данные Fabric для ' + mcVersion + '…');
  const meta = await fetchJson('https://meta.fabricmc.net/v2/versions/loader/' + mcVersion);
  if (!Array.isArray(meta) || !meta.length) throw new Error('Fabric не поддерживает версию ' + mcVersion);
  const lv = meta[0].loader.version;
  const profile = await fetchJson('https://meta.fabricmc.net/v2/versions/loader/' + mcVersion + '/' + lv + '/profile/json');
  const id = profile.id;
  const dir = path.join(GAME_DIR(), 'versions', id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify(profile, null, 2));
  return id;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 740,
    minWidth: 940,
    minHeight: 620,
    frame: false,
    backgroundColor: '#0d0f16',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());

ipcMain.on('window-control', (e, action) => {
  if (!win) return;
  if (action === 'minimize') win.minimize();
  else if (action === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize();
  else if (action === 'close') win.close();
});

ipcMain.handle('get-settings', () => loadSettings());

ipcMain.handle('save-settings', (e, s) => {
  const merged = Object.assign({}, defaults, loadSettings(), s || {});
  saveSettings(merged);
  return merged;
});

ipcMain.handle('get-versions', async () => {
  const data = await fetchJson('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json');
  return data.versions.filter(v => v.type === 'release').slice(0, 60).map(v => v.id);
});

// ---------- Fabric ----------
ipcMain.handle('install-fabric', async (e, version) => {
  try {
    const id = await installFabric(version);
    const s = loadSettings();
    s.useFabric = true;
    s.fabricVersion = id;
    saveSettings(s);
    log('Fabric установлен: ' + id);
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

// ---------- Моды ----------
ipcMain.handle('install-mod', async (e, payload) => {
  try {
    const dir = path.join(GAME_DIR(), 'mods');
    fs.mkdirSync(dir, { recursive: true });
    const name = (payload.name || 'mod.jar').replace(/[\\/:*?"<>|]/g, '_');
    const dest = path.join(dir, name);
    if (fs.existsSync(dest)) {
      log('Мод уже установлен: ' + name);
      return { ok: true, exists: true };
    }
    log('Скачиваем мод: ' + name);
    await download(payload.url, dest, (cur, total) => {
      if (total) send('progress', { task: cur, total, name: 'Мод: ' + name });
    });
    log('Мод установлен: ' + name);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

ipcMain.handle('installed-mods', () => {
  try {
    return fs.readdirSync(path.join(GAME_DIR(), 'mods')).filter(f => f.endsWith('.jar'));
  } catch (e) { return []; }
});

// ---------- Скины ----------
ipcMain.handle('apply-skin', async (e, opt) => {
  try {
    let src = null;
    if (opt.type === 'catalog') {
      src = path.join(__dirname, 'renderer', 'skins', opt.file);
      if (!fs.existsSync(src)) throw new Error('Скин не найден');
    } else if (opt.type === 'nick') {
      const nick = String(opt.nick || '').trim();
      if (!nick) throw new Error('Введи ник игрока');
      let prof;
      try {
        prof = await fetchJson('https://api.mojang.com/users/profiles/minecraft/' + encodeURIComponent(nick));
      } catch (err) {
        throw new Error('Профиль «' + nick + '» не найден');
      }
      if (!prof || !prof.id) throw new Error('Профиль «' + nick + '» не найден');
      const uuid = String(prof.id).replace(/-/g, '');
      src = path.join(app.getPath('userData'), 'skin_tmp.png');
      log('Качаем скин игрока ' + nick + '…');
      await download('https://crafatar.com/skins/' + uuid, src);
    } else if (opt.type === 'custom') {
      const res = await dialog.showOpenDialog(win, {
        title: 'Выбери PNG-файл скина (64x64)',
        filters: [{ name: 'Скин PNG', extensions: ['png'] }],
        properties: ['openFile']
      });
      if (res.canceled || !res.filePaths.length) return { ok: false, error: '' };
      src = res.filePaths[0];
    } else if (opt.type === 'reset') {
      const s = loadSettings();
      s.skinApplied = false;
      saveSettings(s);
      log('Скин сброшен на стандартный');
      return { ok: true };
    }
    if (!src) throw new Error('Нет файла скина');
    fs.mkdirSync(path.dirname(SKIN_FILE()), { recursive: true });
    fs.copyFileSync(src, SKIN_FILE());
    const s = loadSettings();
    s.skinApplied = true;
    saveSettings(s);
    buildSkinPack(SKIN_FILE());
    log('Скин применён (заработает при запуске игры)');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
});

// ---------- Запуск ----------
let gameRunning = false;

ipcMain.handle('launch-game', async () => {
  if (gameRunning) return { ok: false, error: 'Игра уже запущена' };
  const s = loadSettings();
  let versionNumber = s.version;
  if (s.useFabric) {
    let id = findFabricVersion(s.version);
    if (!id) {
      try {
        id = await installFabric(s.version);
        const st = loadSettings();
        st.fabricVersion = id;
        saveSettings(st);
      } catch (err) {
        return { ok: false, error: 'Не удалось установить Fabric: ' + (err.message || err) };
      }
    }
    versionNumber = id;
  }
  patchOptions(s);
  log('Запуск Minecraft ' + versionNumber + ' ( ник: ' + s.nickname + ', RAM: ' + (s.ramMax / 1024) + ' ГБ )');
  const launcher = new Client();
  let auth;
  if (s.loginMode === 'microsoft') {
    auth = new Auth('microsoft');
  } else {
    auth = new Auth('offline', s.nickname || 'Player');
  }
  const opts = {
    authorization: auth,
    root: GAME_DIR(),
    version: { number: versionNumber, type: 'release' },
    memory: { max: s.ramMax, min: Math.min(s.ramMin, s.ramMax) },
    window: { width: s.width, height: s.height, fullscreen: s.fullscreen }
  };
  if (s.javaPath) opts.javaPath = s.javaPath;
  gameRunning = true;
  launcher.launch(opts).catch(err => { gameRunning = false; log('ОШИБКА ЗАПУСКА: ' + err); });
  launcher.on('debug', d => log(d));
  launcher.on('data', d => log(d));
  launcher.on('progress', p => send('progress', { task: p.task, total: p.total }));
  launcher.on('download-status', d => send('progress', { name: d.name, current: d.current, total: d.total }));
  launcher.on('close', code => {
    gameRunning = false;
    log('Игра закрыта (код ' + code + ')');
    send('game-closed', code);
  });
  return { ok: true };
});
