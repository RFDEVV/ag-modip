// ESP32-S3 hardware aimbot - USB HID mouse bridge.
//
// Host streams 5-byte packets over Serial (USB CDC or UART0):
//   [0xAA][dx int8][dy int8][btn u8][0x55]
//   btn: bit0 left, bit1 right, bit2 middle
//
// Safety:
//   - failsafe releases all buttons if no packet for FAILSAFE_MS
//   - invalid framing resyncs on next 0xAA
//   - no packet ever moves the cursor without a valid END byte
//
// The S3 enumerates as a genuine USB HID mouse, so the game sees
// real hardware input - no injection, no hooks, no memory reads.

#include <Arduino.h>
#include "USB.h"
#include "USBHIDMouse.h"

USBHIDMouse Mouse;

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
        if (lastBtn & (1u << i)) Mouse.release(MOUSE_BTNS[i]);
    }
    lastBtn = 0;
}

static void applyButtons(uint8_t btn) {
    if (btn == lastBtn) return;
    for (uint8_t i = 0; i < 4; ++i) {
        uint8_t bit = 1u << i;
        if ((btn & bit) != (lastBtn & bit)) {
            if (btn & bit) Mouse.press(MOUSE_BTNS[i]);
            else           Mouse.release(MOUSE_BTNS[i]);
        }
    }
    lastBtn = btn;
}

void setup() {
    Serial.begin(115200);
    Mouse.begin();
    USB.begin();
    lastPacket = millis();
}

void loop() {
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
                if (dx || dy) Mouse.move(dx, dy);
                applyButtons(buf[3]);
                lastPacket = millis();
            }
            idx = 0;
        }
    }
}
