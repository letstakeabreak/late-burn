# Use LLVM clang with wasm-ld on PATH. The checked-in bytecode also works offline.
WASM_CC ?= clang
CC ?= cc
PYTHON ?= python3
CFLAGS ?= -std=c11 -Wall -Wextra -Werror -O2 -I src
ENGINE := src/flight.c src/flight.h
WASM_FLAGS := --target=wasm32 -std=c11 -Oz -nostdlib -Wl,--no-entry -Wl,--strip-all \
  -Wl,--export=flight_reset -Wl,--export=flight_step -Wl,--export=flight_get -Wl,--export=flight_hash
.PHONY: all web wasm test qnx
all: web build/replay
web:
	npm run build
wasm:
	$(WASM_CC) $(WASM_FLAGS) src/flight.c -o public/flight.wasm
build:
	mkdir -p build
build/replay: $(ENGINE) src/replay.c | build
	$(CC) $(CFLAGS) src/flight.c src/replay.c -o $@
build/core: $(ENGINE) tests/flight_core.c | build
	$(CC) $(CFLAGS) src/flight.c tests/flight_core.c -o $@
build/records: $(ENGINE) tests/flight_records.c | build
	$(CC) $(CFLAGS) src/flight.c tests/flight_records.c -o $@
test: build/replay build/core build/records
	./build/core
	@set -e; for name in 01 02 03 edge late; do ./build/records $$name | cmp - missions/$$name.lbr; ./build/replay missions/$$name.lbr; done
	$(PYTHON) tests/replay_test.py -v
	node tests/flight_wasm.mjs public/flight.wasm
	node tests/guidance.mjs
qnx: | build
	qcc -Vgcc_ntox86_64 -D_QNX_SOURCE -std=c11 -O2 -I src src/flight.c src/replay.c -o build/replay-qnx
