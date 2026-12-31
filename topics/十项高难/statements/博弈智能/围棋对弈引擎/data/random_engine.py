"""Minimal random GTP v2 engine. Run with python random_engine.py."""

import math
import os
import random
import re
import sys

from go_board import Board, KOMI


COMMANDS = ("protocol_version", "name", "version", "known_command", "list_commands",
            "quit", "boardsize", "clear_board", "komi", "play", "genmove")
ARG_COUNTS = dict(zip(COMMANDS, (0, 0, 0, 1, 0, 0, 1, 0, 1, 2, 1)))


class RandomEngine:
    def __init__(self, seed):
        self.rng = random.Random(seed)
        self.board = Board(19)
        self.komi = KOMI

    def run(self, command, args):
        if command not in COMMANDS:
            raise ValueError("unknown command")
        if len(args) != ARG_COUNTS[command]:
            raise ValueError("invalid number of arguments")
        if command == "protocol_version":
            return "2"
        if command == "name":
            return "Uniform Random"
        if command == "version":
            return "1.0"
        if command == "known_command":
            return str(args[0] in COMMANDS).lower()
        if command == "list_commands":
            return "\n".join(COMMANDS)
        if command == "boardsize":
            self.board = Board(int(args[0]))
        elif command == "clear_board":
            self.board = Board(self.board.size)
        elif command == "komi":
            value = float(args[0])
            if not math.isfinite(value):
                raise ValueError("invalid komi")
            self.komi = value
        elif command == "play":
            self.board.play(*args)
        elif command == "genmove":
            if args[0].upper() not in ("B", "BLACK", "W", "WHITE"):
                raise ValueError("invalid color")
            # Shuffling then taking the first legal choice samples uniformly, including pass.
            candidates = self.board.empty_vertices() + ["pass"]
            self.rng.shuffle(candidates)
            for vertex in candidates:
                try:
                    self.board.play(args[0], vertex)
                except ValueError:
                    continue
                return vertex
        return ""


def main():
    engine = RandomEngine(int(os.environ.get("GO_MATCH_SEED", "1")))
    for line in sys.stdin:
        line = line.partition("#")[0].replace("\t", " ")
        line = "".join(char for char in line if ord(char) >= 32 and ord(char) != 127).strip()
        if not line:
            continue
        match = re.match(r"[0-9]+", line)
        ident = match.group(0) if match else ""
        parts = line[len(ident):].split()
        command = parts[0] if parts else ""
        try:
            reply = engine.run(command, parts[1:])
            status = "="
        except ValueError as exc:
            reply = str(exc)
            status = "?"
        print(f"{status}{ident}" + (f" {reply}" if reply else "") + "\n", flush=True)
        if command == "quit" and status == "=":
            return


if __name__ == "__main__":
    main()

