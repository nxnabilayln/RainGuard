# Hasil uji RainGuard

## A. Uji dashboard dengan simulator (langkah 5)

| No | Yang diuji | Hasil yang diharapkan | Hasil aktual | Lulus |
|---|---|---|---|---|
| A1 | Buka dashboard saat server dan simulator menyala | Layar Hubungkan terlewati, status Online | | |
| A2 | Simulator melewati T1 | Pop up "Hujan terdeteksi!" dengan dua tombol, riwayat tercatat | | |
| A3 | Simulator melewati T2 | Pop up "Perlindungan otomatis diaktifkan!", atap Tertutup | | |
| A4 | Tekan Buka atap saat simulator basah | Riwayat mencatat "Perintah buka ditolak: sensor masih basah" | | |
| A5 | Matikan simulator | Dashboard Offline dalam sekitar 15 detik | | |

## B. Uji integrasi dengan ESP32 (langkah 8, tabel 2.7.1 proposal)

| No | Aspek | Prosedur | Hasil yang diharapkan | Hasil aktual | Lulus | Bukti |
|---|---|---|---|---|---|---|
| 1 | Pembacaan sensor | Sensor kering lalu basah | Nilai analog berubah | | | |
| 2 | Deteksi bertingkat | Beri air bertahap melewati T1 dan T2 | Peringatan di T1, tutup atap di T2 | | | |
| 3 | Pengendalian otomatis | Capai T2 | Servo menutup atap | | | |
| 4 | Pengendalian manual | Kirim buka dan tutup dari dashboard | Servo bergerak sesuai perintah | | | |
| 5 | Pemantauan dashboard | Amati nilai sensor dan status atap | Dashboard sesuai data ESP32 | | | |
| 6 | Notifikasi peringatan | Capai T1 saat online | Peringatan tampil di dashboard | | | |
| 7 | Konektivitas | Putus lalu sambung Wi-Fi | Otomatis tetap jalan saat putus, kembali online setelah pulih | | | |
| 8 | Integrasi sistem | Jalankan skenario 1 sampai 8 berurutan | Sensor, ESP32, servo, dashboard bekerja bersama | | | |

Catat juga angka kalibrasi: sensor kering = ____, T1 = ____, T2 = ____.
