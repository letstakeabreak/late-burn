// Pass the browser's actual Wasm build. No browser APIs or packages required.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

if (process.argv.length !== 3) {
    throw new Error("Usage: node tests/flight_wasm.mjs path/to/flight.wasm");
}
const module = new WebAssembly.Module(readFileSync(process.argv[2]));
assert.deepEqual(WebAssembly.Module.imports(module), []);
const { flight_reset, flight_step, flight_get, flight_hash } =
    new WebAssembly.Instance(module).exports;
let total = 0;

for (const [name, status, score] of [
    ["01", 1, 843], ["02", 1, 821], ["03", 1, 773],
    ["edge", 1, 765], ["late", 3, 0]
]) {
    const url = new URL(`../missions/${name}.lbr`, import.meta.url);
    const [header, ...rows] = readFileSync(url, "ascii").trimEnd().split("\n");
    assert.match(header, /^LB1 [0-2]$/);
    flight_reset(Number(header.at(-1)));
    assert.equal(flight_get(0), 0);
    for (const [i, row] of rows.entries()) {
        assert.match(row, /^[0-7] [0-9a-f]{8}$/);
        const input = Number(row[0]);
        const expected = parseInt(row.slice(2), 16);
        assert.equal(flight_step(input), i + 1 === rows.length ? status : 0);
        assert.equal(flight_get(0), i + 1);
        assert.equal(flight_hash() >>> 0, expected, `${name} tick ${i + 1}`);
    }
    assert.equal(flight_get(8), score);
    total += rows.length;
}
console.log(`All ${total} native flight ticks matched WebAssembly`);
