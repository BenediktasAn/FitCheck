const uint8_t TRIG_PIN = 3;
const uint8_t ECHO_PIN = 2;
const uint8_t LED_PIN = LED_BUILTIN;
const unsigned long BAUD_RATE = 9600;
const unsigned long SAMPLE_INTERVAL_MS = 200;
const unsigned long ECHO_TIMEOUT_US = 25000;
const float SOUND_CM_PER_US = 0.0343;
const float MIN_CM = 2.0;
const float MAX_CM = 400.0;
const uint8_t SAMPLES = 3;

unsigned long lastSample = 0;

float readOnce() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  unsigned long duration = pulseIn(ECHO_PIN, HIGH, ECHO_TIMEOUT_US);
  if (duration == 0) {
    return -1.0;
  }
  float cm = duration * SOUND_CM_PER_US / 2.0;
  if (cm < MIN_CM || cm > MAX_CM) {
    return -1.0;
  }
  return cm;
}

float readDistance() {
  float values[SAMPLES];
  uint8_t count = 0;
  for (uint8_t i = 0; i < SAMPLES; i++) {
    float cm = readOnce();
    if (cm > 0) {
      values[count++] = cm;
    }
    delay(15);
  }
  if (count == 0) {
    return -1.0;
  }
  for (uint8_t i = 1; i < count; i++) {
    float key = values[i];
    int8_t j = i - 1;
    while (j >= 0 && values[j] > key) {
      values[j + 1] = values[j];
      j--;
    }
    values[j + 1] = key;
  }
  return values[count / 2];
}

void setup() {
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(TRIG_PIN, LOW);
  Serial.begin(BAUD_RATE);
  while (!Serial) {
  }
  Serial.println("FITCHECK:READY");
}

void loop() {
  unsigned long now = millis();
  if (now - lastSample < SAMPLE_INTERVAL_MS) {
    return;
  }
  lastSample = now;
  float cm = readDistance();
  Serial.print("D:");
  if (cm < 0) {
    Serial.println("-1");
    digitalWrite(LED_PIN, LOW);
  } else {
    Serial.println(cm, 1);
    digitalWrite(LED_PIN, HIGH);
  }
}
