constexpr uint8_t gatePins[] = {8, 9, 10, 11, 12, 13};
constexpr uint8_t commutationTable[] = {
  0b010001, 0b100001, 0b100010, 0b001010, 0b001100, 0b010100
};
constexpr uint32_t MAX_ON_US = 10000;  // Giữ giới hạn một bước của bản ADC khi mở rộng xuống 1 Hz.
constexpr uint32_t TIMEOUT_MS = 750;
constexpr uint32_t COAST_MS = 1000;
constexpr uint8_t DEAD_TIME_US = 5;

constexpr uint8_t UP_PIN = 2;
constexpr uint8_t DOWN_PIN = 3;
constexpr int BUTTON_STEP_HZ = 5;
bool buttonsReleased = false;
bool connected = false;
bool energized = false;
bool coasting = false;
int targetHz = 0;
int appliedHz = 0;
uint8_t stepIndex = 0;
uint32_t lastPingMs, stopMs, rampMs, reportMs;
uint32_t lastUs, onUs, phase;

void allOff() {
  for (uint8_t pin : gatePins) digitalWrite(pin, LOW);
  energized = false;
}

void applyStep() {
  allOff();
  delayMicroseconds(DEAD_TIME_US);
  onUs = micros();
  const uint8_t mask = commutationTable[stepIndex];
  for (uint8_t i = 0; i < 6; ++i) {
    if (mask & (32 >> i)) digitalWrite(gatePins[i], HIGH);
  }
  energized = true;
}

void stopMotor() {
  allOff();
  if (appliedHz != 0) {
    coasting = true;
    stopMs = millis();
  }
  targetHz = appliedHz = 0;
  buttonsReleased = false;
}

void disconnectWeb() {
  stopMotor();
  connected = false;
}

void setFrequency(int hz) {
  if (hz == 0 || hz * appliedHz < 0) {
    stopMotor();
    return;
  }
  if (coasting || (digitalRead(UP_PIN) == LOW && digitalRead(DOWN_PIN) == LOW)) return;
  targetHz = hz;
  if (appliedHz != 0) return;

  // Không vượt mức đặt thấp khi bắt đầu chạy.
  appliedHz = constrain(hz, -33, 33);
  rampMs = millis();
  phase = 0;
  stepIndex = 0;
  lastUs = micros();
  applyStep();
}

void adjustFrequency(int delta) {
  if (coasting) return;
  const int next = constrain(targetHz + delta, -50, 50);
  // Mức lẻ từ web cũng phải qua 0 trước khi đổi chiều.
  setFrequency(next * targetHz < 0 ? 0 : next);
}

void pollButtons() {
  static uint8_t raw = 0;
  static uint32_t changedMs;
  const uint8_t pressed = (digitalRead(UP_PIN) == LOW ? 1 : 0)
                        | (digitalRead(DOWN_PIN) == LOW ? 2 : 0);
  const uint32_t now = millis();
  if (pressed != raw) {
    raw = pressed;
    changedMs = now;
    if (raw == 3) stopMotor();
    return;
  }
  if (now - changedMs < 30) return;
  if (!raw) {
    buttonsReleased = true;
  } else if (buttonsReleased) {
    buttonsReleased = false;
    if (raw != 3) adjustFrequency(raw == 1 ? BUTTON_STEP_HZ : -BUTTON_STEP_HZ);
  }
}

void updateMotor() {
  const uint32_t now = millis();
  if (connected && now - lastPingMs >= TIMEOUT_MS) {
    disconnectWeb();
    return;
  }
  if (coasting && now - stopMs >= COAST_MS) coasting = false;
  if (!appliedHz) return;

  const uint32_t us = micros();
  const uint32_t elapsed = us - lastUs;
  lastUs = us;
  if (elapsed >= 3333) {
    disconnectWeb();
    return;
  }
  if (energized && us - onUs >= MAX_ON_US) allOff();
  // Tích lũy phần lẻ để tránh trôi tần số do làm tròn chu kỳ và thời gian loop.
  phase += elapsed * 6UL * abs(appliedHz);
  if (phase >= 1000000UL) {
    phase -= 1000000UL;
    stepIndex = (stepIndex + (appliedHz > 0 ? 1 : 5)) % 6;
    applyStep();
  }
  if (appliedHz != targetHz && now - rampMs >= 10) {
    rampMs = now;
    appliedHz += targetHz > appliedHz ? 1 : -1;
  }
}

void command(const char *line) {
  if (!strcmp(line, "M6,OPEN")) {
    stopMotor();
    connected = true;
    lastPingMs = millis();
  } else if (!strcmp(line, "M6,PING")) {
    if (connected) lastPingMs = millis();
  } else if (!strcmp(line, "M6,UP") || !strcmp(line, "M6,DOWN")) {
    if (connected) adjustFrequency(line[3] == 'U' ? BUTTON_STEP_HZ : -BUTTON_STEP_HZ);
  } else if (!strcmp(line, "M6,STOP")) {
    stopMotor();
  } else if (!strncmp(line, "M6,SET,", 7)) {
    const char *digits = line + 7;
    const bool reverse = *digits == '-';
    if (reverse) ++digits;
    const size_t n = strlen(digits);
    if (n == 0 || n > 2 || strspn(digits, "0123456789") != n) {
      disconnectWeb();
      return;
    }
    const int hz = atoi(digits);
    if (hz > 50) disconnectWeb();
    else if (connected) setFrequency(reverse ? -hz : hz);
  } else {
    disconnectWeb();
  }
}

void receiveByte(char c) {
  static char line[16];
  static uint8_t length = 0;
  static bool invalid = false;
  if (c == '\n') {
    if (!invalid) {
      if (length && line[length - 1] == '\r') --length;
      line[length] = '\0';
      command(line);
    }
    invalid = false;
    length = 0;
  } else if (!invalid) {
    if (c == '\0' || length >= sizeof(line) - 1) {
      invalid = true;
      disconnectWeb();
    } else {
      line[length++] = c;
    }
  }
}

void setup() {
  for (uint8_t pin : gatePins) {
    digitalWrite(pin, LOW);
    pinMode(pin, OUTPUT);
  }
  pinMode(UP_PIN, INPUT_PULLUP);
  pinMode(DOWN_PIN, INPUT_PULLUP);
  Serial.begin(115200);
}

void loop() {
  updateMotor();
  pollButtons();
  if (Serial.available()) receiveByte(Serial.read());
  const uint32_t now = millis();
  if (now - reportMs >= 100 && Serial.availableForWrite() >= 32) {
    reportMs = now;
    Serial.print("MEGA6,2,");
    Serial.print(connected ? 1 : 0);
    Serial.print(',');
    Serial.print(targetHz);
    Serial.print(',');
    Serial.print(appliedHz);
    Serial.print(',');
    Serial.println(coasting ? 1 : 0);
  }
}
