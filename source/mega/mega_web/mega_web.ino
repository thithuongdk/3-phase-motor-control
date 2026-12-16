#ifdef __AVR__
#include <util/atomic.h>
#if !defined(__AVR_ATmega2560__) || F_CPU != 16000000UL
#error "Select Arduino Mega 2560 at 16 MHz"
#endif
#endif

constexpr uint8_t gatePins[] = {8, 9, 10, 11, 12, 13};
constexpr uint8_t commutationTable[] = {
  0b010001, 0b100001, 0b100010, 0b001010, 0b001100, 0b010100
};
constexpr int levels[] = {0, 15, 30, 50, 100, 200, 500, 1000, 2000, 4000, 8000};
constexpr int MAX_LEVEL = sizeof(levels) / sizeof(levels[0]) - 1;
constexpr int MAX_HZ = levels[MAX_LEVEL];
constexpr uint32_t TIMEOUT_MS = 750;
constexpr uint32_t COAST_MS = 1000;
constexpr uint8_t DEAD_TIME_US = 5;
constexpr uint8_t UP_PIN = 2;
constexpr uint8_t DOWN_PIN = 3;

bool buttonsReleased = false;
bool connected = false;
bool coasting = false;
int targetHz = 0;
int appliedHz = 0;
uint32_t lastPingMs, stopMs, rampMs, reportMs, lastUs;
volatile uint8_t stepIndex, stride;
volatile uint16_t periodTicks, periodFraction;
volatile bool limitPulse;
uint16_t remainderTicks;
uint8_t portHSteps[6], portBSteps[6];

inline __attribute__((always_inline)) void allOff() {
  PORTH &= ~0x60;
  PORTB &= ~0xf0;
}

inline __attribute__((always_inline)) void applyStep() {
  allOff();
  const uint8_t index = stepIndex;
  __builtin_avr_delay_cycles(DEAD_TIME_US * 16);
  PORTH |= portHSteps[index];
  PORTB |= portBSteps[index];
}

// Giữ phần lẻ của chu kỳ để tránh sai số tần số khi chu kỳ không nguyên tick.
inline __attribute__((always_inline)) void scheduleStep() {
  const uint16_t old = remainderTicks;
  remainderTicks += periodFraction;
  OCR1A = periodTicks - 1 + (remainderTicks < old);
  const bool slow = limitPulse;
  const uint8_t mode = _BV(WGM12) | _BV(CS11) | (slow ? _BV(CS10) : 0);
  if (TCCR1B != mode) {
    TIFR1 = _BV(OCF1B);
    TIMSK1 = _BV(OCIE1A) | (slow ? _BV(OCIE1B) : 0);
    TCCR1B = mode;
  }
}

ISR(TIMER1_COMPA_vect) {
  scheduleStep();
  uint8_t next = stepIndex + stride;
  if (next >= 6) next -= 6;
  stepIndex = next;
  applyStep();
}

ISR(TIMER1_COMPB_vect) {
  allOff();
}

void setPeriod(int hz, bool starting) {
  const uint16_t rate = 6U * abs(hz);
  const bool slow = abs(hz) < 17;
  const uint32_t clock = F_CPU / (slow ? 64UL : 8UL);
  const uint16_t ticks = clock / rate;
  const uint16_t fraction = ((clock % rate) << 16) / rate;
  ATOMIC_BLOCK(ATOMIC_RESTORESTATE) {
    periodTicks = ticks;
    periodFraction = fraction;
    limitPulse = slow;
    if (starting) {
      stepIndex = 0;
      stride = hz > 0 ? 1 : 5;
      remainderTicks = 0;
      TCNT1 = 0;
      TIFR1 = _BV(OCF1A) | _BV(OCF1B);
      scheduleStep();
      applyStep();
    }
  }
}

void stopMotor() {
  ATOMIC_BLOCK(ATOMIC_RESTORESTATE) {
    TIMSK1 = 0;
    TCCR1B = 0;
    allOff();
  }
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
  if (hz == 0 || (appliedHz && (hz < 0) != (appliedHz < 0))) {
    stopMotor();
    return;
  }
  if (coasting || (digitalRead(UP_PIN) == LOW && digitalRead(DOWN_PIN) == LOW)) return;
  targetHz = hz;
  if (appliedHz != 0) return;

  // Không vượt mức đặt thấp khi bắt đầu chạy.
  appliedHz = constrain(hz, -33, 33);
  rampMs = millis();
  lastUs = micros();
  setPeriod(appliedHz, true);
}

int levelIndex(int magnitude) {
  for (int i = 0; i <= MAX_LEVEL; ++i) {
    if (levels[i] == magnitude) return i;
  }
  return -1;
}

void adjustFrequency(bool up) {
  if (coasting) return;
  const int index = levelIndex(abs(targetHz));
  const int current = targetHz < 0 ? -index : index;
  const int next = current + (up ? 1 : -1);
  if (abs(next) > MAX_LEVEL) return;
  setFrequency(next < 0 ? -levels[-next] : levels[next]);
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
    if (raw != 3) adjustFrequency(raw == 1);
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
  if (appliedHz != targetHz && now - rampMs >= 10) {
    rampMs = now;
    appliedHz += targetHz > appliedHz ? 1 : -1;
    setPeriod(appliedHz, false);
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
    if (connected) adjustFrequency(line[3] == 'U');
  } else if (!strcmp(line, "M6,STOP")) {
    stopMotor();
  } else if (!strncmp(line, "M6,SET,", 7)) {
    const char *digits = line + 7;
    const bool reverse = *digits == '-';
    if (reverse) ++digits;
    const size_t n = strlen(digits);
    if (n == 0 || n > 4 || strspn(digits, "0123456789") != n) {
      disconnectWeb();
      return;
    }
    const int hz = atoi(digits);
    if (levelIndex(hz) < 0) disconnectWeb();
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
  for (uint8_t i = 0; i < 6; ++i) {
    const uint8_t mask = commutationTable[i];
    portHSteps[i] = (mask & 32) | ((mask & 16) << 2);
    portBSteps[i] = ((mask & 8) << 1) | ((mask & 4) << 3)
                  | ((mask & 2) << 5) | ((mask & 1) << 7);
  }
  TCCR1A = TCCR1B = TIMSK1 = 0;
  OCR1B = 2500;  // 10 ms với prescaler 64 khi chu kỳ bước dài hơn giới hạn bật.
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
    Serial.print("MEGA6,4,");
    Serial.print(connected ? 1 : 0);
    Serial.print(',');
    Serial.print(targetHz);
    Serial.print(',');
    Serial.print(appliedHz);
    Serial.print(',');
    Serial.println(coasting ? 1 : 0);
  }
}
