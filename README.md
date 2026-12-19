# RainGuard

Sistem jemuran pintar berbasis ESP32 untuk memantau kondisi hujan dan mengendalikan atap jemuran secara otomatis maupun manual. Data sensor dikirim ke server untuk ditampilkan pada dashboard web.

## Fitur

- Membaca nilai sensor hujan berbasis ADC.
- Mengklasifikasikan kondisi sensor menjadi `normal`, `peringatan`, dan `hujan`.
- Menggerakkan servo untuk membuka atau menutup atap jemuran.
- Menampilkan status perangkat dan riwayat aktivitas pada dashboard.
- Menerima perintah buka/tutup dari dashboard.
- Mengirim notifikasi melalui Telegram dan Web Push jika dikonfigurasi.
- Menyediakan Progressive Web App (PWA) melalui manifest dan Service Worker.


## Kebutuhan

- Node.js 18 atau lebih baru.
- npm.
- Arduino IDE atau PlatformIO untuk firmware ESP32.
- Board ESP32.
- Sensor hujan analog dan servo.
- Komputer dan ESP32 terhubung ke jaringan yang sama.

Library Arduino yang digunakan:

- `ArduinoJson`
- `ESP32Servo`
- Library bawaan ESP32: `WiFi`, `WiFiClientSecure`, `HTTPClient`, dan `time`

## Menjalankan server

1. Buka terminal pada folder utama proyek.
2. Instal dependensi:

   ```bash
   npm install
   ```

3. Buat file `.env` jika ingin mengaktifkan notifikasi atau mengubah port server.
4. Jalankan server:

   ```bash
   npm start
   ```

5. Buka dashboard melalui:

   ```text
   http://localhost:3000
   ```

Port default adalah `3000`. Nilainya dapat diubah melalui variabel `PORT` pada `.env`.

## Konfigurasi environment

Contoh isi `.env`:

```env
PORT=3000

# Telegram (opsional)
TELEGRAM_TOKEN=
TELEGRAM_CHAT_ID=

# Web Push (opsional)
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:admin@example.com
```

Telegram hanya aktif jika `TELEGRAM_TOKEN` dan `TELEGRAM_CHAT_ID` diisi. Web Push memerlukan ketiga variabel VAPID. Buat pasangan VAPID menggunakan:

```bash
npx web-push generate-vapid-keys
```

## Menyiapkan firmware ESP32

1. Salin `firmware/rainguard_esp32/secrets.example.h` menjadi `secrets.h` pada folder yang sama.
2. Isi kredensial Wi-Fi dan alamat server pada `secrets.h`:

   ```cpp
   const char* WIFI_SSID = "NAMA_WIFI";
   const char* WIFI_PASS = "PASSWORD_WIFI";
   const char* SERVER = "http://ALAMAT_IP_KOMPUTER:3000";
   ```

3. Gunakan alamat IP komputer pada jaringan lokal, bukan `localhost`, agar ESP32 dapat mengakses server.
4. Pastikan komputer dan ESP32 berada pada jaringan yang sama.
5. Buka `rainguard_esp32.ino` di Arduino IDE, pilih board ESP32 yang sesuai, lalu unggah firmware.

`secrets.h` berisi kredensial pribadi dan tidak boleh dimasukkan ke Git.

## Konfigurasi perangkat

Konfigurasi pin dan nilai dasar yang digunakan firmware utama:

| Komponen | Konfigurasi |
|---|---|
| Sensor hujan analog | GPIO 34 |
| Servo | GPIO 18 |
| Sudut servo terbuka | 180° |
| Sudut servo tertutup | 90° |
| Batas kondisi kering | 3000 ADC |
| Batas kondisi hujan | 1800 ADC |
| Device ID | `rainguard-01` |

Nilai tersebut mengikuti konstanta pada firmware. Perhatikan bahwa perubahan konfigurasi pada server tidak otomatis mengubah konstanta firmware kecuali mekanisme sinkronisasi memang diterapkan pada kode perangkat.

## Alur komunikasi

1. ESP32 membaca sensor hujan dan menentukan statusnya.
2. ESP32 mengirim data ke `POST /api/data`.
3. Server menyimpan pembacaan terakhir dan riwayat pembacaan sementara.
4. Dashboard mengambil status melalui `GET /api/state`.
5. Saat pengguna memberi perintah, dashboard mengirim `POST /api/command`.
6. ESP32 mengambil perintah melalui `GET /api/command?device_id=rainguard-01`.
7. Server dapat mengirim notifikasi Telegram dan/atau Web Push jika kredensialnya tersedia.

## Endpoint API

| Method | Endpoint | Fungsi |
|---|---|---|
| `GET` | `/api/state` | Mengambil status perangkat, riwayat, pembacaan, dan konfigurasi server |
| `POST` | `/api/data` | Menerima data sensor dari ESP32 |
| `POST` | `/api/command` | Mengirim perintah `open` atau `close` |
| `GET` | `/api/command` | Mengambil perintah oleh ESP32 |
| `GET` | `/api/config` | Mengambil konfigurasi ambang sensor di server |
| `POST` | `/api/config` | Memperbarui dan menyimpan konfigurasi ambang di server |
| `GET` | `/api/vapid-public-key` | Mengambil VAPID public key untuk Web Push |
| `POST` | `/api/subscribe` | Mendaftarkan perangkat untuk Web Push |
| `POST` | `/api/unsubscribe` | Menghapus langganan Web Push |
| `POST` | `/api/test-webpush` | Menguji pengiriman Web Push |
| `POST` | `/api/test-telegram` | Menguji pengiriman Telegram |

## File penting

- `server.js` — server Express, endpoint API, pengelolaan status, perintah, dan notifikasi.
- `public/index.html` — antarmuka dashboard.
- `public/manifest.json` — metadata PWA.
- `public/sw.js` — Service Worker untuk dukungan PWA dan notifikasi.
- `firmware/rainguard_esp32/rainguard_esp32.ino` — firmware utama ESP32.
- `firmware/rainguard_esp32/secrets.example.h` — contoh konfigurasi Wi-Fi dan alamat server.
- `firmware/kalibrasi/kalibrasi.ino` — sketch untuk kalibrasi sensor.
- `rainguard-subscriptions.json` — data langganan Web Push yang disimpan dalam proyek.

