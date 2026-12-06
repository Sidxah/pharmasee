"""Command line of pipeline 1: `python -m navkb <command>` (run through `bun run kb:*`).

Commands are imported lazily so that each step can run on its own.
"""

from __future__ import annotations

import sys

COMMANDS = {
    "extract": ("navkb.extract_pdf", "PDF pages -> pipeline/build/text/<docId>/pNNN.txt + index.json"),
    "excel": ("navkb.excel", "cantonal table + sources metadata -> pipeline/build/excel.json"),
    "conflicts": ("navkb.conflicts", "conflict detection -> pipeline/build/conflicts.json"),
    "validate": ("navkb.validate", "validate the candidate knowledge base (exit code 1 on error)"),
    "build": ("navkb.build", "extract + excel + conflicts + validate + write knowledge.json"),
    "update": ("navkb.update", "new source version -> pipeline/updates/<date>-<doc>/ proposal (T24)"),
    "apply": ("navkb.update:apply_main", "apply a proposal to knowledge.json (a human only, --by <name>)"),
    "watch": ("navkb.watch", "fetch the official URLs, propose an update on a change, notify (T31)"),
    "agent": ("navkb.agent", "check the source files against knowledge.json (sha256); --serve for the app button"),
    "candidate": ("navkb.update:candidate_main", "internal: build a candidate knowledge base to a file"),
}


def main(argv: list[str]) -> int:
    if len(argv) < 1 or argv[0] not in COMMANDS:
        print("usage: python -m navkb <command>\n")
        for name, (_, help_text) in COMMANDS.items():
            print(f"  {name:<10} {help_text}")
        return 2
    module_name, _ = COMMANDS[argv[0]]
    module_name, _, entry = module_name.partition(":")
    entry = entry or "main"
    try:
        module = __import__(module_name, fromlist=[entry])
    except ModuleNotFoundError as error:
        if error.name == module_name:
            print(f"navkb: command '{argv[0]}' is not implemented yet ({module_name})")
            return 2
        raise
    return int(getattr(module, entry)(argv[1:]) or 0)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
