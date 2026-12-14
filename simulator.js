// Pengganti ESP32 untuk menguji dashboard tanpa hardware: npm run sim
const URL = 'http://localhost:3000';
const T1 = 3300, T2 = 2500;
const urutan = [4000, 4000, 4000, 3200, 3100, 2400, 2300, 2300, 3000, 4000, 4000];
let n = 0, atap = 'terbuka', id = 0, info = '';
setInterval(async () => {
  const nilai = urutan[n++ % urutan.length];
  const status = nilai <= T2 ? 'hujan' : nilai <= T1 ? 'peringatan' : 'normal';
  if (status === 'hujan') atap = 'tertutup';
  try {
    const r = await (await fetch(URL + '/api/command')).json();
    if (r.command === 'close') atap = 'tertutup';
    if (r.command === 'open') { if (status === 'normal') atap = 'terbuka'; else info = 'Perintah buka ditolak: sensor masih basah'; }
    await fetch(URL + '/api/data', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message_id: 'sim-' + Date.now() + '-' + id++, device_id: 'rainguard-sim', lokasi: 'teras',
        jenis: 'rain_adc', nilai, satuan: 'adc', timestamp: new Date().toISOString(), valid: true,
        status, atap, info, sudut: atap === 'tertutup' ? 90 : 0, t1: T1, t2: T2, rssi: -55 }) });
    info = '';
    console.log(nilai, status, atap);
  } catch (e) { console.log('server belum jalan'); }
}, 2000);
