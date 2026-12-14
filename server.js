const express = require('express');
const path = require('path');
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const OFFLINE_MS = 15000; // tidak ada data selama 15 detik = ESP32 dianggap offline
const S = { last: null, lastSeen: 0, online: false, readings: [], history: [],
            cmd: null, seen: new Set(), prevStatus: null, prevAtap: null };

async function telegram(pesan) {
  const t = process.env.TELEGRAM_TOKEN, c = process.env.TELEGRAM_CHAT_ID;
  if (!t || !c) return; // opsional: kalau tidak diisi, dilewati
  try {
    await fetch(`https://api.telegram.org/bot${t}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: c, text: pesan })
    });
  } catch (e) { console.log('Telegram gagal terkirim'); }
}

function log(text, tone, kirimTelegram) {
  S.history.unshift({ t: new Date().toISOString(), text, tone });
  S.history.length = Math.min(S.history.length, 50);
  console.log(new Date().toLocaleTimeString(), text);
  if (kirimTelegram) telegram('RainGuard: ' + text);
}

function deteksi(b) {
  if (b.info) log(b.info, 'amber');
  if (!S.online) { S.online = true; log('ESP32 terhubung ke server', 'green'); }
  const p = S.prevStatus;
  if (b.status === 'peringatan' && p !== 'peringatan' && p !== 'hujan')
    log('Tetesan air pertama terdeteksi, notifikasi peringatan dikirim', 'amber', true);
  if (b.status === 'hujan' && p !== 'hujan')
    log('Ambang T2 tercapai, sistem mengaktifkan penutupan otomatis', 'red', true);
  if (b.status === 'normal' && p && p !== 'normal')
    log('Sensor kembali mendeteksi kondisi kering', 'green');
  if (S.prevAtap && b.atap !== S.prevAtap && (b.atap === 'tertutup' || b.atap === 'terbuka'))
    log('Atap ' + b.atap, 'blue');
  S.prevStatus = b.status; S.prevAtap = b.atap;
}

// ESP32 mengirim data sensor
app.post('/api/data', (req, res) => {
  const b = req.body || {};
  if (!b.message_id || typeof b.nilai !== 'number') return res.status(400).json({ error: 'format data salah' });
  if (S.seen.has(b.message_id)) return res.json({ ok: true, duplikat: true });
  S.seen.add(b.message_id);
  if (S.seen.size > 2000) S.seen.delete(S.seen.values().next().value);
  b.diterima = new Date().toISOString();
  if (!b.timestamp) b.timestamp = b.diterima;
  if (b.valid === false) return res.json({ ok: true, diabaikan: true });
  if (S.last && b.timestamp < S.last.timestamp) return res.json({ ok: true, terlambat: true });
  S.last = b; S.lastSeen = Date.now();
  S.readings.push({ t: b.timestamp, nilai: b.nilai });
  if (S.readings.length > 60) S.readings.shift();
  deteksi(b);
  res.json({ ok: true });
});

// Dashboard membaca kondisi terkini
app.get('/api/state', (req, res) => res.json({
  online: S.online, last: S.last, lastSeen: S.lastSeen, readings: S.readings,
  history: S.history.slice(0, 8), pending: S.cmd, server: Date.now()
}));

// Dashboard mengirim perintah manual
app.post('/api/command', (req, res) => {
  const c = req.body && req.body.command;
  if (!['open', 'close'].includes(c)) return res.status(400).json({ error: 'perintah tidak dikenal' });
  if (!S.online) return res.status(409).json({ error: 'ESP32 sedang offline, perintah tidak dikirim' });
  S.cmd = c;
  log(c === 'close' ? 'Pengguna menutup atap secara manual' : 'Pengguna membuka atap secara manual', 'blue');
  res.json({ ok: true });
});

// ESP32 mengambil perintah (polling), perintah dihapus setelah diambil
app.get('/api/command', (req, res) => { const c = S.cmd; S.cmd = null; res.json({ command: c }); });

setInterval(() => {
  if (S.online && Date.now() - S.lastSeen > OFFLINE_MS) {
    S.online = false; log('Koneksi ESP32 terputus (tidak ada data lebih dari 15 detik)', 'grey');
  }
}, 5000);

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => console.log('RainGuard jalan di http://localhost:' + PORT));
