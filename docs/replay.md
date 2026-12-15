# Turn a landing into a QNX 8.0 regression test

A pilot reports a crash after one late burn. Save the completed flight as an
`.lbr` recording. Each row pairs one control input with the state hash the
game observed after applying it. Use that file to find the first tick where
another build behaves differently. A correctly reproduced crash passes.

The host verifier runs as fast as the CPU allows. The QNX runner advances on
timer pulses. Both call the same [integer flight engine](../src/flight.c).
The QNX path below is for a licensed developer to build and run. The host
tests do not establish QNX compilation, target behavior or timing.

## 1. Reproduce one flight on the host

From the repository root on macOS or Linux, use a C11 compiler and Python
3.9 or later. Start with a bundled landing or substitute your recording.

```sh
mkdir -p build
cc -std=c11 -O2 src/flight.c src/replay.c -o build/replay
./build/replay missions/edge.lbr
./build/replay missions/late.lbr
```

Both recordings should pass. The pilot in `edge.lbr` lands. In `late.lbr`,
thrust starts one 20 ms tick later, and the craft hits the pad too fast.

```text
PASS mission=0 ticks=629 status=1 score=765 hash=90ae3988 clock=host
PASS mission=0 ticks=624 status=3 score=0 hash=0c580125 clock=host
```

Status codes describe the flight. They mean landed (1), off pad (2), too
fast vertically (3), too fast sideways (4), tilted (5) and out of bounds
or time (6). The process exit code describes the verification result.

## 2. Change one input without changing its expected result

The first line names the mission. Line 489 holds the input for tick 488.
At that point the first pilot burns and the second pilot waits. Give the
first pilot the second pilot's input at this tick. Keep the first pilot's
expected hashes and leave both files intact.

```sh
python3 - <<'PY'
from pathlib import Path
rows = Path("missions/edge.lbr").read_bytes().splitlines()
late = Path("missions/late.lbr").read_bytes().splitlines()
rows[488] = late[488][:1] + rows[488][1:]
Path("build/changed.lbr").write_bytes(b"\n".join(rows) + b"\n")
PY
./build/replay build/changed.lbr
```

The verifier should exit with code 1. The actual hash matches the second
pilot's recording at tick 488. The status is still flying at that instant.
The tool finds the change before either craft has reached the ground.

```text
DIVERGED tick=488 expected=52fe853b actual=bc359337 mask=0 status=0
```

A changed input that has no effect on state need not cause a divergence.

## 3. Export a self-contained test

The browser's C download includes the engine, verifier and recording.
To generate the same translation unit from a file, run the exporter.

```sh
python3 tools/export_replay.py missions/edge.lbr build/landing.c
cc -std=c11 -O2 build/landing.c -o build/landing
./build/landing
```

The result must match the first flight in step 1. With no argument, this executable replays the
embedded flight. A file argument overrides it. To test changes to the
engine, keep the original recording and build the new sources against it.
Keep the exported C file as a snapshot of the original engine.

## 4. Build for QNX 8.0 and compare on target

Start a shell configured for QNX SDP 8.0. This example targets QNX 8.0 on
x86-64 under QEMU. Use the [QNX compiler driver](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/q/qcc.html)
with `_QNX_SOURCE` so that strict C11 mode exposes QNX extensions.

```sh
qcc -Vgcc_ntox86_64 -std=c11 -D_QNX_SOURCE -O2 build/landing.c -o build/landing-qnx
```

Copy `build/landing-qnx` to an executable directory in the QNX guest using
your existing transfer method. In that directory, run the following.

```sh
chmod +x landing-qnx
./landing-qnx
```

Require `clock=qnx-pulse` and the same mission, tick count, status, score
and final hash as the first flight in step 1. A run marked `clock=host` only exercises the host
loop. On target, copying `build/changed.lbr` next to the binary and running
`./landing-qnx changed.lbr` should reproduce the first difference from step 2.
No browser, rendering library or Python interpreter runs in the guest.

### What drives the target

[The verifier](../src/replay.c) validates the entire recording before
arming a timer. The `__QNXNTO__` branch then runs these steps.

1. `lb_replay_open_clock` creates a [private channel](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/c/channelcreate.html)
   and a [side-channel connection](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/c/connectattach.html)
   within the same process. It sets up a [pulse event](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/s/sigevent.html)
   on a [monotonic timer](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/t/timer_create.html).
   [The first expiration and repeat interval](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/t/timer_settime.html)
   are both 20 milliseconds.
2. `lb_replay_wait_tick` waits in [MsgReceivePulse](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/m/msgreceivepulse.html).
   An interrupted wait retries. Unrelated pulse codes consume no input.
   Each matching pulse advances one 50 Hz simulation tick.
3. `lb_replay_check` applies one mask, hashes the resulting state and
   stops at the first mismatch. `lb_replay_close_clock` releases the
   timer, connection and channel on success or error.

[Pulses can queue](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/t/timer_getoverrun.html).
A matching replay checks the sequence of simulation states. It cannot show
that every deadline was met or measure display latency. The 32-bit hash is
a regression check and can collide. It does not authenticate a recording.

## Recording format and return codes

An LB1 file is ASCII with LF line endings and an optional final LF.
The first line is `LB1 M`, where M is 0, 1 or 2. Each of the next 1 to
4,500 lines has one digit from 0 to 7, one space and eight lowercase
hexadecimal digits. Bit 0 is thrust, bit 1 turns left and bit 2 turns right.
Each hash is computed after the corresponding tick. The final tick must be
the first terminal state.

| Exit | Meaning |
| --- | --- |
| 0 | All hashes matched through the terminal tick. |
| 1 | A state diverged. Tick numbers start at one. |
| 2 | Invalid arguments, malformed recording or invalid terminal boundary. |
| 3 | File access or a clock operation failed. |

For development, run `python3 tests/replay_test.py -v`. Regenerate the
browser template from the same engine revision as the game with
`python3 tools/export_replay.py --template build/replay-template.c`.
The browser validates each LB1 row before replacing the single
`/*LATE_BURN_LB1*/` marker with one quoted, comma-terminated ASCII row per
line. The exporter checks syntax. Replay checks the recorded hashes.
