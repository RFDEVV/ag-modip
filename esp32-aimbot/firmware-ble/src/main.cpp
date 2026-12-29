// ESP32 (classic) hardware aimbot - Bluetooth LE HID mouse.
//
// Classic ESP32 has no USB OTG, so HID goes over BLE.
// The board pairs to the PC/emulator as a "Bluetooth LE Mouse".
//
// Host streams 5-byte packets over Serial:
//   [0xAA][dx int8][dy int8][btn u8][0x55]
//   btn: bit0 left, bit1 right, bit2 middle
//
// Safety:
//   - serial drained while disconnected (no stale moves)
//   - failsafe releases all buttons if no packet for FAILSAFE_MS
//   - invalid framing resyncs on next 0xAA

#include <Arduino.h>
#include <BleMouse.h>

BleMouse bleMouse("FF_Aim", "Espressif", 100);

static constexpr uint8_t HDR = 0xAA;
static constexpr uint8_t END = 0x55;
static constexpr uint32_t FAILSAFE_MS = 500;

static uint8_t buf[4];
static uint8_t idx = 0;
static uint8_t lastBtn = 0;
static uint32_t lastPacket = 0;

static constexpr uint8_t MOUSE_BACK = 0x08;
static const uint8_t MOUSE_BTNS[4] = { MOUSE_LEFT, MOUSE_RIGHT, MOUSE_MIDDLE, MOUSE_BACK };

static void releaseAll() {
    if (lastBtn == 0) return;
    for (uint8_t i = 0; i < 4; ++i) {
        if (lastBtn & (1u << i)) bleMouse.release(MOUSE_BTNS[i]);
    }
    lastBtn = 0;
}

static void applyButtons(uint8_t btn) {
    if (btn == lastBtn) return;
    for (uint8_t i = 0; i < 4; ++i) {
        uint8_t bit = 1u << i;
        if ((btn & bit) != (lastBtn & bit)) {
            if (btn & bit) bleMouse.press(MOUSE_BTNS[i]);
            else           bleMouse.release(MOUSE_BTNS[i]);
        }
    }
    lastBtn = btn;
}

void setup() {
    Serial.begin(115200);
    bleMouse.begin();
    lastPacket = millis();
}

void loop() {
    if (!bleMouse.isConnected()) {
        while (Serial.available() > 0) Serial.read();
        releaseAll();
        idx = 0;
        lastPacket = millis();
        return;
    }

    if ((uint32_t)(millis() - lastPacket) > FAILSAFE_MS) {
        releaseAll();
        lastPacket = millis();
    }

    while (Serial.available() > 0) {
        uint8_t b = (uint8_t)Serial.read();

        if (idx == 0) {
            if (b == HDR) buf[idx++] = b;
        } else if (idx < 3) {
            buf[idx++] = b;
        } else if (idx == 3) {
            buf[idx++] = b;
        } else {
            if (b == END) {
                int8_t dx = (int8_t)buf[1];
                int8_t dy = (int8_t)buf[2];
                if (dx || dy) bleMouse.move(dx, dy);
                applyButtons(buf[3]);
                lastPacket = millis();
            }
            idx = 0;
        }
    }
}
