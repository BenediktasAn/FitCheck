# FitCheck sensor firmware

Arduino Uno or Nano with an HC-SR04 ultrasonic distance sensor. The board measures the distance to the user five times per second and prints it over USB serial at 9600 baud. The FitCheck web app reads it in the browser through the Web Serial API (desktop Chrome or Edge).

## Wiring

| HC-SR04 | Arduino |
|---------|---------|
| VCC     | 5V      |
| GND     | GND     |
| TRIG    | D3      |
| ECHO    | D2      |

Mount the sensor on top of the monitor, centred and pointing at the user's chest or face. Keep it level so it does not pick up the desk.

## Upload

1. Open `fitcheck_sensor/fitcheck_sensor.ino` in the Arduino IDE.
2. Select the board (Arduino Uno or Nano) and the port.
3. Upload.
4. Open the Serial Monitor at 9600 baud. You should see `FITCHECK:READY` followed by lines like `D:54.2`. Close the Serial Monitor before connecting from the browser, because only one program can use the port.

On Linux your user may need to be in the `uucp` group (Arch) or `dialout` group (Debian/Ubuntu) to access the serial port.

## Output protocol

| Line             | Meaning                                        |
|------------------|------------------------------------------------|
| `FITCHECK:READY` | Board started                                  |
| `D:<cm>`         | Median of three readings, in centimetres        |
| `D:-1`           | Nothing in range (no echo or outside 2–400 cm)  |

The web app also accepts the simpler format `54.23 cm` (or just `54.23`), with `error` meaning no reading, so any sketch that prints one distance per line at 9600 baud works.

The on-board LED is lit while something is in range.

## Bench test

Place a flat object at 30, 50 and 70 cm from the sensor and compare the readings with a tape measure. The HC-SR04 is typically accurate to about ±1 cm in this range. The VL53L0X time-of-flight sensor is a more precise alternative if a soft chair back absorbs the ultrasonic echo.
