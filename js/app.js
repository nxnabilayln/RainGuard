const $ = id => document.getElementById(id);

const LV = {
  normal: { adc: 4020, label: 'Normal', cls: 'green', wx: 'sunny' },
  t1: { adc: 3310, label: 'Peringatan', cls: 'amber', wx: 'drizzle' },
  t2: { adc: 2480, label: 'Basah', cls: 'red', wx: 'rain' }
};

let sensor = 'normal';
let online = true;
let roofClosed = false;
let autoMode = true;
let demoOk = true;
let cTimer;
let hist = [{ text: 'Sistem RainGuard siap digunakan', meta: 'Hari ini · Mode simulasi', type: 'blue' }];
let readings = [4020, 4015, 4022, 4018, 4020, 4016, 4021, 4019, 4020, 4018];

const wet = adc => Math.max(0, Math.min(100, Math.round((4095 - adc) / (4095 - 2000) * 100)));

function showPage(name, button) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  $('page-' + name).classList.add('active');
  document.querySelectorAll('nav button').forEach(b => b.classList.remove('active'));
  (button || document.querySelector(`nav [data-page="${name}"]`)).classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

function addHistory(text, type = 'blue') {
  const t = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':');
  hist.unshift({ text, meta: t + ' · WIB', type });
  hist.length = Math.min(hist.length, 30);
  render();
}

function setWeather(k) {
  $('roofScene').classList.toggle('rainy', k !== 'sunny');
  $('weatherIcon').textContent = { sunny: '☀️', drizzle: '🌦️', rain: '🌧️' }[k];
  $('weatherCaption').textContent = { sunny: 'Cerah', drizzle: 'Gerimis · T1', rain: 'Hujan · T2' }[k];
}

function render() {
  const s = LV[sensor];
  const w = wet(s.adc);
  const st = roofClosed ? 'Tertutup' : 'Terbuka';

  $('sensorStateTag').textContent = s.label;
  $('sensorStateTag').className = 'tag ' + s.cls;
  $('dashSensor').textContent = s.label;
  $('dashValue').textContent = 'ADC ' + s.adc;
  $('sensorValue').textContent = s.adc;
  $('wetness').textContent = w + '%';
  $('wetProgress').style.width = w + '%';

  setWeather(s.wx);
  gauge(w);

  $('roofVisual').classList.toggle('closed', roofClosed);
  $('roofVisual').classList.toggle('open', !roofClosed);
  $('roofTag').textContent = st;
  $('roofTag').className = 'tag ' + (roofClosed ? '' : 'green');
  $('roofPosition').textContent = roofClosed ? 'Memanjang ke depan' : 'Terlipat ke belakang';
  $('dashRoof').textContent = st;
  $('heroStatus').textContent = 'Atap ' + st.toLowerCase();
  $('heroDesc').textContent = roofClosed
    ? 'Atap sedang melindungi jemuran.'
    : sensor === 't1'
      ? 'Tetesan awal terdeteksi. Periksa jemuran atau tutup atap.'
      : 'Kondisi sensor normal. Jemuran aman dari hujan yang terdeteksi.';

  [['openRoofBtn', !roofClosed], ['closeRoofBtn', roofClosed]].forEach(([id, on]) => {
    const b = $(id);
    b.classList.toggle('selected', on);
    b.classList.toggle('secondary', !on);
    b.setAttribute('aria-pressed', String(on));
  });

  $('connectionBadge').textContent = online ? '● Mode simulasi' : '● Offline';
  $('connectionBadge').className = 'online' + (online ? '' : ' off');
  $('dashConnection').textContent = online ? 'Terhubung' : 'Terputus';
  $('dashConnSub').textContent = online ? 'ESP32 · Wi-Fi' : 'ESP32 tetap aktif lokal';
  $('offlineNote').hidden = online;

  const A = !online
    ? ['Offline', 'amber', 'Internet terputus', 'Pemantauan jarak jauh tidak tersedia. ESP32 tetap bekerja lokal.']
    : sensor === 't1'
      ? ['Perlu perhatian', 'amber', 'Hujan terdeteksi', 'Tetesan awal terdeteksi. Periksa jemuran atau tutup atap.']
      : sensor === 't2'
        ? ['Otomatis aktif', 'red', 'Perlindungan otomatis aktif', 'Ambang T2 tercapai dan atap ditutup otomatis.']
        : ['Aman', 'green', 'Tidak ada peringatan aktif', 'Semua kondisi RainGuard dalam keadaan normal.'];

  const n = A[1] === 'green' ? 0 : 1;
  $('dashAlerts').textContent = n;
  $('alertShortcutCount').textContent = n;
  $('alertShortcutCount').style.color = 'var(--' + A[1] + ')';
  $('alertShortcutTag').textContent = A[0];
  $('alertShortcutTag').className = 'tag ' + A[1];
  $('alertShortcutTitle').textContent = A[2];
  $('alertShortcutDesc').textContent = A[3];

  const html = hist.length
    ? hist.map(x => {
        const cls = x.type === 'red' ? 'red' : x.type === 'amber' ? 'amber' : '';
        return `<div class="listitem"><span class="bullet ${cls}"></span><div><strong>${x.text}</strong><small>${x.meta}</small></div></div>`;
      }).join('')
    : '<p class="sub">Belum ada aktivitas.</p>';

  $('history').innerHTML = html;
  $('dashActivity').innerHTML = html.split('</div></div>').slice(0, 4).join('</div></div>') + (hist.length ? '</div></div>' : '');

  const pts = readings.map((a, i) => (i * 320 / (readings.length - 1)).toFixed(0) + ',' + (115 - wet(a) * 1.05).toFixed(0)).join(' ');
  $('chartLine').setAttribute('points', pts);
}

function notifyUser(k) {
  if (!online) {
    toast('Notifikasi tidak terkirim: internet terputus.');
    return;
  }
  const t2 = k === 't2';
  const title = t2 ? 'Perlindungan otomatis diaktifkan!' : 'Hujan terdeteksi!';
  const desc = t2
    ? 'Ambang batas hujan telah tercapai. Atap jemuran sedang ditutup secara otomatis.'
    : 'Tetesan air awal terdeteksi pada sensor hujan. Silakan periksa kondisi jemuran.';

  $('sheetTag').textContent = t2 ? 'Otomatis' : 'Peringatan';
  $('sheetTag').className = 'tag ' + (t2 ? 'red' : 'amber');
  $('sheetTitle').textContent = title;
  $('sheetDesc').textContent = desc;
  $('sheetBtns').style.display = t2 ? 'none' : 'flex';
  $('sheetOk').style.display = t2 ? 'block' : 'none';
  $('alertSheet').classList.add('show');
  (t2 ? $('sheetOk') : $('sheetBtns').firstElementChild).focus();

  if (navigator.vibrate) navigator.vibrate([250, 120, 250]);
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification('RainGuard', { body: desc });
  }
}

function sheetClose(closeRoof) {
  $('alertSheet').classList.remove('show');
  if (closeRoof) {
    roofClosed = true;
    addHistory('Pengguna menutup atap dari notifikasi');
    toast('Atap ditutup.');
  } else {
    toast('Tetap memantau sensor.');
  }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('alertSheet').classList.contains('show')) sheetClose(false);
});

function simulate(kind) {
  if (kind === 'normal') {
    sensor = 'normal';
    online = true;
    roofClosed = false;
    addHistory('Sensor kering, sistem kembali normal');
    toast('Kondisi normal.');
  } else if (kind === 't1') {
    sensor = 't1';
    addHistory('Tetesan awal terdeteksi · peringatan T1', 'amber');
    notifyUser('t1');
  } else if (kind === 't2') {
    sensor = 't2';
    roofClosed = true;
    addHistory('Ambang T2 tercapai · penutupan otomatis' + (online ? '' : ' (lokal)'), 'red');
    notifyUser('t2');
  } else {
    online = false;
    addHistory('Internet terputus · ESP32 tetap berjalan lokal', 'amber');
    toast('Internet terputus: monitoring jarak jauh dan notifikasi tidak tersedia.');
  }
  readings.push(LV[sensor].adc);
  readings.shift();
  render();
}

function controlRoof(cmd) {
  if (!online) { toast('Internet terputus: kontrol jarak jauh tidak tersedia.'); return; }
  if (autoMode) { toast('Matikan mode otomatis untuk mencoba kontrol manual.'); return; }
  roofClosed = cmd === 'CLOSE';
  addHistory(roofClosed ? 'Perintah manual: atap ditutup' : 'Perintah manual: atap dibuka');
  toast('Simulasi perintah ' + (roofClosed ? 'tutup' : 'buka') + ' atap.');
}

const toggle = $('autoToggle');
function flipMode() {
  autoMode = !autoMode;
  toggle.classList.toggle('on', autoMode);
  toggle.setAttribute('aria-checked', String(autoMode));
  $('modeLabel').textContent = autoMode ? 'Otomatis' : 'Manual';
  $('dashMode').textContent = 'Mode ' + (autoMode ? 'otomatis' : 'manual');
  toast('Mode ' + (autoMode ? 'otomatis' : 'manual') + ' aktif.');
}
toggle.addEventListener('click', flipMode);
toggle.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    flipMode();
  }
});

function clearHistory() {
  hist = [];
  render();
  toast('Riwayat simulasi dihapus.');
}

function renderPerm() {
  if (!('Notification' in window)) return;
  const p = Notification.permission;
  $('notifPermission').textContent = p === 'granted' ? 'Diizinkan' : p === 'denied' ? 'Ditolak' : 'Belum diizinkan';
  $('notifPermission').className = 'tag ' + (p === 'granted' ? 'green' : 'amber');
}

async function requestNotif() {
  if (!('Notification' in window)) { toast('Browser ini tidak mendukung notifikasi.'); return; }
  const p = await Notification.requestPermission();
  renderPerm();
  if (p === 'granted') {
    new Notification('RainGuard', { body: 'Izin notifikasi berhasil diaktifkan.' });
    toast('Izin notifikasi aktif.');
  } else {
    toast('Izin notifikasi belum diberikan.');
  }
}

function gauge(w) {
  const g = $('gFill');
  g.style.strokeDashoffset = 100 - w;
  g.setAttribute('stroke', sensor === 't2' ? '#ff7a82' : sensor === 't1' ? '#f5b942' : '#7cc4ff');
  $('gNum').textContent = w + '%';
}

function gtick(id, lid, p) {
  const a = Math.PI * (1 - p / 100);
  const c = Math.cos(a);
  const s = Math.sin(a);
  const l = $(id);
  const t = $(lid);
  l.setAttribute('x1', 120 + 76 * c);
  l.setAttribute('y1', 120 - 76 * s);
  l.setAttribute('x2', 120 + 104 * c);
  l.setAttribute('y2', 120 - 104 * s);
  t.setAttribute('x', 120 + 116 * c);
  t.setAttribute('y', 123 - 116 * s);
}

gtick('gT1', 'gL1', wet(3300));
gtick('gT2', 'gL2', wet(2500));

function cstep(n) {
  document.querySelectorAll('.cstep').forEach(e => e.classList.toggle('on', e.dataset.s === n));
  $('csIntro').classList.remove('search');
  $('connectBtn').disabled = false;
  $('connectTxt').textContent = 'Hubungkan perangkat';
  $('connect').classList.add('show');
  $('connect').scrollTop = 0;
}

function openConnect() { cstep('intro'); }

function setDemo(v) {
  demoOk = v;
  $('demoOk').classList.toggle('on', v);
  $('demoFail').classList.toggle('on', !v);
}

function startConnect() {
  cstep('intro');
  $('csIntro').classList.add('search');
  $('connectBtn').disabled = true;
  $('connectTxt').textContent = 'Mencari perangkat...';
  clearTimeout(cTimer);
  cTimer = setTimeout(() => {
    if (demoOk) {
      online = true;
      addHistory('Perangkat RainGuard-01 terhubung');
      cstep('ok');
    } else {
      online = false;
      addHistory('Gagal menghubungkan perangkat', 'amber');
      cstep('fail');
    }
  }, 2200);
}

function openDash() {
  $('connect').classList.remove('show');
  showPage('dashboard');
  render();
}

render();
renderPerm();
cstep('intro');
