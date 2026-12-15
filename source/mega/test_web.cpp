#include <algorithm>
#include <cassert>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <string>

constexpr int LOW = 0, HIGH = 1, OUTPUT = 1, INPUT_PULLUP = 2;
uint64_t clockUs = 0;
uint8_t gates = 0;
uint32_t micros() { return uint32_t(clockUs); }
uint32_t millis() { return uint32_t(clockUs / 1000); }
int constrain(int value, int low, int high) { return std::clamp(value, low, high); }
void delayMicroseconds(int us) {
  assert(gates == 0 && us == 5);
  clockUs += us;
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
  const int bit = 1 << (13 - pin);
  if (value) gates |= bit;
  else gates &= ~bit;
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
  setup();
  runMs(100);
  assert(Serial.tx == "MEGA6,2,0,0,0,0\r\n" && !gates);
  send("M6,SET,30");
  assert(!gates);
  send("M6,UP");
  send("M6,DOWN");
  assert(!gates && targetHz == 0);
  upState = HIGH;
  runMs(40);
  upState = LOW;
  runMs(15);
  upState = HIGH;
  runMs(40);
  assert(!gates);
  for (int i = 1; i <= 40; ++i) {
    const int expected = i <= 10 ? i * 5 : i <= 30 ? 100 - i * 5 : i * 5 - 200;
    pressButton(i <= 10 || i > 30 ? upState : downState);
    assert(!connected && targetHz == expected && appliedHz == expected);
    if (abs(expected) == 50) {
      pressButton(expected > 0 ? upState : downState);
      assert(targetHz == expected);
    }
    if (!expected) {
      assert(!gates && coasting);
      pressButton(downState);
      assert(!gates && !targetHz);
      runMs(1001);
    }
  }
  upState = LOW;
  runMs(1500);
  assert(targetHz == 5 && !connected);
  downState = LOW;
  runMs(40);
  assert(!targetHz && !gates);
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
  assert(!targetHz && !gates);
  runMs(1001);
  constexpr int masks[] = {17, 33, 34, 10, 12, 20};
  for (int hz = -50; hz <= 50; ++hz) {
    send("M6,OPEN\r");
    send("M6,SET," + std::to_string(hz));
    if (!hz) {
      assert(!gates);
      continue;
    }
    assert(gates == masks[0]);
    runMs(200);
    assert(appliedHz == hz);
    int steps = 0;
    auto index = stepIndex;
    const auto end = clockUs + 1000000;
    while (clockUs < end) {
      if (millis() - lastPingMs >= 200) send("M6,PING");
      clockUs += 25;
      loop();
      if (stepIndex != index) {
        index = (index + (hz < 0 ? 5 : 1)) % 6;
        assert(stepIndex == index && gates == masks[index]);
        ++steps;
      }
      if (gates) assert(micros() - onUs < 10000);
    }
    assert(steps == abs(hz) * 6);
    send("M6,SET,0");
    assert(!gates && !appliedHz && coasting);
    runMs(1001);
  }
  send("M6,OPEN");
  send("M6,SET,30");
  send("M6,SET,-30");
  assert(!gates && !targetHz);
  for (int i = 0; i < 5; ++i) {
    send("M6,PING");
    send("M6,SET,-30");
    assert(!gates);
    runMs(200);
  }
  assert(!gates);
  send("M6,SET,-30");
  assert(gates && appliedHz == -30);
  send("M6,STOP");
  assert(!gates);
  runMs(1100);
  for (auto bad : {"M6,SET,51", "M6,SET,-51", "M6,SET,2x", "M6,SET,", "M6,SET,9999999999999999", "STM32"}) {
    send("M6,OPEN");
    send("M6,SET,20");
    assert(gates);
    send(bad);
    assert(!connected && !gates);
    runMs(1001);
  }
  clockUs = (uint64_t(1) << 32) * 1000 - 400000;
  send("M6,OPEN");
  send("M6,SET,50");
  runMs(749);
  assert(connected && gates);
  runMs(2);
  send("M6,PING");
  send("M6,SET,30");
  assert(!connected && !gates);
  std::cout << "PASS: up/down buttons, debounce, simultaneous press, signed 1-50 Hz, phase order, pulse limit, stop, reversal, malformed input, timeout, wrap\n";
}
