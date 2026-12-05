let settings = null;
let versions = [];

const $ = id => document.getElementById(id);

function applyTheme() {
  document.documentElement.style.setProperty('--accent', settings.accent);
  document.body.className = 'theme-' + settings.theme;
}

function updateChips() {
  $('fabricChip').style.display = settings.useFabric ? '' : 'none';
  $('skinChip').style.display = settings.skinApplied ? '' : 'none';
}

const ACCENTS = ['#7c4dff', '#4d9dff', '#4dff9e', '#ffd24d', '#ff4d6a', '#4dd2ff', '#ff8a4d'];
function renderSwatches() {
  const wrap = $('swatches');
  wrap.innerHTML = '';
  ACCENTS.forEach(c => {
    const d = document.createElement('div');
    d.className = 'swatch' + (c === settings.accent ? ' active' : '');
    d.style.background = c;
    d.onclick = () => { settings.accent = c; applyTheme(); renderSwatches(); };
    wrap.appendChild(d);
  });
}

async function loadSettings() {
  settings = await window.api.getSettings();
  applyTheme();
  $('nick').value = settings.nickname;
  $('loginMode').value = settings.loginMode;
  $('ram').value = settings.ramMax / 1024;
  $('ramLabel').textContent = (settings.ramMax / 1024) + ' ГБ';
  $('fps').value = settings.fpsLimit;
  $('fpsLabel').textContent = settings.unlimitedFps ? '∞' : settings.fpsLimit;
  $('unlimitedFps').checked = settings.unlimitedFps;
  $('width').value = settings.width;
  $('height').value = settings.height;
  $('fullscreen').checked = settings.fullscreen;
  $('javaPath').value = settings.javaPath;
  $('theme').value = settings.theme;
  $('useFabric').checked = !!settings.useFabric;
  $('userNick').textContent = settings.nickname;
  $('userMode').textContent = settings.loginMode === 'microsoft' ? 'Microsoft' : 'оффлайн';
  $('avatar').textContent = (settings.nickname || 'P')[0].toUpperCase();
  renderSwatches();
  renderServers();
  renderSkins();
  updateChips();
  loadInstalledMods();
}

async function loadVersions() {
  const sel = $('version');
  sel.innerHTML = '<option>Загрузка…</option>';
  try {
    versions = await window.api.getVersions();
    sel.innerHTML = '';
    versions.forEach(v => {
      const o = document.createElement('option');
      o.textContent = v;
      if (v === settings.version) o.selected = true;
      sel.appendChild(o);
    });
  } catch (e) {
    sel.innerHTML = '<option>' + settings.version + '</option>';
  }
}

async function collectAndSave() {
  const next = Object.assign({}, settings, {
    nickname: $('nick').value.trim() || 'Player',
    loginMode: $('loginMode').value,
    ramMax: parseInt($('ram').value) * 1024,
    ramMin: Math.min(2048, parseInt($('ram').value) * 1024),
    fpsLimit: parseInt($('fps').value),
    unlimitedFps: $('unlimitedFps').checked,
    width: parseInt($('width').value) || 1280,
    height: parseInt($('height').value) || 720,
    fullscreen: $('fullscreen').checked,
    javaPath: $('javaPath').value.trim(),
    theme: $('theme').value,
    version: $('version').value,
    useFabric: $('useFabric').checked
  });
  settings = await window.api.saveSettings(next);
  applyTheme();
  updateChips();
  $('userNick').textContent = settings.nickname;
  $('userMode').textContent = settings.loginMode === 'microsoft' ? 'Microsoft' : 'оффлайн';
  $('avatar').textContent = (settings.nickname || 'P')[0].toUpperCase();
  const hint = $('savedHint');
  hint.textContent = 'Сохранено ✓';
  setTimeout(() => hint.textContent = '', 2000);
}

async function play() {
  await collectAndSave();
  const btn = $('playBtn');
  btn.disabled = true;
  btn.textContent = '⏳ ЗАПУСК…';
  $('progressWrap').style.display = 'block';
  $('progressText').textContent = 'Готовим файлы игры…';
  const res = await window.api.launch();
  if (!res.ok) {
    btn.disabled = false;
    btn.innerHTML = '▶ &nbsp;ИГРАТЬ';
    $('progressText').textContent = res.error;
  }
}

let lastTotal = 0;
window.api.onProgress(p => {
  if (p.total) {
    const pct = Math.round((p.task / p.total) * 100);
    if (pct >= lastTotal) {
      lastTotal = pct;
      $('progressBar').style.width = Math.min(100, pct) + '%';
      $('progressText').textContent = (p.name ? p.name + ' — ' : '') + 'Загрузка… ' + Math.min(100, pct) + '%';
    }
  }
});
window.api.onGameClosed(() => {
  lastTotal = 0;
  $('playBtn').disabled = false;
  $('playBtn').innerHTML = '▶ &nbsp;ИГРАТЬ';
  $('progressText').textContent = 'Игра закрыта';
});

window.api.onLog(msg => {
  const c = $('console');
  c.textContent += msg + '\n';
  if (c.textContent.length > 200000) c.textContent = c.textContent.slice(-100000);
  c.scrollTop = c.scrollHeight;
});

// ---------- Серверы ----------
function renderServers() {
  const list = $('srvList');
  list.innerHTML = '';
  (settings.servers || []).forEach((s, i) => {
    const item = document.createElement('div');
    item.className = 'srv-item';
    item.innerHTML = '<div><b>' + s.name + '</b><span class="addr">' + s.addr + '</span></div>';
    const actions = document.createElement('div');
    actions.className = 'actions';
    const copy = document.createElement('button');
    copy.className = 'btn small';
    copy.textContent = 'Копировать IP';
    copy.onclick = () => navigator.clipboard.writeText(s.addr);
    const del = document.createElement('button');
    del.className = 'btn small danger';
    del.textContent = '✕';
    del.onclick = async () => {
      settings.servers.splice(i, 1);
      settings = await window.api.saveSettings({ servers: settings.servers });
      renderServers();
    };
    actions.appendChild(copy); actions.appendChild(del);
    item.appendChild(actions);
    list.appendChild(item);
  });
}

$('srvAdd').onclick = async () => {
  const name = $('srvName').value.trim();
  const addr = $('srvAddr').value.trim();
  if (!addr) return;
  const servers = (settings.servers || []).concat([{ name: name || addr, addr }]);
  settings = await window.api.saveSettings({ servers });
  $('srvName').value = ''; $('srvAddr').value = '';
  renderServers();
};

// ---------- Моды ----------
function fmtDownloads(n) {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
  return String(n);
}

async function loadMods(query) {
  const grid = $('modsGrid');
  grid.innerHTML = '<div class="loading">Загрузка каталога…</div>';
  try {
    const facets = encodeURIComponent('[["categories:fabric"]]');
    const q = query ? '&query=' + encodeURIComponent(query) : '';
    const res = await fetch('https://api.modrinth.com/v2/search?limit=36&index=downloads' + q + '&facets=' + facets);
    const data = await res.json();
    grid.innerHTML = '';
    if (!data.hits || !data.hits.length) {
      grid.innerHTML = '<div class="loading">Ничего не найдено.</div>';
      return;
    }
    data.hits.forEach(m => {
      const card = document.createElement('div');
      card.className = 'mod-card';
      const icon = m.icon_url
        ? '<img src="' + m.icon_url + '" loading="lazy">'
        : '<div class="mod-ph">🧩</div>';
      card.innerHTML = icon +
        '<div class="mod-info"><b>' + m.title + '</b>' +
        '<span>' + (m.description || '') + '</span>' +
        '<small>' + fmtDownloads(m.downloads) + ' скачиваний</small></div>';
      const btn = document.createElement('button');
      btn.className = 'btn small accent';
      btn.textContent = 'Установить';
      btn.onclick = () => installMod(m, btn);
      card.appendChild(btn);
      grid.appendChild(card);
    });
  } catch (e) {
    grid.innerHTML = '<div class="loading">Не удалось загрузить каталог. Проверь интернет.</div>';
  }
}

async function installMod(m, btn) {
  btn.disabled = true;
  btn.textContent = 'Скачиваем…';
  try {
    const gv = encodeURIComponent(JSON.stringify([settings.version]));
    const ld = encodeURIComponent(JSON.stringify(['fabric']));
    const r = await fetch('https://api.modrinth.com/v2/project/' + m.project_id + '/version?game_versions=' + gv + '&loaders=' + ld);
    const vs = await r.json();
    if (!vs.length) {
      btn.textContent = 'Нет для ' + settings.version;
      setTimeout(() => { btn.textContent = 'Установить'; btn.disabled = false; }, 2500);
      return;
    }
    const f = vs[0].files.find(x => x.primary) || vs[0].files[0];
    const res = await window.api.installMod({ url: f.url, name: f.filename });
    if (res.ok) {
      btn.textContent = 'Установлено ✓';
      loadInstalledMods();
    } else {
      btn.textContent = 'Ошибка';
    }
  } catch (e) {
    btn.textContent = 'Ошибка';
  }
  setTimeout(() => { btn.textContent = 'Установить'; btn.disabled = false; }, 2500);
}

async function loadInstalledMods() {
  try {
    const mods = await window.api.installedMods();
    const el = $('installedCount');
    if (el) el.textContent = mods.length ? 'Установлено модов: ' + mods.length : '';
  } catch (e) {}
}

$('btnSearchMods').onclick = () => loadMods($('modSearch').value.trim());
$('modSearch').addEventListener('keydown', e => { if (e.key === 'Enter') loadMods($('modSearch').value.trim()); });
$('btnRefreshMods').onclick = () => loadMods($('modSearch').value.trim());

$('btnFabric').onclick = async () => {
  const b = $('btnFabric');
  b.disabled = true;
  b.textContent = 'Устанавливаем…';
  const res = await window.api.installFabric(settings.version);
  if (res.ok) {
    settings.useFabric = true;
    $('useFabric').checked = true;
    await collectAndSave();
    b.textContent = 'Fabric установлен ✓';
    updateChips();
  } else {
    b.textContent = 'Ошибка: ' + (res.error || 'неизвестно');
  }
  setTimeout(() => { b.disabled = false; b.textContent = 'Установить Fabric'; }, 3000);
};

$('btnFabricApi').onclick = async () => {
  const b = $('btnFabricApi');
  b.disabled = true;
  b.textContent = 'Скачиваем…';
  try {
    const gv = encodeURIComponent(JSON.stringify([settings.version]));
    const ld = encodeURIComponent(JSON.stringify(['fabric']));
    const r = await fetch('https://api.modrinth.com/v2/project/fabric-api/version?game_versions=' + gv + '&loaders=' + ld);
    const vs = await r.json();
    if (!vs.length) { b.textContent = 'Нет версии'; return; }
    const f = vs[0].files.find(x => x.primary) || vs[0].files[0];
    const res = await window.api.installMod({ url: f.url, name: f.filename });
    b.textContent = res.ok ? 'Fabric API установлен ✓' : 'Ошибка';
  } catch (e) { b.textContent = 'Ошибка'; }
  setTimeout(() => { b.disabled = false; b.textContent = 'Поставить Fabric API'; }, 3000);
};

// ---------- Скины ----------
const SKINS = [
  { file: 'suit_black.png',    name: 'Костюм и галстук', cat: 'Мужские' },
  { file: 'hoodie_blue.png',   name: 'Синее худи',       cat: 'Мужские' },
  { file: 'sport_blue.png',    name: 'Спортивка',        cat: 'Мужские' },
  { file: 'casual_green.png',  name: 'Кэжуал',           cat: 'Мужские' },
  { file: 'suit_grey.png',     name: 'Серый костюм',     cat: 'Мужские' },
  { file: 'pirate.png',        name: 'Пират',            cat: 'Мужские' },
  { file: 'dress_pink.png',    name: 'Розовое платье',   cat: 'Женские' },
  { file: 'dress_lavender.png',name: 'Лаванда',          cat: 'Женские' },
  { file: 'girl_blond.png',    name: 'Блондинка',        cat: 'Женские' },
  { file: 'girl_red.png',      name: 'Рыжая бестия',     cat: 'Женские' },
  { file: 'witch.png',         name: 'Ведьмочка',        cat: 'Женские' },
  { file: 'pastel.png',        name: 'Пастель',          cat: 'Женские' },
  { file: 'rainbow.png',       name: 'Радуга',           cat: 'Прикольные' },
  { file: 'ninja.png',         name: 'Ниндзя',           cat: 'Прикольные' },
  { file: 'astronaut.png',     name: 'Космонавт',        cat: 'Прикольные' },
  { file: 'creeper.png',       name: 'Крипер',           cat: 'Прикольные' },
  { file: 'suit_gold.png',     name: 'Золотой костюм',   cat: 'Прикольные' },
  { file: 'gamer.png',         name: 'Геймер с наушниками', cat: 'Прикольные' }
];

function drawFace(canvas, file) {
  const img = new Image();
  img.onload = () => {
    canvas.width = 8; canvas.height = 8;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 8, 8, 8, 8, 0, 0, 8, 8);
  };
  img.src = 'skins/' + file;
}

function renderSkins() {
  const wrap = $('skinsWrap');
  wrap.innerHTML = '';
  ['Мужские', 'Женские', 'Прикольные'].forEach(cat => {
    const h = document.createElement('h3');
    h.textContent = cat;
    h.style.margin = '20px 0 12px';
    wrap.appendChild(h);
    const grid = document.createElement('div');
    grid.className = 'skin-grid';
    SKINS.filter(s => s.cat === cat).forEach(s => {
      const c = document.createElement('div');
      c.className = 'skin-card';
      const face = document.createElement('canvas');
      face.className = 'skin-face';
      drawFace(face, s.file);
      const name = document.createElement('b');
      name.textContent = s.name;
      const btn = document.createElement('button');
      btn.className = 'btn small accent';
      btn.textContent = 'Надеть';
      btn.onclick = async () => {
        const res = await window.api.applySkin({ type: 'catalog', file: s.file });
        showSkinStatus(res, 'Скин «' + s.name + '» надет ✓');
      };
      c.appendChild(face); c.appendChild(name); c.appendChild(btn);
      grid.appendChild(c);
    });
    wrap.appendChild(grid);
  });
}

function showSkinStatus(res, okMsg) {
  const el = $('skinStatus');
  el.textContent = res.ok ? okMsg : (res.error || 'Ошибка');
  el.style.color = res.ok ? '#4dff9e' : '#ff6a7a';
  if (res.ok) { settings.skinApplied = true; updateChips(); }
  setTimeout(() => { el.textContent = ''; }, 4000);
}

$('btnSkinNick').onclick = async () => {
  const nick = $('skinNick').value.trim();
  if (!nick) return;
  $('skinStatus').textContent = 'Ищем скин игрока ' + nick + '…';
  $('skinStatus').style.color = '';
  const res = await window.api.applySkin({ type: 'nick', nick });
  showSkinStatus(res, 'Скин игрока ' + nick + ' надет ✓');
};

$('btnSkinCustom').onclick = async () => {
  const res = await window.api.applySkin({ type: 'custom' });
  if (res.error) showSkinStatus(res, 'Свой скин надет ✓');
};

$('btnSkinReset').onclick = async () => {
  const res = await window.api.applySkin({ type: 'reset' });
  if (res.ok) { settings.skinApplied = false; updateChips(); }
  showSkinStatus(res, 'Скин сброшен ✓');
};

// ---------- Настройки ----------
$('ram').oninput = () => $('ramLabel').textContent = $('ram').value + ' ГБ';
$('fps').oninput = () => $('fpsLabel').textContent = $('unlimitedFps').checked ? '∞' : $('fps').value;
$('unlimitedFps').onchange = () => $('fpsLabel').textContent = $('unlimitedFps').checked ? '∞' : $('fps').value;
$('saveBtn').onclick = collectAndSave;
$('playBtn').onclick = play;
$('nick').oninput = () => $('userNick').textContent = $('nick').value.trim() || 'Player';

document.querySelectorAll('.nav-btn').forEach(b => {
  b.onclick = () => {
    document.querySelectorAll('.nav-btn').forEach(x => x.classList.remove('active'));
    document.querySelectorAll('.page').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    $('page-' + b.dataset.page).classList.add('active');
    if (b.dataset.page === 'mods' && !$('modsGrid').children.length) loadMods('');
  };
});

$('w-min').onclick = () => window.api.winCtrl('minimize');
$('w-max').onclick = () => window.api.winCtrl('maximize');
$('w-close').onclick = () => window.api.winCtrl('close');

loadSettings().then(loadVersions);
