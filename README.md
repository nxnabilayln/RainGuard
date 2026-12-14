# RainGuard

Sistem perlindungan jemuran otomatis berbasis ESP32 dengan deteksi hujan dua tahap (IF25-40311 Komputasi Pervasif, ITERA).

- `server.js`: backend Node.js + Express
- `public/index.html`: dashboard
- `firmware/`: kode ESP32 (`kalibrasi` untuk kalibrasi, `rainguard_esp32` untuk sistem utama)
- `simulator.js`: pengganti ESP32 untuk uji
- `docs/`: panduan, prototipe tampilan, hasil uji

Jalankan: `npm install`, `npm start`, buka http://localhost:3000. Panduan lengkap ada di `docs/PANDUAN.md`.
