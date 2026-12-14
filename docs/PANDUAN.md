# Panduan RainGuard: dari VS Code sampai uji sistem, dengan commit tiap langkah

Isi zip ini adalah hasil akhir repo. Buat folder kosong untuk repo kamu, lalu salin file dari zip **sedikit demi sedikit** sesuai langkah di bawah. Satu langkah yang sudah jalan = satu commit. Commit per baris kode hanya menghasilkan riwayat berisi sampah; commit per langkah yang bisa diuji itulah yang dinilai rapi.

Dua aturan yang tidak boleh dilanggar: jangan commit `secrets.h` (isinya password Wi-Fi) dan jangan commit `node_modules/`. Keduanya sudah ada di `.gitignore`. Pakai repo **Private**, dan undang Aditya serta Arkan lewat Settings > Collaborators.

## Langkah 0. Persiapan (sekali saja)

Pasang VS Code, Git (git-scm.com), dan Node.js LTS (nodejs.org). Buat repo kosong di GitHub bernama `rainguard`: Private, tanpa README, tanpa .gitignore. Lalu di terminal VS Code:

```
git config --global user.name "Nama Kamu"
git config --global user.email "email-github-kamu@contoh.com"
mkdir rainguard
cd rainguard
git init -b main
git remote add origin https://github.com/USERNAME/rainguard.git
```

Salin `.gitignore` dan `README.md` dari zip, lalu:

```
git add .gitignore README.md
git commit -m "chore: inisialisasi repo RainGuard"
git push -u origin main
```

Saat push pertama, Windows membuka jendela login GitHub di browser. Ikuti saja. Setiap kali mulai kerja, jalankan `git pull` dulu supaya tidak bentrok dengan teman satu tim.

## Langkah 1. Backend

Salin `package.json` dan `server.js`. Di terminal: `npm install`, lalu `npm start`. Terminal harus menulis `RainGuard jalan di http://localhost:3000`. Buka `http://localhost:3000/api/state` di browser; isinya JSON dengan `online: false`. Hentikan server dengan Ctrl+C.

```
git add package.json package-lock.json server.js
git commit -m "feat(server): endpoint data, state, dan perintah atap"
git push
```

## Langkah 2. Simulator pengganti ESP32

Salin `simulator.js`. Buka dua terminal: `npm start` di satu, `npm run sim` di yang lain. Refresh `/api/state`, sekarang `online: true` dan angka sensor berubah tiap 2 detik.

```
git add simulator.js
git commit -m "feat(test): simulator ESP32 untuk uji tanpa hardware"
git push
```

## Langkah 3. Prototipe tampilan

Salin `docs/prototype-ui-v2.html`, klik dua kali untuk membukanya di browser. Layar "Hubungkan perangkat" muncul; pilih hasil Berhasil atau Gagal, lalu coba kartu "Simulasi kondisi" di halaman Sensor.

```
git add docs/prototype-ui-v2.html
git commit -m "docs(ui): prototipe 5 halaman dengan simulasi"
git push
```

## Langkah 4. Hubungkan tampilan ke server

Salin folder `public/` (berisi `index.html`). Jalankan `npm start` dan `npm run sim`, lalu buka `http://localhost:3000`. Kali ini layar Hubungkan langsung terlewati karena server melihat perangkat online, kartu simulasi hilang, dan angka di dashboard mengikuti data simulator. Pop up peringatan muncul saat simulator melewati T1, dan pop up "perlindungan otomatis" saat T2.

```
git add public/index.html
git commit -m "feat(dashboard): data nyata dari server, popup T1/T2, kontrol atap"
git push
```

## Langkah 5. Uji tampilan tanpa hardware

Dengan server dan simulator menyala, jalankan daftar di bagian A `docs/hasil-uji.md`. Isi kolom Hasil, lalu:

```
git add docs/hasil-uji.md
git commit -m "test: hasil uji dashboard dengan simulator"
git push
```

## Langkah 6. Rakit hardware dan kalibrasi

Rangkaian: AO sensor hujan ke GPIO34, VCC ke 3V3, GND ke GND. Sinyal servo ke GPIO18, kabel merah ke VIN (5V), GND servo disatukan dengan GND ESP32. Pakai pin 32 sampai 39 untuk sensor; pin ADC2 mati saat Wi-Fi menyala.

Di Arduino IDE: tambahkan URL board `https://espressif.github.io/arduino-esp32/package_esp32_index.json` di Preferences, pasang "esp32" by Espressif lewat Boards Manager, lalu pasang library `ESP32Servo` dan `ArduinoJson` (versi 7). Buka `firmware/kalibrasi/kalibrasi.ino`, pilih board ESP32 Dev Module, upload, dan buka Serial Monitor 115200. Servo bergerak sekali (0 ke 90 derajat dan kembali), lalu angka ADC tercetak terus.

Catat tiga angka: sensor kering (biasanya sekitar 4000), saat tetesan pertama, dan saat 5 sampai 10 tetes. Tetesan pertama jadi **T1**, kondisi 5-10 tetes jadi **T2**. Makin basah, angka makin kecil, jadi T1 selalu lebih besar dari T2. Lap sensor sampai kering sebelum tiap percobaan.

```
git add firmware/kalibrasi/kalibrasi.ino
git commit -m "feat(firmware): sketch kalibrasi sensor dan tes servo"
git push
```

## Langkah 7. Firmware utama

Salin `firmware/rainguard_esp32/` ke repo. Di folder itu, salin `secrets.example.h` menjadi `secrets.h`, lalu isi SSID, password, dan alamat server. Alamat server adalah IP laptop di jaringan yang sama (jalankan `ipconfig`, lihat baris IPv4), misalnya `http://192.168.43.5:3000`. Pakai hotspot HP: ESP32 hanya mendukung Wi-Fi 2,4 GHz dan Wi-Fi kampus sering memblokir antarperangkat. Isi `T1` dan `T2` di bagian atas `.ino` dengan angka hasil kalibrasi.

Cek `git status` dan pastikan `secrets.h` **tidak** muncul. Kalau muncul, berhenti dan periksa `.gitignore`. Windows juga akan menanyakan izin Firewall saat `npm start` pertama kali; centang Private networks.

```
git add firmware/rainguard_esp32/rainguard_esp32.ino firmware/rainguard_esp32/secrets.example.h
git commit -m "feat(firmware): T1/T2, kirim data, ambil perintah, tutup otomatis lokal"
git push
```

Upload ke ESP32, jalankan `npm start` di laptop (tanpa simulator), dan buka `http://IP_LAPTOP:3000` dari laptop maupun HP. Dalam beberapa detik status berubah Online dan angka sensor asli muncul.

## Langkah 8. Uji integrasi sesuai tabel 2.7.1

Kerjakan bagian B `docs/hasil-uji.md`: delapan pengujian yang sama dengan tabel di proposalmu, plus pemetaan ke skenario 1 sampai 8. Foto atau rekam layar tiap hasil, simpan di `docs/bukti/`.

```
git add docs/hasil-uji.md docs/bukti
git commit -m "test: hasil uji integrasi tabel 2.7.1"
git push
```

## Langkah 9. Rilis demo

```
git tag -a v1.0 -m "Demo presentasi 19 Desember"
git push --tags
```

## Kesesuaian dengan rancangan proposal

| Skenario (2.3) | Perilaku sistem | Cara menguji |
|---|---|---|
| 1. Nyala, kering | Servo ke posisi terbuka, status Normal | Nyalakan ESP32 dengan sensor kering |
| 2. Lewat T1 | Status Peringatan; pop up dan riwayat muncul bila online | Teteskan air sampai ADC di bawah T1 |
| 3. Tutup dari dashboard | Server mengantre, ESP32 mengambil dalam sekitar 3 detik, servo menutup | Tekan Tutup atap |
| 4. Pantau lalu lewat T2 | T2 harus terbaca 3 kali berturut-turut (sekitar 1,5 detik), lalu servo menutup | Teteskan air terus sampai T2 |
| 5. Wi-Fi putus | Sensor dan servo jalan lokal; dashboard Offline setelah 15 detik tanpa data | Matikan hotspot saat sensor dibasahi |
| 6. Internet kembali | ESP32 sambung ulang dan kirim status; dashboard Online lagi | Nyalakan hotspot |
| 7. Kering lagi | Status Normal, atap tetap tertutup | Lap sensor |
| 8. Buka dari dashboard | Servo membuka hanya jika sensor kering; kalau basah ditolak dan riwayat mencatatnya | Tekan Buka atap dengan sensor kering, lalu basah |

Tiga hal di sistem ini **tidak ada** di proposalmu, jadi anggap sebagai tambahan: layar Hubungkan perangkat, grafik historis (diminta slide dosen), dan notifikasi Telegram yang opsional. Tombol mode otomatis/manual sengaja dihapus: proposal mengizinkan perintah tutup kapan saja (skenario 3), sedangkan penutupan otomatis di T2 selalu aktif (skenario 4).

## Jadwal sisa waktu (menurut tabel 3.2 proposal)

13 Desember: langkah 0 sampai 5. 14 Desember: langkah 6 dan 7. 15 sampai 16 Desember: langkah 8 dan dokumentasi. 17 sampai 18 Desember: latihan demo, termasuk skenario cadangan kalau Wi-Fi lokasi presentasi bermasalah (pakai hotspot HP). 19 Desember: presentasi.
