#include <algorithm>
#include <cassert>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <string>

constexpr int LOW = 0, HIGH = 1, OUTPUT = 1;
uint64_t clockUs = 0;
uint8_t gates = 0;
uint32_t micros() { return uint32_t(clockUs); }
uint32_t millis() { return uint32_t(clockUs / 1000); }
int constrain(int value, int low, int high) { return std::clamp(value, low, high); }
void delayMicroseconds(int us) {
  assert(gates == 0 && us == 5);
  clockUs += us;
}
void pinMode(int pin, int mode) { assert(pin >= 8 && pin <= 13 && mode == OUTPUT); }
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

int main() {
  setup();
  runMs(100);
  assert(Serial.tx == "MEGA6,1,0,0,0,0\r\n" && !gates);
  send("M6,SET,30");
  assert(!gates);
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
  std::cout << "PASS: signed 1-50 Hz, phase order, pulse limit, stop, reversal, malformed input, timeout, wrap\n";
}
