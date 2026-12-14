// Sketch kalibrasi: tes servo satu kali, lalu cetak nilai ADC sensor hujan tiap 0,3 detik.
#include <ESP32Servo.h>
Servo servo;
void setup() {
  Serial.begin(115200);
  analogSetPinAttenuation(34, ADC_11db);
  servo.attach(18, 500, 2400);
  servo.write(0); delay(800); servo.write(90); delay(1200); servo.write(0);
}
void loop() {
  long s = 0;
  for (int i = 0; i < 8; i++) { s += analogRead(34); delay(2); }
  Serial.println(s / 8);
  delay(300);
}
