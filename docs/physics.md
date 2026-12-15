# Flying Late Burn

Fly over the centre of the pad. Thrust slows the fall. Hold left or right to
tilt the top of the ship in that direction, then thrust to change the sideways
velocity. Release the steering control to level the ship. The sideways motion
continues until you counter it. Holding both steering controls also levels the
ship.

Each pad is 50 m across. With the 16 m foot span, the centre of the landing
gear must be within 17 m of the centre of the pad on either side. At contact
the game also checks descent speed, sideways speed and tilt. The limits below
are inclusive.

| Flight | Start x, altitude (m) | Start vx, vy (m/s) | Full-power fuel (s) | Descent limit (m/s) | Drift limit (m/s) | Tilt limit |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | 0, 150 | 0, -4 | 15 | 4.5 | 3 | 10° |
| 02 | -52, 182 | 4.9, -6.5 | 11.2 | 3 | 2 | 7° |
| 03 | 44, 194 | -7, -9 | 9.6 | 2.2 | 1 | 5° |

## Try a reference flight

These are scripted examples produced by [the native pilot](../tests/flight_records.c).
Times are elapsed game seconds. The same inputs work in the browser. A small
early burn gives you room for a final tap. Burning late leaves little margin.

- [01](../missions/01.lbr). Coast until about 37 m. Hold thrust at 9.60 s,
  release at 13.10 s as descent slows below 1 m/s and coast the last 2 m.
- [02](../missions/02.lbr). At 47 m, hold thrust and left together. Release
  left at 17 m to level out. Cut thrust when the downward speed is close to
  zero. The reference input changes at 9.50, 11.20 and 13.60 s.
- [03](../missions/03.lbr). Hold right and thrust from 3 to 5 s, then coast.
  At 14.50 s, hold right and thrust again. Release right at 15.20 s and
  release thrust at 18 s. The first burn counters the initial drift.

| Record | First thrust tick | Touchdown tick | Descent (m/s) | Outcome | Score |
| --- | ---: | ---: | ---: | --- | ---: |
| 01 | 481 | 732 | 2.507 | Landed | 843 |
| 02 | 476 | 733 | 1.620 | Landed | 821 |
| 03 | 151 | 916 | 0.304 | Landed | 773 |
| [edge](../missions/edge.lbr) | 488 | 629 | 4.254 | Landed | 765 |
| [late](../missions/late.lbr) | 489 | 624 | 4.879 | Hard landing | 0 |

The last two flights both start in mission 0 and burn until contact. Moving
the first thrust input one tick later crosses the 4.5 m/s limit. A verifier
can accept both records. Reproducing a hard landing is a successful replay.
These are outcomes in game time. They measure no operating system performance.

## What each tick does

[flight.c](../src/flight.c) advances exactly 20 ms per call. The game uses
a constant lunar gravity of 1.62 m/s² and up to 7.20 m/s² of thrust. Power
changes by 25 percentage points per tick, so the engine needs 80 ms to reach
full power from idle. A damped controller targets 24° in either direction and
turns at most 1° per tick. Rotation uses no main-engine fuel. No air drag or
random force acts on the ship.

Velocities use integers in micrometres per second. Positions use hundredths
of a micrometre, so adding the old and new velocities integrates position
under constant acceleration for exactly one tick. A fifth-order sine and a
sixth-order cosine resolve thrust into components. At ground contact the
engine linearly interpolates the position and speed over the crossing tick.
This arcade model uses a flat contact plane and a fixed foot span. Surface
detail, leg deployment and dust are visual. Propellant use does not change
acceleration.

Successful landings start at 1,000 points. Distance from the centre, descent,
drift, tilt and fuel used cost up to 240, 220, 140, 100 and 150 points
respectively. Each penalty is proportional to its limit and rounds down.
Other outcomes score zero. The flight ends outside ±260 m, above 350 m
or at 4,500 ticks. Fuel exhaustion alone does not end it.

## Integration

Call `flight_reset(mission)` with a zero-based mission index before stepping.
Out-of-range mission IDs default to 0. `flight_step(mask)` accepts thrust
bit 1, left bit 2 and right bit 4. A mask outside 0 to 7 returns -1 without
advancing an active flight. Every terminal call returns the original status
and leaves the state unchanged. Pausing means making no calls. Tick 1 is the
state after the first input.

`flight_get(field)` uses the [field order in flight.h](../src/flight.h).
Position and velocity use millimetres and millimetres per second, positive
right and up. Tilt uses millidegrees, positive right. Fuel and throttle use
parts per thousand. Field 14 is the estimated stopping distance in millimetres
assuming immediate upright thrust, including the engine ramp and ignoring the
remaining fuel. It is not a guarantee. The field returns zero on ascent.
Unknown fields return -1.

Statuses in order are 0 flying, 1 landed, 2 missed pad, 3 fast descent,
4 sideways drift, 5 tilted, 6 out of bounds or time. At touchdown, if several
limits fail, the game reports the first of 2 through 5.

`flight_hash()` mixes the numeric words of the state, including angular
rate and the low and high halves of each position. It has no dependency on
native byte order, struct padding, clocks or rendering. This 32-bit checksum
detects replay drift. It provides no authentication or collision guarantee.

## Reproduce the checks

Run from the repository root with a C11 compiler, Node.js and a Clang build
that includes the WebAssembly backend and wasm-ld. Set WASM_CC if the default
clang targets only the host.

```sh
mkdir -p build
cc -std=c11 -O2 -Wall -Wextra -Werror -pedantic -I src src/flight.c tests/flight_core.c -o build/flight_core
./build/flight_core
cc -std=c11 -O2 -Wall -Wextra -Werror -pedantic -I src src/flight.c tests/flight_records.c -o build/flight_records
for name in 01 02 03 edge late; do
  ./build/flight_records "$name" | cmp - "missions/$name.lbr" || exit 1
done
"${WASM_CC:-clang}" --target=wasm32 -std=c11 -Oz -nostdlib -Wl,--no-entry \
  -Wl,--export=flight_reset -Wl,--export=flight_step -Wl,--export=flight_get \
  -Wl,--export=flight_hash src/flight.c -o build/flight.wasm
node tests/flight_wasm.mjs build/flight.wasm
```

The native tests cover gravity, opposite inputs, engine cutoff, every outcome,
post-contact immutability and 180 seeded flights. The WebAssembly check
compares all 3,634 reference ticks to the native records. These checks run
on the host. The QNX pulse path has its own [replay procedure](replay.md).
