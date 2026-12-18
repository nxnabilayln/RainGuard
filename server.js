
require('dotenv').config();

const express = require('express');
const path = require('path');
const fs = require('fs');
const webpush = require('web-push');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ==========================================
// KONFIGURASI WEB PUSH
// ==========================================

const vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
const vapidSubject = process.env.VAPID_SUBJECT;

const webPushReady = Boolean(
  vapidPublicKey && vapidPrivateKey && vapidSubject
);

if (webPushReady) {
  webpush.setVapidDetails(
    vapidSubject,
    vapidPublicKey,
    vapidPrivateKey
  );

  console.log('Web Push siap digunakan.');
} else {
  console.warn('VAPID Keys belum lengkap.');
}

// ==========================================
// DATA RAINGUARD
// ==========================================

const DEVICE_ID = 'rainguard-01';

let last = null;
let lastReceived = null;
let previousStatus = null;

let history = [];
let readings = [];

const CONFIG_FILE = path.join(__dirname, 'rainguard-config.json');

let sensorConfig = { t1: 3300, t2: 2500 };

try {
  if (fs.existsSync(CONFIG_FILE)) {
    const saved = JSON.parse(
      fs.readFileSync(CONFIG_FILE, 'utf8')
    );

    if (
      Number.isInteger(saved.t1) &&
      Number.isInteger(saved.t2) &&
      saved.t1 > saved.t2 &&
      saved.t1 <= 4095 &&
      saved.t2 >= 0
    ) {
      sensorConfig = {
        t1: saved.t1,
        t2: saved.t2
      };
    }
  }
} catch (error) {
  console.warn(
    'Konfigurasi sensor tidak dapat dibaca:',
    error.message
  );
}

let commands = new Map();
let subscriptions = new Map();

// ==========================================
// RIWAYAT AKTIVITAS
// ==========================================

function tambahHistory(text, tone = 'blue') {
  history.unshift({
    text,
    tone,
    t: new Date().toISOString()
  });

  history = history.slice(0, 50);

  console.log(text);
}

// ==========================================
// TELEGRAM
// ==========================================

async function kirimTelegram(pesan) {
  const token = process.env.TELEGRAM_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    console.warn('Konfigurasi Telegram belum lengkap.');
    return false;
  }

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          chat_id: chatId,
          text: pesan
        })
      }
    );

    const result = await response.json();

    if (!result.ok) {
      console.error('Telegram gagal:', result);
      return false;
    }

    console.log('Telegram berhasil dikirim.');
    return true;

  } catch (error) {
    console.error('Kesalahan Telegram:', error.message);
    return false;
  }
}

// ==========================================
// WEB PUSH
// ==========================================

async function kirimWebPush(pesan) {
  if (!webPushReady || subscriptions.size === 0) {
    return;
  }

  const payload = JSON.stringify({
    title: 'RainGuard',
    body: pesan,
    url: '/'
  });

  const daftar = [...subscriptions.entries()];

  const hasil = await Promise.allSettled(
    daftar.map(async ([endpoint, subscription]) => {
      try {
        await webpush.sendNotification(
          subscription,
          payload
        );

      } catch (error) {
        if (
          error.statusCode === 404 ||
          error.statusCode === 410
        ) {
          subscriptions.delete(endpoint);
        }

        throw error;
      }
    })
  );

  const berhasil = hasil.filter(
    item => item.status === 'fulfilled'
  ).length;

  console.log(
    `Web Push terkirim: ${berhasil}/${daftar.length}`
  );
}

// ==========================================
// NOTIFIKASI
// ==========================================

async function kirimNotifikasi(pesan) {
  await Promise.allSettled([
    kirimTelegram(pesan),
    kirimWebPush(pesan)
  ]);
}

// ==========================================
// VAPID PUBLIC KEY
// ==========================================

app.get('/api/vapid-public-key', (req, res) => {
  if (!webPushReady) {
    return res.status(503).json({
      error: 'Web Push belum dikonfigurasi.'
    });
  }

  res.json({
    publicKey: vapidPublicKey
  });
});

// ==========================================
// SUBSCRIPTION WEB PUSH
// ==========================================

app.post('/api/subscribe', (req, res) => {
  const subscription = req.body;

  if (
    !subscription ||
    !subscription.endpoint ||
    !subscription.keys
  ) {
    return res.status(400).json({
      error: 'Subscription tidak valid.'
    });
  }

  subscriptions.set(
    subscription.endpoint,
    subscription
  );

  console.log(
    'Perangkat berhasil berlangganan Web Push.'
  );

  res.json({
    success: true,
    message: 'Subscription berhasil disimpan.'
  });
});

app.post('/api/unsubscribe', (req, res) => {
  const endpoint = req.body?.endpoint;

  if (endpoint) {
    subscriptions.delete(endpoint);
  }

  res.json({
    success: true
  });
});

// ==========================================
// TES WEB PUSH
// ==========================================

app.post('/api/test-webpush', async (req, res) => {
  if (!webPushReady) {
    return res.status(503).json({
      success: false,
      message: 'Web Push belum dikonfigurasi.'
    });
  }

  if (subscriptions.size === 0) {
    return res.status(400).json({
      success: false,
      message: 'Belum ada perangkat yang berlangganan.'
    });
  }

  const sebelum = subscriptions.size;

  await kirimWebPush(
    'Pengujian berhasil. RainGuard siap mengirim notifikasi!'
  );

  res.json({
    success: true,
    subscriptions: sebelum,
    message: 'Permintaan pengiriman Web Push diproses.'
  });
});

// ==========================================
// TES TELEGRAM
// ==========================================

app.post('/api/test-telegram', async (req, res) => {
  const berhasil = await kirimTelegram(
    'RainGuard: pengujian notifikasi Telegram berhasil.'
  );

  res.json({
    success: berhasil
  });
});

// ==========================================
// MENERIMA DATA ESP32
// ==========================================

app.post('/api/data', async (req, res) => {
  const data = req.body;

  if (
    data.device_id &&
    data.device_id !== DEVICE_ID
  ) {
    return res.status(403).json({
      error: 'Device ID tidak dikenal.'
    });
  }

  if (
    typeof data.nilai !== 'number' ||
    !data.status ||
    !data.atap
  ) {
    return res.status(400).json({
      error: 'Format data sensor tidak valid.'
    });
  }

  lastReceived = Date.now();

  last = {
    ...data,
    t: new Date().toISOString()
  };

  readings.push({
    nilai: data.nilai,
    t: last.t
  });

  readings = readings.slice(-100);

  const status = data.status;

  if (previousStatus !== status) {

    if (status === 'peringatan') {
      const pesan =
        'RainGuard: Tetesan awal terdeteksi pada sensor hujan. Periksa jemuran.';

      tambahHistory(pesan, 'amber');
      await kirimNotifikasi(pesan);
    }

    if (status === 'hujan') {
      const pesan =
        'RainGuard: Hujan terdeteksi! Atap jemuran sedang ditutup otomatis.';

      tambahHistory(pesan, 'red');
      await kirimNotifikasi(pesan);
    }

    if (
      status === 'normal' &&
      previousStatus !== null
    ) {
      tambahHistory(
        'RainGuard: Kondisi sensor kembali normal.',
        'blue'
      );
    }

    previousStatus = status;
  }

  if (data.info) {
    tambahHistory(data.info, 'amber');
  }

  res.json({
    success: true,
    message: 'Data ESP32 berhasil diterima.'
  });
});

// ==========================================
// KONFIGURASI SENSOR
// ==========================================

app.get('/api/config', (req, res) => {
  if (
    req.query.device_id &&
    req.query.device_id !== DEVICE_ID
  ) {
    return res.status(403).json({
      error: 'Device ID tidak dikenal.'
    });
  }

  res.json({
    success: true,
    config: sensorConfig
  });
});

app.post('/api/config', (req, res) => {
  const t1 = Number(req.body?.t1);
  const t2 = Number(req.body?.t2);

  if (
    !Number.isInteger(t1) ||
    !Number.isInteger(t2) ||
    t1 < 1 ||
    t1 > 4095 ||
    t2 < 0 ||
    t2 > 4094 ||
    t1 <= t2
  ) {
    return res.status(400).json({
      success: false,
      error: 'Ambang tidak valid. Pastikan 0 ≤ T2 < T1 ≤ 4095.'
    });
  }

  const nextConfig = { t1, t2 };

  try {
    fs.writeFileSync(
      CONFIG_FILE,
      JSON.stringify(nextConfig, null, 2)
    );

    sensorConfig = nextConfig;

    tambahHistory(
      `Konfigurasi sensor diperbarui: T1 ${t1}, T2 ${t2}.`,
      'blue'
    );

    res.json({
      success: true,
      config: sensorConfig,
      message: 'Konfigurasi sensor berhasil disimpan.'
    });

  } catch (error) {
    console.error(
      'Gagal menyimpan konfigurasi sensor:',
      error
    );

    res.status(500).json({
      success: false,
      error: 'Konfigurasi gagal disimpan ke server.'
    });
  }
});

// ==========================================
// STATUS BACKEND DAN ESP32
// ==========================================

app.get('/api/state', (req, res) => {
  const backendOnline = true;

  const deviceOnline =
    lastReceived !== null &&
    Date.now() - lastReceived < 15000;

  res.json({
    backend: backendOnline,
    backendStatus: 'connected',

    online: deviceOnline,

    device: {
      id: DEVICE_ID,
      online: deviceOnline,
      lastReceived: lastReceived
        ? new Date(lastReceived).toISOString()
        : null
    },

    last,
    lastReceived: lastReceived
      ? new Date(lastReceived).toISOString()
      : null,

    history,
    readings,
    config: sensorConfig
  });
});

// ==========================================
// DASHBOARD MENGIRIM PERINTAH
// ==========================================

app.post('/api/command', (req, res) => {
  const cmd = req.body.command;

  if (!['open', 'close'].includes(cmd)) {
    return res.status(400).json({
      error: 'Perintah tidak valid.'
    });
  }

  const deviceOnline =
    lastReceived !== null &&
    Date.now() - lastReceived < 15000;

  if (!deviceOnline) {
    return res.status(503).json({
      success: false,
      error: 'ESP32 sedang offline. Perintah tidak dikirim.'
    });
  }

  commands.set(DEVICE_ID, cmd);

  tambahHistory(
    cmd === 'close'
      ? 'Perintah manual: atap ditutup.'
      : 'Perintah manual: atap dibuka.',
    'blue'
  );

  res.json({
    success: true,
    message: 'Perintah berhasil dikirim.'
  });
});

// ==========================================
// ESP32 MENGAMBIL PERINTAH
// ==========================================

app.get('/api/command', (req, res) => {
  const deviceId = req.query.device_id;

  if (deviceId !== DEVICE_ID) {
    return res.status(403).json({
      command: null,
      error: 'Device ID tidak dikenal.'
    });
  }

  const cmd = commands.get(deviceId) || null;

  commands.delete(deviceId);

  res.json({
    command: cmd
  });
});

// ==========================================
// HEALTH CHECK BACKEND
// ==========================================

app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    service: 'RainGuard',
    backend: 'connected',
    deviceOnline:
      lastReceived !== null &&
      Date.now() - lastReceived < 15000,
    timestamp: new Date().toISOString()
  });
});

// ==========================================
// HALAMAN UTAMA
// ==========================================

app.get('/', (req, res) => {
  res.sendFile(
    path.join(__dirname, 'public', 'index.html')
  );
});

// ==========================================
// JALANKAN SERVER
// ==========================================

app.listen(PORT, () => {
  console.log('================================');
  console.log('RainGuard Server aktif');
  console.log(`Port: ${PORT}`);
  console.log(`Web Push: ${webPushReady ? 'Aktif' : 'Belum aktif'}`);
  console.log('Backend API siap digunakan.');
  console.log('================================');
});
