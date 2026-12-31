"""Integer angular constraints and weighted, signed torque equilibrium.

No dimensional tolerances are used to decide a degree of freedom. For a
mesh, dividing a row by its common pitch factor leaves integer tooth counts.
The factor must be put back before balancing forces or computing losses.
"""

from __future__ import annotations

from dataclasses import dataclass
from fractions import Fraction
from math import gcd, lcm, tau


@dataclass(frozen=True)
class Relation:
    key: str
    # Body and integer coefficient. A body may occur in multiple terms.
    # The housing has no column in the matrix.
    terms: tuple[tuple[str, int], ...]
    pitch_m: float | None = None

    @property
    def scale(self):
        return 1.0 if self.pitch_m is None else self.pitch_m


def _primitive(row):
    divisor = gcd(*row.values())
    if divisor > 1:
        return {j: value // divisor for j, value in row.items()}
    return row


def _add(pivots, row, n):
    """Insert a sparse row by integer elimination. Existing rows are immutable.

    Columns >= n are right hand sides. Return False for inconsistency.
    """
    while row:
        j = min(row)
        if j >= n:
            return False
        if j not in pivots:
            pivots[j] = _primitive(row)
            break
        other = pivots[j]
        g = gcd(row[j], other[j])
        u, v = other[j] // g, row[j] // g
        nxt = {k: z * u for k, z in row.items()}
        for k, z in other.items():
            nxt[k] = nxt.get(k, 0) - z * v
            if not nxt[k]:
                del nxt[k]
        row = _primitive(nxt)
    return True


def _solve(pivots, rhs):
    n = len(pivots)
    x = [Fraction()] * n
    for i in range(n - 1, -1, -1):
        row = pivots[i]
        x[i] = (
            Fraction(row.get(rhs, 0))
            - sum(z * x[j] for j, z in row.items() if i < j < n)
        ) / row[i]
    return x


class Space:
    """Echelon form of the homogeneous constraints in a given shift state."""

    def __init__(self, columns, base, rows=()):
        self.base = base
        self.index = {name: i for i, name in enumerate(columns)}
        self.n = len(self.index)
        self.pivots = {}
        self.rows = []
        for row in rows:
            self.add(row)

    def branch(self, extra=()):
        result = Space(self.index, self.base)
        result.pivots = self.pivots.copy()
        result.rows = self.rows.copy()
        for row in extra:
            result.add(row)
        return result

    def add(self, relation):
        row = {}
        for body, value in relation.terms:
            if body != self.base:
                i = self.index[body]
                row[i] = row.get(i, 0) + value
        row = {i: v for i, v in row.items() if v}
        _add(self.pivots, row, self.n)
        self.rows.append((relation, row))

    @property
    def dof(self):
        return self.n - len(self.pivots)

    def projection(self, *ends):
        """Dimension of the projection on the given shaft coordinates."""
        copy = self.pivots.copy()
        for name in ends:
            _add(copy, {self.index[name]: 1}, self.n)
        return len(copy) - len(self.pivots)

    def drive(self, *ends):
        """Return the unique unit response to each independently driven axis.

        Solve all prescribed unit responses at once, holding the other
        prescribed axes stationary. A jam and a free internal mode both fail.
        """
        if len(ends) != self.dof:
            return None
        p = self.pivots.copy()
        for i, name in enumerate(ends):
            if not _add(p, {self.index[name]: 1, self.n + i: 1}, self.n):
                return None
        if len(p) != self.n:
            return None
        out = []
        for rhs in range(self.n, self.n + len(ends)):
            x = _solve(p, rhs)
            speeds = {name: x[i] for name, i in self.index.items()}
            speeds[self.base] = Fraction()
            out.append(speeds)
        return out

    def balance(self, input_body, output_body, ratio, torque):
        """Return signed tangential forces and clutch torques, or raise.

        Solve B y = -t with minimal ||y||, B = C.T diag(w). Select an
        independent row basis R of B using the integer speed pivots. Then
        y = B_R.T (B_R B_R.T)^-1 (-t_R). Integer elimination on this Gram
        matrix avoids both a hidden rank cutoff and a near-zero torque rule.
        The observed pitches enter with their full binary precision.
        """
        rhs = [Fraction()] * self.n
        rhs[self.index[input_body]] -= Fraction(torque)
        rhs[self.index[output_body]] += Fraction(ratio) * Fraction(torque)
        denom = lcm(*(x.denominator for x in rhs))
        normalized = [
            Fraction(1, 10) if rel.pitch_m is None else Fraction(rel.pitch_m)
            for rel, _ in self.rows
        ]
        length = lcm(*(x.denominator for x in normalized))
        factors = [int(s * length) for s in normalized]
        sel = {i: j for j, i in enumerate(sorted(self.pivots))}
        rank = len(sel)
        gram = [{rank: int(rhs[i] * denom)} for i in sel]
        for factor, (_, row) in zip(factors, self.rows):
            terms = [(sel[i], v * factor) for i, v in row.items() if i in sel]
            for i, a in terms:
                for j, b in terms:
                    gram[i][j] = gram[i].get(j, 0) + a * b
        pivots = {}
        for row in gram:
            _add(pivots, {k: v for k, v in row.items() if v}, rank)
        if len(pivots) != rank:
            raise ValueError("singular dimensional torque balance")
        u = _solve(pivots, rank)
        mesh, elements = {}, {}
        for factor, (rel, row) in zip(factors, self.rows):
            value = sum(z * u[sel[i]] for i, z in row.items() if i in sel)
            y = value * Fraction(factor * length, denom)
            for i, z in row.items():
                rhs[i] -= y * Fraction(factor * z, length)
            if rel.pitch_m is None:
                elements[rel.key] = float(y / 10)
            else:
                mesh[rel.key] = float(y)
        if any(rhs):
            raise ValueError("no verified torque equilibrium")
        return mesh, elements, 0.0


def span(speeds, *, turns=None):
    """One relative turn of the slowest pair, before any float conversion."""
    values = sorted(set(speeds.values()))
    gap = min((b - a for a, b in zip(values, values[1:])), default=Fraction(1))
    if turns is not None:
        turns.update((body, rate / gap) for body, rate in speeds.items())
    return tau * float(1 / gap)
