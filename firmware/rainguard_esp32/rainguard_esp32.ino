
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <ESP32Servo.h>
#include <time.h>
#include <cstring>
#include "secrets.h"

// ==========================================
// KONFIGURASI RAINGUARD
// ==========================================

const char* DEVICE_ID = "rainguard-01";
const char* LOKASI = "teras";

const int BATAS_KERING = 3000;
const int BATAS_HUJAN = 1800;

// ==========================================
// KONFIGURASI PIN
// ==========================================

const int PIN_SENSOR = 34;
const int PIN_SERVO = 18;

const int SUDUT_BUKA = 180;
const int SUDUT_TUTUP = 90;

const int LANGKAH_SERVO = 2;
const int INTERVAL_SERVO = 20;

const int N_VALIDASI = 3;
const int INTERVAL_SENSOR = 50;

// ==========================================
// VARIABEL SISTEM
// ==========================================

Servo servo;

volatile int nilai = 4095;
volatile int sudut = SUDUT_BUKA;
volatile int target = SUDUT_BUKA;

volatile bool tolakBuka = false;
volatile int perintah = 0;

// KUNCI PENUTUPAN MANUAL
bool manualCloseHold = false;

// PENANDA SIKLUS HUJAN OTOMATIS
bool siklusHujanAktif = false;

volatile int hujanBeruntun = 0;
volatile int keringBeruntun = 0;

unsigned long msSensor = 0;
unsigned long msServo = 0;

uint32_t urut = 0;

// ==========================================
// STATUS SENSOR
// ==========================================

const char* statusSensor() {

  if (hujanBeruntun >= N_VALIDASI) {
    return "hujan";
  }

  if (keringBeruntun >= N_VALIDASI) {
    return "normal";
  }

  return "peringatan";
}

// ==========================================
// STATUS ATAP
// ==========================================

const char* statusAtap() {

  if (sudut == target) {

    return sudut == SUDUT_TUTUP
           ? "tertutup"
           : "terbuka";
  }

  return target == SUDUT_TUTUP
         ? "menutup"
         : "membuka";
}

// ==========================================
// WAKTU
// ==========================================

String waktuIso() {

  struct tm t;

  if (!getLocalTime(&t, 0)) {
    return "";
  }

  char b[25];

  strftime(
    b,
    sizeof(b),
    "%Y-%m-%dT%H:%M:%SZ",
    &t
  );

  return String(b);
}

// ==========================================
// KIRIM DATA SENSOR KE SERVER HTTPS
// ==========================================

void kirimData() {

  JsonDocument d;

  d["message_id"] =
    String(DEVICE_ID) + "-" +
    String(millis()) + "-" +
    String(urut++);

  d["device_id"] = DEVICE_ID;
  d["lokasi"] = LOKASI;
  d["jenis"] = "rain_adc";
  d["nilai"] = (int)nilai;
  d["satuan"] = "adc";

  d["timestamp"] = waktuIso();
  d["valid"] = nilai > 0;

  d["status"] = statusSensor();
  d["atap"] = statusAtap();
  d["sudut"] = (int)sudut;

  d["t1"] = BATAS_KERING;
  d["t2"] = BATAS_HUJAN;

  d["rssi"] = WiFi.RSSI();

  if (tolakBuka) {

    d["info"] =
      "Perintah buka ditolak: sensor masih basah";

    tolakBuka = false;
  }

  String body;
  serializeJson(d, body);

  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient h;

  h.setConnectTimeout(10000);
  h.setTimeout(10000);

  String url = String(SERVER) + "/api/data";

  if (!h.begin(client, url)) {
    Serial.println("Gagal memulai koneksi HTTPS POST");
    return;
  }

  h.addHeader(
    "Content-Type",
    "application/json"
  );

  int kodeHTTP = h.POST(body);

  Serial.printf(
    "HTTP POST: %d\n",
    kodeHTTP
  );

  if (kodeHTTP > 0) {

    Serial.println("Respons server:");
    Serial.println(h.getString());

  } else {

    Serial.println("Pengiriman gagal:");

    Serial.println(
      h.errorToString(kodeHTTP)
    );
  }

  h.end();
}

// ==========================================
// AMBIL PERINTAH DASHBOARD MELALUI HTTPS
// ==========================================

void ambilPerintah() {

  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient h;

  h.setConnectTimeout(10000);
  h.setTimeout(10000);

  String url =
    String(SERVER) +
    "/api/command?device_id=" +
    DEVICE_ID;

  if (!h.begin(client, url)) {
    Serial.println("Gagal memulai koneksi HTTPS GET");
    return;
  }

  int kodeHTTP = h.GET();

  if (kodeHTTP == 200) {

    JsonDocument d;

    String response = h.getString();

    DeserializationError error =
      deserializeJson(d, response);

    if (!error) {

      String c = d["command"] | "";

      if (c == "close") {

        perintah = 1;

      } else if (c == "open") {

        perintah = 2;
      }
    }
  }
  else if (kodeHTTP < 0) {

    Serial.printf(
      "Gagal mengambil perintah: %s\n",
      h.errorToString(kodeHTTP).c_str()
    );
  }

  h.end();
}

// ==========================================
// TASK JARINGAN
// ==========================================

void netTask(void*) {

  for (;;) {

    if (WiFi.status() == WL_CONNECTED) {

      kirimData();

      ambilPerintah();

    } else {

      Serial.println("WiFi terputus, mencoba reconnect...");
      WiFi.reconnect();
    }

    vTaskDelay(3000 / portTICK_PERIOD_MS);
  }
}

// ==========================================
// PEMBACAAN SENSOR DAN OTOMATISASI
// ==========================================

void prosesSensor() {

  long total = 0;

  for (int i = 0; i < 8; i++) {

    total += analogRead(PIN_SENSOR);

    delay(2);
  }

  nilai = total / 8;

  // DETEKSI HUJAN

  if (nilai <= BATAS_HUJAN) {

    hujanBeruntun++;

    keringBeruntun = 0;
  }

  // DETEKSI KERING

  else if (nilai >= BATAS_KERING) {

    keringBeruntun++;

    hujanBeruntun = 0;
  }

  // KONDISI TRANSISI

  else {

    hujanBeruntun = 0;
    keringBeruntun = 0;
  }

  // ========================================
  // OTOMATIS MENUTUP KETIKA HUJAN
  // ========================================

  if (hujanBeruntun >= N_VALIDASI) {

    siklusHujanAktif = true;

    if (target != SUDUT_TUTUP) {

      target = SUDUT_TUTUP;

      Serial.println(
        "AUTO: Hujan terdeteksi, atap menutup"
      );
    }
  }

  // ========================================
  // OTOMATIS MEMBUKA SETELAH HUJAN
  // ========================================

  else if (
    keringBeruntun >= N_VALIDASI &&
    siklusHujanAktif &&
    !manualCloseHold
  ) {

    siklusHujanAktif = false;

    target = SUDUT_BUKA;

    Serial.println(
      "AUTO: Hujan selesai, atap membuka"
    );
  }

  Serial.printf(
    "ADC=%d | Hujan=%d | Kering=%d | Status=%s | Atap=%s | Sudut=%d | ManualHold=%d\n",
    (int)nilai,
    (int)hujanBeruntun,
    (int)keringBeruntun,
    statusSensor(),
    statusAtap(),
    (int)sudut,
    manualCloseHold
  );
}

// ==========================================
// PERINTAH MANUAL DASHBOARD
// ==========================================

void prosesPerintahManual() {

  int cmd = perintah;

  if (cmd == 0) {
    return;
  }

  perintah = 0;

  // ========================================
  // TUTUP MANUAL
  // ========================================

  if (cmd == 1) {

    manualCloseHold = true;

    target = SUDUT_TUTUP;

    hujanBeruntun = 0;
    keringBeruntun = 0;

    Serial.println("==============================");
    Serial.println("MANUAL: ATAP MENUTUP");
    Serial.println("MANUAL HOLD AKTIF");
    Serial.println("Atap tetap tertutup sampai perintah buka manual.");
    Serial.println("==============================");
  }

  // ========================================
  // BUKA MANUAL
  // ========================================

  else if (cmd == 2) {

    if (keringBeruntun >= N_VALIDASI) {

      manualCloseHold = false;

      siklusHujanAktif = false;

      target = SUDUT_BUKA;

      hujanBeruntun = 0;
      keringBeruntun = 0;

      Serial.println("==============================");
      Serial.println("MANUAL: ATAP MEMBUKA");
      Serial.println("MANUAL HOLD DINONAKTIFKAN");
      Serial.println("==============================");

    } else {

      tolakBuka = true;

      Serial.println(
        "MANUAL DITOLAK: Sensor belum memastikan kondisi kering"
      );
    }
  }
}

// ==========================================
// GERAKAN SERVO
// ==========================================

void gerakkanServo() {

  unsigned long now = millis();

  if (
    now - msServo >= INTERVAL_SERVO &&
    sudut != target
  ) {

    msServo = now;

    if (target > sudut) {

      sudut += LANGKAH_SERVO;

      if (sudut > target) {
        sudut = target;
      }

    } else {

      sudut -= LANGKAH_SERVO;

      if (sudut < target) {
        sudut = target;
      }
    }

    servo.write(sudut);

    Serial.printf(
      "SERVO: Sudut sekarang %d derajat\n",
      (int)sudut
    );
  }
}

// ==========================================
// SETUP
// ==========================================

void setup() {

  Serial.begin(115200);

  analogSetPinAttenuation(
    PIN_SENSOR,
    ADC_11db
  );

  servo.attach(
    PIN_SERVO,
    500,
    2400
  );

  servo.write(SUDUT_BUKA);

  WiFi.mode(WIFI_STA);

  WiFi.setAutoReconnect(true);

  WiFi.begin(
    WIFI_SSID,
    WIFI_PASS
  );

  configTime(
    0,
    0,
    "pool.ntp.org"
  );

  xTaskCreatePinnedToCore(
    netTask,
    "net",
    8192,
    NULL,
    1,
    NULL,
    0
  );

  Serial.println("================================");
  Serial.println("RAINGUARD DIMULAI");
  Serial.println("Koneksi server: HTTPS");
  Serial.println("Servo: Gerakan bertahap");
  Serial.println("Sudut buka: 180 derajat");
  Serial.println("Sudut tutup: 90 derajat");
  Serial.println("Sensor otomatis aktif");
  Serial.println("Manual Override aktif");
  Serial.println("================================");
}

// ==========================================
// LOOP UTAMA
// ==========================================

void loop() {

  unsigned long now = millis();

  if (now - msSensor >= INTERVAL_SENSOR) {

    msSensor = now;

    prosesSensor();
  }

  prosesPerintahManual();

  gerakkanServo();
}
