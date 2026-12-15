# Late Burn

**[Play on the Moon](https://letstakeabreak.github.io/late-burn/)** | **[Replay a failure on QNX 8.0](docs/replay.md)** | [Flight rules](docs/physics.md)

A lunar landing arcade that turns a flight into a standalone C regression test for QNX 8.0. The game and export lab run in the browser. The target needs only the compiled test.

[![The LB-07 lander on its pad in the game](docs/landing.jpg)](https://letstakeabreak.github.io/late-burn/)

## Try it in a minute

1. Start **Tranquility**. Coast until **Burn now**, hold **Space** and release at **Cut thrust**. Use **A** and **D** to tilt on later missions. Touch controls work too. The first mission slows the presentation around the braking window.
2. Open **Flight lab**. Switch between **On time** and **20 ms late**. Hit **Watch replay**, pause and drag the timeline. Tick 488 is the first different input.
3. Pick **Your flight** or either example. Open **Export a QNX 8.0 test** and choose **Save C test**. **Save record** stores the smaller `.lbr` input and hash file for comparisons against a new engine build.

| Tranquility example | First thrust | Contact speed | Limit | Result |
| --- | ---: | ---: | ---: | --- |
| [On time](missions/edge.lbr) | 488 | 4.254 m/s | 4.5 m/s | Landed |
| [20 ms late](missions/late.lbr) | 489 | 4.879 m/s | 4.5 m/s | Hard landing |

Both recordings pass verification. Each replay reproduces the original outcome. The 20 ms interval is simulation time.

## Build on the host

Use macOS or Linux with Node.js 20+, npm, Make, Python 3.9+ and a C11 compiler. The bundled WebAssembly and model are ready to use.

```sh
npm ci
make
make test
```

Open `dist/index.html` in a browser with WebGL 2. The file works offline and makes no network requests. The game stores the latest flight, best scores and sound preference in local browser storage where available. To try the verifier without Node or a browser, follow the [C-only walkthrough](docs/replay.md).

## Run the downloaded test

In the directory containing the downloaded `late-burn.c`, use a host compiler.

```sh
cc -std=c11 -O2 late-burn.c -o replay-host
./replay-host
```

For a **QNX 8.0 x86_64 QEMU guest**, configure a licensed QNX SDP 8.0 shell and cross-compile the same file with qcc.

```sh
qcc -Vgcc_ntox86_64 -std=c11 -D_QNX_SOURCE -O2 late-burn.c -o replay-qnx
```

Copy `replay-qnx` into an executable directory in the guest. Run `chmod +x replay-qnx` then `./replay-qnx`. Compare the mission, tick count, status, score and final hash with the host. The [codelab](docs/replay.md) includes a deliberate mismatch and a separate-file workflow.

```text
                      LB1 recording
WebAssembly flight    input + state hash per tick
         |                        |
         +--------- C export -----+
                      |
             +--------+----------+
             |                   |
        Host C loop      QNX 8.0 timer pulses
             |                   |
             +---- flight_step --+
                      |
           Match or first divergence
```

The [QNX branch](src/replay.c) creates a private channel and a side connection. A monotonic timer sends a pulse every 20 ms. Each matching `MsgReceivePulse` result advances the [integer flight engine](src/flight.c) once. The verifier reports the first divergent tick and releases the timer, connection and channel.

**Test boundary.** Development and testing ran on macOS with Apple Clang 21, Node.js 26 and Python 3.9. The host tools, browser exports and five native/WebAssembly recordings were exercised. The QNX branch is supplied for cross-compilation. This submission has no qcc build, guest execution or measured QNX timing result. A host run prints `clock=host`.

## Rebuild the original assets

- Run `make wasm WASM_CC=clang` with LLVM's wasm32 backend and wasm-ld on PATH after changing the engine. Run `npm run build` again to refresh the embedded engine and C template.
- Run `blender --factory-startup -b --python-exit-code 1 -P art/lander.py -- --out build/art` with Blender 5.1.1. Copy `build/art/lander.glb` to `public/lander.glb` before rebuilding the game. The script also saves an editable Blender scene with the original vehicle and packed texture maps.
- [Terrain](docs/terrain.md), Earth, pad markings and dust are generated locally. The landscape is fictional. The arcade simulation uses a flat contact plane. This is a game and testing example, with no connection to real flight systems.

## Credits and license

The entrant chose the lunar arcade, the vehicle direction and the visual quality goals. OpenAI Codex assisted with implementation, procedural modeling, tests and documentation. Original code and assets are available under the [MIT License](LICENSE). Three.js and the bundled typefaces retain their own [licenses](THIRD_PARTY.md). No proprietary SDK, game assets, photographs or soundtrack are included.
