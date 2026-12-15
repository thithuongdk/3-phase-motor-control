const uint8_t gatePins[6] = {
  8, 9, 10, 11, 12, 13
};

const uint8_t potPin = A0;

const uint32_t START_INTERVAL_US = 5000;
const uint32_t MIN_INTERVAL_US = 3500;
const uint32_t MAX_INTERVAL_US = 10000;

const uint32_t RAMP_STEP_US = 100;
const uint32_t DEAD_TIME_US = 5;

const uint8_t commutationTable[6] = {
  0b010001,
  0b100001,
  0b100010,
  0b001010,
  0b001100,
  0b010100
};

uint8_t currentStep = 0;

uint32_t currentIntervalUs = START_INTERVAL_US;
uint32_t targetIntervalUs = START_INTERVAL_US;

uint32_t previousStepTime = 0;
uint32_t previousRampTime = 0;
uint32_t previousPotTime = 0;

void allOff()
{
  for (uint8_t i = 0; i < 6; i++) {
    digitalWrite(gatePins[i], LOW);
  }
}

void applyStep(uint8_t step)
{
  uint8_t state = commutationTable[step];

  allOff();

  delayMicroseconds(DEAD_TIME_US);

  for (uint8_t i = 0; i < 6; i++) {
    if (state & (1 << (5 - i))) {
      digitalWrite(gatePins[i], HIGH);
    }
  }
}

void readPotentiometer()
{
  uint32_t now = millis();

  if (now - previousPotTime >= 20) {
    previousPotTime = now;

    int potValue = analogRead(potPin);

    targetIntervalUs = map(
      potValue,
      0, 1023,
      MAX_INTERVAL_US,
      MIN_INTERVAL_US
    );
  }
}

void updateSpeed()
{
  uint32_t now = millis();

  if (now - previousRampTime >= 5) {
    previousRampTime = now;

    if (currentIntervalUs < targetIntervalUs) {
      uint32_t diff = targetIntervalUs - currentIntervalUs;

      currentIntervalUs += min(diff, RAMP_STEP_US);
    }
    else if (currentIntervalUs > targetIntervalUs) {
      uint32_t diff = currentIntervalUs - targetIntervalUs;

      currentIntervalUs -= min(diff, RAMP_STEP_US);
    }
  }
}

void setup()
{
  for (uint8_t i = 0; i < 6; i++) {
    pinMode(gatePins[i], OUTPUT);
  }

  pinMode(potPin, INPUT);

  allOff();

  delay(1000);

  currentStep = 0;

  int potValue = analogRead(potPin);

  targetIntervalUs = map(
    potValue,
    0, 1023,
    MAX_INTERVAL_US,
    MIN_INTERVAL_US
  );

  currentIntervalUs = START_INTERVAL_US;

  applyStep(currentStep);

  previousStepTime = micros();
  previousRampTime = millis();
  previousPotTime = millis();
}

void loop()
{
  readPotentiometer();

  updateSpeed();

  uint32_t now = micros();

  if ((uint32_t)(now - previousStepTime) >= currentIntervalUs) {
    previousStepTime = now;

    currentStep++;

    if (currentStep >= 6) {
      currentStep = 0;
    }

    applyStep(currentStep);
  }
}