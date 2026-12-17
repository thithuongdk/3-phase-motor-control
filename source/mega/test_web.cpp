#include <algorithm>
#include <cassert>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <string>

constexpr int LOW = 0, HIGH = 1, OUTPUT = 1, INPUT_PULLUP = 2;
uint64_t clockUs = 0;
#define F_CPU 16000000UL
#define _BV(bit) (1 << (bit))
#define ISR(vector) void vector()
#define ATOMIC_BLOCK(mode) if (true)
constexpr int WGM12 = 3, CS11 = 1, CS10 = 0, OCIE1A = 1, OCIE1B = 2, OCF1A = 1, OCF1B = 2;
uint8_t PORTH, PORTB, TCCR1A, TCCR1B, TIMSK1, TIFR1;
uint16_t TCNT1, OCR1A, OCR1B;
uint8_t gates() {
  return (PORTH & 32) | ((PORTH & 64) >> 2) | ((PORTB & 16) >> 1)
       | ((PORTB & 32) >> 3) | ((PORTB & 64) >> 5) | ((PORTB & 128) >> 7);
}
uint32_t micros() { return uint32_t(clockUs); }
uint32_t millis() { return uint32_t(clockUs / 1000); }
int constrain(int value, int low, int high) { return std::clamp(value, low, high); }
void __builtin_avr_delay_cycles(int cycles) {
  assert(gates() == 0 && cycles == 80);
}
int upState = LOW, downState = HIGH;
int digitalRead(int pin) {
  assert(pin == 2 || pin == 3);
  return pin == 2 ? upState : downState;
}
void pinMode(int pin, int mode) {
  if (pin == 2 || pin == 3) assert(mode == INPUT_PULLUP);
  else assert(pin >= 8 && pin <= 13 && mode == OUTPUT);
}
void digitalWrite(int pin, int value) {
  assert(pin >= 8 && pin <= 13 && value == LOW);
}
struct MockSerial {
  std::string tx;
  void begin(int baud) { assert(baud == 115200); }
  int available() { return 0; }
  int read() { return -1; }
  int availableForWrite() { return 64; }
  void print(const char *s) { tx += s; }
  void print(char c) { tx += c; }
  void print(int n) { tx += std::to_string(n); }
  void println(int n) { print(n); tx += "\r\n"; }
} Serial;

#include "mega_web/mega_web.ino"

void send(const std::string &s) {
  for (char c : s + "\n") receiveByte(c);
}

void runMs(int ms) {
  const auto end = clockUs + ms * 1000;
  while (clockUs < end) {
    clockUs += 25;
    loop();
  }
}

void pressButton(int &buttonState) {
  buttonState = LOW;
  runMs(45);
  buttonState = HIGH;
  runMs(45);
}

int main() {
  static_assert(BUTTON_STEP_HZ == 5 && MAX_HZ == 50);
  setup();
  runMs(100);
  assert(Serial.tx == "MEGA6,2,0,0,0,0\r\n" && !gates());
  send("M6,SET,30");
  assert(!gates());
  send("M6,UP");
  send("M6,DOWN");
  assert(!gates() && targetHz == 0);
  upState = HIGH;
  runMs(40);
  upState = LOW;
  runMs(15);
  upState = HIGH;
  runMs(40);
  assert(!gates());
  for (int sign : {1, -1}) {
    int &away = sign > 0 ? upState : downState;
    int &back = sign > 0 ? downState : upState;
    for (int hz = 0; hz <= MAX_HZ; hz += BUTTON_STEP_HZ) {
      if (hz) pressButton(away);
      assert(!connected && targetHz == sign * hz);
    }
    pressButton(away);
    assert(targetHz == sign * 50);
    for (int hz = MAX_HZ - BUTTON_STEP_HZ; hz >= 0; hz -= BUTTON_STEP_HZ) {
      pressButton(back);
      assert(targetHz == sign * hz);
    }
    assert(!gates() && !TIMSK1 && coasting);
    pressButton(back);
    assert(!gates() && !targetHz);
    runMs(1001);
  }
  upState = LOW;
  runMs(1500);
  assert(targetHz == 5 && !connected);
  downState = LOW;
  runMs(40);
  assert(!targetHz && !gates());
  upState = HIGH;
  runMs(1100);
  assert(!targetHz);
  downState = HIGH;
  runMs(40);
  pressButton(downState);
  assert(targetHz == -5);
  send("M6,OPEN");
  assert(coasting && !targetHz);
  for (int i=0; i<6; ++i) {
    send("M6,PING");
    runMs(200);
  }
  send("M6,UP");
  assert(targetHz == 5);
  pressButton(upState);
  assert(targetHz == 10);
  send("M6,SET,48");
  send("M6,UP");
  assert(targetHz == 50);
  send("M6,DOWN");
  assert(targetHz == 45);
  send("M6,SET,2");
  send("M6,DOWN");
  assert(!targetHz && !gates());
  runMs(1001);
  constexpr int masks[] = {17, 33, 34, 10, 12, 20};
  for (int sign : {-1, 1}) {
    for (int magnitude = 1; magnitude <= MAX_HZ; ++magnitude) {
      setPeriod(sign * magnitude, true);
      assert(gates() == masks[0]);
      const int prescaler = (TCCR1B & 7) == 3 ? 64 : 8;
      const bool slow = magnitude < 17;
      assert(bool(TIMSK1 & _BV(OCIE1B)) == slow);
      uint32_t ticks = 0;
      const int count = 6 * magnitude;
      for (int step = 1; step <= count; ++step) {
        if (slow) {
          assert(OCR1B * prescaler == 160000 && OCR1B < OCR1A);
          TIMER1_COMPB_vect();
          assert(!gates());
        }
        ticks += OCR1A + 1;
        TIMER1_COMPA_vect();
        assert(gates() == masks[(6 + sign * (step % 6)) % 6]);
      }
      const double ideal = double(F_CPU) * count / (6 * magnitude * prescaler);
      assert(std::abs(ideal - ticks) < 2);
      stopMotor();
      assert(!TIMSK1 && !TCCR1B && !gates());
    }
    send("M6,OPEN");
    send("M6,SET," + std::to_string(sign * MAX_HZ));
    assert(targetHz == sign * 50 && appliedHz == sign * 33);
    runMs(170);
    assert(appliedHz == targetHz && connected);
    send(sign > 0 ? "M6,DOWN" : "M6,UP");
    assert(targetHz == sign * 45);
    send("M6,SET," + std::to_string(-sign * MAX_HZ));
    assert(coasting && !targetHz && !gates() && !TIMSK1);
    runMs(1001);
  }
  send("M6,OPEN");
  send("M6,SET,30");
  send("M6,SET,-30");
  assert(!gates() && !targetHz);
  for (int i = 0; i < 5; ++i) {
    send("M6,PING");
    send("M6,SET,-30");
    assert(!gates());
    runMs(200);
  }
  assert(!gates());
  send("M6,SET,-30");
  assert(gates() && appliedHz == -30);
  send("M6,STOP");
  assert(!gates());
  runMs(1100);
  for (int sign : {-1, 1}) {
    send("M6,OPEN");
    for (int hz = 1; hz <= MAX_HZ; ++hz) {
      send("M6,SET," + std::to_string(sign * hz));
      assert(connected && targetHz == sign * hz);
    }
    send("M6,SET," + std::to_string(sign * 3));
    send(sign > 0 ? "M6,DOWN" : "M6,UP");
    assert(!targetHz && !appliedHz && !gates() && coasting);
    runMs(1001);
  }
  for (auto bad : {"M6,SET,51", "M6,SET,-51", "M6,SET,8000", "M6,SET,10000", "M6,SET,2x", "M6,SET,", "M6,SET,9999999999999999", "STM32"}) {
    send("M6,OPEN");
    send("M6,SET,15");
    assert(gates());
    send(bad);
    assert(!connected && !gates());
    runMs(1001);
  }
  clockUs = (uint64_t(1) << 32) * 1000 - 400000;
  send("M6,OPEN");
  send("M6,SET,50");
  runMs(749);
  assert(connected && gates());
  runMs(2);
  send("M6,PING");
  send("M6,SET,30");
  assert(!connected && !gates());
  std::cout << "PASS: up/down buttons, debounce, simultaneous press, signed 1-50 Hz, phase order, pulse limit, stop, reversal, malformed input, timeout, wrap\n";
}
