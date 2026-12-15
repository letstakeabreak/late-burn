"""Embed an LB1 recording and its C engine in a standalone regression test."""

import argparse
from pathlib import Path
import re

SRC = Path(__file__).resolve().parents[1] / "src"
MARKER = "/*LATE_BURN_LB1*/"
MAX_TICKS = 4500


def build_template():
    parts = ["/* Late Burn | C11 host verifier and QNX 8.0 pulse replay */"]
    for name in ("flight.h", "flight.c", "replay.c"):
        source = (SRC / name).read_text(encoding="utf-8")
        if name.endswith(".c"):
            source, count = re.subn(
                r'^#include "flight\.h"$', "", source, flags=re.MULTILINE
            )
            if count != 1:
                raise ValueError(f"{name}: expected one local flight.h include")
        parts.append(f"/* src/{name} */\n{source.rstrip()}")
    source = "\n\n".join(parts) + "\n"
    if source.count(MARKER) != 1:
        raise ValueError("replay template needs exactly one LB1 marker")
    return source


def checked_rows(path):
    limit = 6 + MAX_TICKS * 11
    with path.open("rb") as stream:
        data = stream.read(limit + 1)
    if len(data) > limit:
        raise ValueError("recording exceeds 4500 ticks")
    rows = data.removesuffix(b"\n").split(b"\n")
    if not re.fullmatch(rb"LB1 [0-2]", rows[0]):
        raise ValueError("line 1: expected LB1 and mission 0, 1 or 2")
    if not 1 <= len(rows) - 1 <= MAX_TICKS:
        raise ValueError("expected 1 to 4500 ticks")
    for line, row in enumerate(rows[1:], 2):
        if not re.fullmatch(rb"[0-7] [0-9a-f]{8}", row):
            raise ValueError(f"line {line}: expected mask and lowercase hash")
    # The strict ASCII grammar excludes quotes, escapes and C directives.
    return "\n".join('"' + row.decode("ascii") + '",' for row in rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--template", type=Path, metavar="FILE",
                        help="only write the C template for browser exports")
    parser.add_argument("recording", type=Path, nargs="?")
    parser.add_argument("output", type=Path, nargs="?")
    args = parser.parse_args()
    if args.template:
        if args.recording or args.output:
            parser.error("--template takes only the template destination")
    elif not args.recording or not args.output:
        parser.error("give a recording.lbr and output.c, or --template FILE")
    try:
        source = build_template()
        if args.template:
            destination = args.template
        else:
            if args.recording.resolve() == args.output.resolve():
                parser.error("use a separate output file for the C source")
            source = source.replace(MARKER, checked_rows(args.recording))
            destination = args.output
        destination.write_bytes(source.encode("utf-8"))
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
