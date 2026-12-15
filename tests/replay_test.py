"""Build the host verifier and exercise the same source a player downloads."""

import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[1]
CC = os.environ.get("CC", "cc")
EXPORT = [sys.executable, "tools/export_replay.py"]
MARKER = "/*LATE_BURN_LB1*/"


def command(*args, stdin=None, code=0):
    result = subprocess.run(
        args, cwd=ROOT, capture_output=True, input=stdin, timeout=20
    )
    output = (result.stdout + result.stderr).decode()
    if result.returncode != code:
        raise AssertionError(f"{args}: got exit {result.returncode}, expected {code}\n{output}")
    return output


class ReplayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        scratch = TemporaryDirectory()
        cls.addClassCleanup(scratch.cleanup)
        cls.work = Path(scratch.name)
        cls.replay = cls.work / "replay"
        cls.run_file = cls.work / "one.lbr"
        cls.flags = [CC, "-std=c11", "-O2", "-Wall", "-Wextra", "-Werror"]
        command(*cls.flags, "src/flight.c", "src/replay.c", "-o", cls.replay)
        # An unpowered descent ends a real run without relying on any saved pilot.
        pilot = cls.work / "pilot"
        command(*cls.flags, "-Isrc", "src/flight.c", "-x", "c", "-", "-o", pilot,
                stdin=b"""
#include <stdio.h>
#include <inttypes.h>
#include "flight.h"
int main(void) {
    flight_reset(0);
    puts("LB1 0");
    for (int i = 0; i < 4500; ++i) {
        int status = flight_step(0);
        printf("0 %08" PRIx32 "\\n", flight_hash());
        if (status) return 0;
    }
    return 1;
}
""")
        cls.record = command(pilot).encode()
        cls.lines = cls.record.splitlines()

    def check_run(self, data, code=0):
        self.run_file.write_bytes(data)
        return command(self.replay, self.run_file, code=code)

    def test_host_accepts_complete_trace_with_or_without_final_lf(self):
        output = self.check_run(self.record)
        self.assertIn(f"PASS mission=0 ticks={len(self.lines) - 1} status=", output)
        self.assertIn("clock=host", output)
        self.assertIn("hash=" + self.lines[-1][2:].decode(), output)
        self.assertEqual(output, self.check_run(self.record[:-1]))

    def test_first_difference(self):
        rows = self.lines.copy()
        for i in [2, 3]:
            changed = int(rows[i][2:], 16) ^ 1
            rows[i] = f"0 {changed:08x}".encode()
        outcome = self.check_run(b"\n".join(rows), 1)
        self.assertIn("DIVERGED tick=2 expected=" + rows[2][2:].decode() +
                      " actual=" + self.lines[2][2:].decode(), outcome)

    def test_changed_input_diverges_at_the_changed_tick(self):
        rows = self.lines.copy()
        rows[10] = b"1" + rows[10][1:]
        output = self.check_run(b"\n".join(rows), 1)
        self.assertIn("DIVERGED tick=10 expected=" + rows[10][2:].decode(), output)
        self.assertIn("mask=1 ", output)

    def test_incomplete_and_trailing_ticks(self):
        self.assertIn("terminal", self.check_run(b"\n".join(self.lines[:-1]), 2))
        self.assertIn("terminal", self.check_run(self.record + self.lines[-1], 2))

    def test_bad_input_never_becomes_c_source(self):
        out = self.work / "rejected.c"
        invalid = [
            b"", b"LB1 0\n", b"LB1 3\n0 12345678", b"LB1 -1\n0 12345678",
            b"LB1 0\r\n0 12345678\r\n", b"LB1 0\n0 12345678\n\n",
            b"LB1 0\n8 12345678", b"LB1 0\n0 1234567F",
            b"LB1 0\n0\t12345678", b"LB1 0\n0 1234567",
            b"LB1 0\n0 12345678\x00", b"LB1 0\n0 1234567\xff",
            b'LB1 0\n0 "x";/**/', b"LB1 0\n" + b"1 12345678\n" * 4501,
        ]
        for data in invalid:
            with self.subTest(sample=data[:32]):
                self.check_run(data, 2)
                command(*EXPORT, self.run_file, out, code=2)
                self.assertFalse(out.exists())

    def test_boundary_and_cli_errors(self):
        # Exactly 4,500 rows pass structural parsing, then fail on extra steps.
        extra = 4500 - (len(self.lines) - 1)
        if extra > 0:
            self.assertIn("terminal", self.check_run(self.record + b"0 00000000\n" * extra, 2))
        self.assertIn("usage", command(self.replay, code=2))
        self.assertIn("usage", command(self.replay, "a", "b", code=2))
        command(self.replay, self.work / "missing.lbr", code=3)

    def test_standalone_export_is_browser_template_with_same_rows(self):
        expected = self.check_run(self.record)
        template = self.work / "template.c"
        standalone = self.work / "flight.c"
        exe = self.work / "standalone"
        command(*EXPORT, "--template", template)
        command(*EXPORT, self.run_file, standalone)
        src = template.read_text()
        self.assertEqual(src.count(MARKER), 1)
        self.assertNotIn('#include "flight.h"', src)
        self.assertIn("MsgReceivePulse(", src)
        rows = "\n".join(f'"{r.decode()}",' for r in self.lines)
        self.assertEqual(standalone.read_text(), src.replace(MARKER, rows))
        command(*self.flags, standalone, "-o", exe)
        self.assertEqual(command(exe), expected)
        self.assertEqual(command(exe, self.run_file), expected)

    def test_late_burn_matches_the_first_change_in_the_codelab(self):
        rows = (ROOT / "missions/edge.lbr").read_bytes().splitlines()
        late = (ROOT / "missions/late.lbr").read_bytes().splitlines()
        self.assertIn("status=1 ", self.check_run(b"\n".join(rows)))
        self.assertIn("status=3 ", self.check_run(b"\n".join(late)))
        self.assertEqual([i for i, (a, b) in enumerate(zip(rows, late))
                          if a[:1] != b[:1]], [488])
        rows[488] = late[488][:1] + rows[488][1:]
        output = self.check_run(b"\n".join(rows), 1)
        self.assertIn("DIVERGED tick=488 expected=" + rows[488][2:].decode() +
                      " actual=" + late[488][2:].decode(), output)

    def test_reference_pilots(self):
        for mission in range(3):
            path = ROOT / "missions" / f"{mission + 1:02d}.lbr"
            with self.subTest(mission=path.name):
                output = command(self.replay, path)
                self.assertIn(f"PASS mission={mission} ", output)
                self.assertIn("status=1 ", output)


if __name__ == "__main__":
    unittest.main()
