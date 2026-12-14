#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <ESP32Servo.h>
#include <time.h>
#include "secrets.h"   // WIFI_SSID, WIFI_PASS, SERVER (file ini tidak di-commit)

// ====== ISI BAGIAN INI ======
const char* DEVICE_ID = "rainguard-01";
const char* LOKASI    = "teras";
int BATAS_PERINGATAN = 3300;  // peringatan awal  (isi dari hasil kalibrasi; makin basah nilai makin KECIL)
int BATAS_HUJAN = 2500; // tutup otomatis   (isi dari hasil kalibrasi)
// ============================

const int PIN_SENSOR = 34;      // wajib pin ADC1 (32-39), ADC2 mati saat Wi-Fi aktif
const int PIN_SERVO  = 18;
const int SUDUT_BUKA = 0, SUDUT_TUTUP = 90;
const int N_VALIDASI = 3;       // T2 harus terbaca 3x berturut-turut (sekitar 1,5 detik)

Servo servo;
volatile int nilai = 4095;
volatile int sudut = SUDUT_BUKA, target = SUDUT_BUKA;
volatile bool tolakBuka = false;
volatile int perintah = 0;      // 1 = tutup, 2 = buka (dari dashboard)
int hujanBeruntun = 0;
unsigned long msSensor = 0, msServo = 0;
uint32_t urut = 0;

// "hujan" hanya setelah T2 tervalidasi N kali berturut-turut (proposal 2.6.2 dan 2.6.3)
const char* statusSensor() { int n = nilai; if (n <= T2 && hujanBeruntun >= N_VALIDASI) return "hujan"; return n <= T1 ? "peringatan" : "normal"; }
const char* statusAtap() {
  if (sudut == target) return sudut == SUDUT_TUTUP ? "tertutup" : "terbuka";
  return target == SUDUT_TUTUP ? "menutup" : "membuka";
}
String waktuIso() {
  struct tm t;
  if (!getLocalTime(&t, 0)) return "";   // NTP belum sinkron: server yang mengisi waktunya
  char b[25]; strftime(b, sizeof b, "%Y-%m-%dT%H:%M:%SZ", &t);
  return String(b);
}

void kirimData() {
  JsonDocument d;
  d["message_id"] = String(DEVICE_ID) + "-" + String(millis()) + "-" + String(urut++);
  d["device_id"] = DEVICE_ID;  d["lokasi"] = LOKASI;
  d["jenis"] = "rain_adc";     d["nilai"] = (int)nilai;  d["satuan"] = "adc";
  d["timestamp"] = waktuIso(); d["valid"] = nilai > 0;
  d["status"] = statusSensor(); d["atap"] = statusAtap(); d["sudut"] = (int)sudut;
  d["t1"] = T1; d["t2"] = T2;  d["rssi"] = WiFi.RSSI();
  if (tolakBuka) { d["info"] = "Perintah buka ditolak: sensor masih basah"; tolakBuka = false; }
  String body; serializeJson(d, body);
  HTTPClient h; h.setConnectTimeout(2000); h.setTimeout(2000);
  h.begin(String(SERVER) + "/api/data");
  h.addHeader("Content-Type", "application/json");
  h.POST(body); h.end();
}

void ambilPerintah() {
  HTTPClient h; h.setConnectTimeout(2000); h.setTimeout(2000);
  h.begin(String(SERVER) + "/api/command?device_id=" + DEVICE_ID);
  if (h.GET() == 200) {
    JsonDocument d;
    if (!deserializeJson(d, h.getString())) {
      String c = d["command"] | "";
      if (c == "close") perintah = 1; else if (c == "open") perintah = 2;
    }
  }
  h.end();
}

// Jaringan jalan di task terpisah (core 0): kalau Wi-Fi atau server macet, sensor dan servo tetap jalan
void netTask(void*) {
  for (;;) {
    if (WiFi.status() == WL_CONNECTED) { kirimData(); ambilPerintah(); }
    vTaskDelay(3000 / portTICK_PERIOD_MS);
  }
}

void setup() {
  Serial.begin(115200);
  analogSetPinAttenuation(PIN_SENSOR, ADC_11db);
  servo.attach(PIN_SERVO, 500, 2400);
  servo.write(SUDUT_BUKA);
  WiFi.mode(WIFI_STA); WiFi.setAutoReconnect(true); WiFi.begin(WIFI_SSID, WIFI_PASS);
  configTime(0, 0, "pool.ntp.org");
  xTaskCreatePinnedToCore(netTask, "net", 8192, NULL, 1, NULL, 0);
}

void loop() {
  unsigned long now = millis();
  if (now - msSensor >= 500) {
    msSensor = now;
    long s = 0;
    for (int i = 0; i < 8; i++) { s += analogRead(PIN_SENSOR); delay(2); }
    nilai = s / 8;
    hujanBeruntun = (nilai <= T2) ? hujanBeruntun + 1 : 0;
    if (hujanBeruntun >= N_VALIDASI && target != SUDUT_TUTUP) { target = SUDUT_TUTUP; Serial.println("AUTO: atap menutup"); }
    Serial.printf("ADC=%d status=%s atap=%s wifi=%d\n", (int)nilai, statusSensor(), statusAtap(), WiFi.status() == WL_CONNECTED);
  }
  if (perintah) {   // skenario 8: buka atap hanya jika kondisi sistem memungkinkan (sensor kering)
    if (perintah == 1) target = SUDUT_TUTUP;
    else if (strcmp(statusSensor(), "normal") == 0) target = SUDUT_BUKA;
    else tolakBuka = true;
    perintah = 0;
  }
  if (now - msServo >= 20 && sudut != target) {
    msServo = now;
    sudut = sudut + ((target > sudut) ? 2 : -2);
    servo.write(sudut);
  }
}
