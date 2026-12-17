
require('dotenv').config();

const express = require('express');
const path = require('path');
const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const OFFLINE_MS = 15000;

const S = {
  last: null,
  lastSeen: 0,
  online: false,
  readings: [],
  history: [],
  cmd: null,
  seen: new Set(),
  prevStatus: null,
  prevAtap: null
};

// ==========================================
// TELEGRAM NOTIFICATION
// ==========================================

async function telegram(pesan) {
  const t = process.env.TELEGRAM_TOKEN;
  const c = process.env.TELEGRAM_CHAT_ID;

  if (!t || !c) {
    console.log('Telegram belum dikonfigurasi.');
    return { ok: false, error: 'Token atau Chat ID belum diisi' };
  }

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${t}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: c,
          text: pesan
        })
      }
    );

    const result = await response.json();

    if (!response.ok || !result.ok) {
      console.log('Telegram gagal:', result.description);
      return {
        ok: false,
        error: result.description || 'Pengiriman gagal'
      };
    }

    console.log('Telegram berhasil dikirim.');
    return { ok: true };

  } catch (e) {
    console.log('Telegram gagal terkirim:', e.message);
    return { ok: false, error: 'Gagal menghubungi Telegram' };
  }
}

// Endpoint pengujian Telegram
app.post('/api/test-telegram', async (req, res) => {
  const hasil = await telegram(
    '🌧️ RainGuard\n\nNotifikasi Telegram berhasil terhubung!\nSistem siap memantau kondisi jemuran.'
  );

  if (!hasil.ok) {
    return res.status(502).json(hasil);
  }

  res.json({
    ok: true,
    message: 'Pesan Telegram berhasil dikirim'
  });
});

// ==========================================
// ACTIVITY LOG
// ==========================================

function log(text, tone, kirimTelegram) {
  S.history.unshift({
    t: new Date().toISOString(),
    text,
    tone
  });

  S.history.length = Math.min(S.history.length, 50);

  console.log(new Date().toLocaleTimeString(), text);

  if (kirimTelegram) {
    telegram('🌧️ RainGuard: ' + text);
  }
}

// ==========================================
// RAIN DETECTION
// ==========================================

function deteksi(b) {
  if (b.info) log(b.info, 'amber');

  if (!S.online) {
    S.online = true;
    log('ESP32 terhubung ke server', 'green');
  }

  const p = S.prevStatus;

  if (
    b.status === 'peringatan' &&
    p !== 'peringatan' &&
    p !== 'hujan'
  ) {
    log(
      'Tetesan air pertama terdeteksi, notifikasi peringatan dikirim',
      'amber',
      true
    );
  }

  if (b.status === 'hujan' && p !== 'hujan') {
    log(
      'Ambang T2 tercapai, sistem mengaktifkan penutupan otomatis',
      'red',
      true
    );
  }

  if (b.status === 'normal' && p && p !== 'normal') {
    log('Sensor kembali mendeteksi kondisi kering', 'green');
  }

  if (
    S.prevAtap &&
    b.atap !== S.prevAtap &&
    (b.atap === 'tertutup' || b.atap === 'terbuka')
  ) {
    log('Atap ' + b.atap, 'blue');
  }

  S.prevStatus = b.status;
  S.prevAtap = b.atap;
}

// ==========================================
// ESP32 SENDS SENSOR DATA
// ==========================================

app.post('/api/data', (req, res) => {
  const b = req.body || {};

  if (!b.message_id || typeof b.nilai !== 'number') {
    return res.status(400).json({
      error: 'format data salah'
    });
  }

  if (S.seen.has(b.message_id)) {
    return res.json({ ok: true, duplikat: true });
  }

  S.seen.add(b.message_id);

  if (S.seen.size > 2000) {
    S.seen.delete(S.seen.values().next().value);
  }

  b.diterima = new Date().toISOString();

  if (!b.timestamp) {
    b.timestamp = b.diterima;
  }

  if (b.valid === false) {
    return res.json({ ok: true, diabaikan: true });
  }

  if (S.last && b.timestamp < S.last.timestamp) {
    return res.json({ ok: true, terlambat: true });
  }

  S.last = b;
  S.lastSeen = Date.now();

  S.readings.push({
    t: b.timestamp,
    nilai: b.nilai
  });

  if (S.readings.length > 60) {
    S.readings.shift();
  }

  deteksi(b);

  res.json({ ok: true });
});

// ==========================================
// DASHBOARD STATE
// ==========================================

app.get('/api/state', (req, res) => {
  res.json({
    online: S.online,
    last: S.last,
    lastSeen: S.lastSeen,
    readings: S.readings,
    history: S.history.slice(0, 8),
    pending: S.cmd,
    server: Date.now()
  });
});

// ==========================================
// MANUAL ROOF CONTROL
// ==========================================

app.post('/api/command', (req, res) => {
  const c = req.body && req.body.command;

  if (!['open', 'close'].includes(c)) {
    return res.status(400).json({
      error: 'perintah tidak dikenal'
    });
  }

  if (!S.online) {
    return res.status(409).json({
      error: 'ESP32 sedang offline, perintah tidak dikirim'
    });
  }

  S.cmd = c;

  log(
    c === 'close'
      ? 'Pengguna menutup atap secara manual'
      : 'Pengguna membuka atap secara manual',
    'blue'
  );

  res.json({ ok: true });
});

// ==========================================
// ESP32 COMMAND POLLING
// ==========================================

app.get('/api/command', (req, res) => {
  const c = S.cmd;
  S.cmd = null;

  res.json({ command: c });
});

// ==========================================
// DEVICE OFFLINE CHECK
// ==========================================

setInterval(() => {
  if (S.online && Date.now() - S.lastSeen > OFFLINE_MS) {
    S.online = false;

    log(
      'Koneksi ESP32 terputus (tidak ada data lebih dari 15 detik)',
      'grey'
    );
  }
}, 5000);

// ==========================================
// START SERVER
// ==========================================

const PORT = process.env.PORT || 3000;

app.listen(PORT, '0.0.0.0', () => {
  console.log(
    'RainGuard jalan di http://localhost:' + PORT
  );
});
