"""Rotational configuration space of measured tooth sections in the YZ plane.

An angular forbidden set can be found *without* probing a finite list of
angles or assuming that one backlash pocket exists. Each chord is split at
its closest approach to the follower's axis. For any two resulting pieces,
the common radii form one interval. The difference of the two polar angles
is monotone there: the derivative of each angle is d/(r sqrt(r²-d²)), with
d the signed perpendicular distance of its supporting line from the axis.
This expression increases strictly with d. Thus the two endpoint differences
bound the complete interval of crossing events for that pair of pieces.
"""
from __future__ import annotations

import math
import numpy as np
from shapely import STRtree, box, contains_xy, distance, linestrings
from shapely.geometry import Polygon

from common.gears import TAU, rotate_xy
from common.resolution import FIT
from .gears_profile import CHORD, EPS, Unresolved, angle, cross, dot, norm, require, wrap

NEAR = FIT
# Merge duplicate roots of the angular intersection solver, including
# split chords meeting at the same vertex. This is not contact clearance.
EVENT_EPS = 2e-12


class _Polar:
    def __init__(self, a, b):
        # Split at the foot of the perpendicular, including circular-arc
        # chords, which are not themselves of constant radius.
        d = b - a
        f = -dot(a, d) / dot(d, d)
        fix = (f > 1e-10) & (f < 1 - 1e-10)
        # Keep the source chord when a radial turning point splits an edge.
        self.chord = np.concatenate((np.arange(len(d)), np.flatnonzero(fix)))
        if fix.any():
            m = a[fix] + d[fix] * f[fix, None]
            a = np.vstack((a, m))
            b = np.vstack((b, b[fix]))
            b[np.flatnonzero(fix)] = m
        ra, rb = norm(a), norm(b)
        flip = rb < ra
        self.p = np.where(flip[:, None], b, a)
        self.d = np.where(flip[:, None], a, b) - self.p
        self.r0, self.r1 = np.minimum(ra, rb), np.maximum(ra, rb)
        self.aa = dot(self.d, self.d)
        self.ad = np.maximum(dot(self.p, self.d), 0)
        self.rad = cross(self.p, self.d)
        self.start = angle(self.p)
        stop = self.start + np.arctan2(self.rad, self.r0**2 + self.ad)
        self.lo = np.minimum(self.start, stop)
        self.hi = np.maximum(self.start, stop)

    def at(self, i, radius):
        # Stable root of a*t^2+2*b*t = radius^2-r0^2.
        offset = np.maximum(0, (radius - self.r0[i]) * (radius + self.r0[i]))
        ad = self.ad[i]
        t = offset / np.maximum(1e-30, ad + np.sqrt(ad**2 + self.aa[i] * offset))
        return self.start[i] + np.arctan2(t * self.rad[i], self.r0[i]**2 + ad * t)


class Station:
    """One choice of driver. The follower is held at its measured zero phase."""
    def __init__(self, a, b, radii):
        self.a, self.b, self.ra, self.rb = a, b, *radii
        self.offset = b.center - a.center
        self.center_distance = float(norm(self.offset))
        self.ratio = (1 if a.internal != b.internal else -1) * a.teeth / b.teeth
        self.half = b.pitch / 2
        self.va, self.vb = a.points, b.points
        self.pa, self.pb = Polygon(self.va), Polygon(self.vb)
        self.be = np.stack((self.vb, np.roll(self.vb, -1, axis=0)), axis=1)
        self.bl = linestrings(self.be)
        self.geos = STRtree(self.bl)
        self.B = B = _Polar(*self.be.transpose(1, 0, 2))
        self.low = B.r0.min()
        self.high = B.r1.max()
        self.alen = norm(np.roll(self.va, -1, axis=0) - self.va)
        self.ar = norm(self.va)
        # Include neighbouring angular copies at atan2's branch cut. After
        # splitting at the perpendicular foot a chord can span at most pi/2.
        # For a chord meeting the follower's annulus, the sine of its span
        # is also bounded by its length divided by the annulus inner radius.
        idx = np.arange(len(B.r0))
        span = math.asin(min(1.0, self.alen.max() / max(self.low, 1e-12)))
        left = idx[B.lo <= -math.pi + self.half + span + 1e-12]
        right = idx[B.hi >= math.pi - self.half - span - 1e-12]
        self.idx = j = np.r_[idx, left, right]
        shift = np.r_[np.zeros(len(idx)), np.full(len(left), TAU), np.full(len(right), -TAU)]
        self.tree = STRtree(box(B.r0[j], B.lo[j] + shift, B.r1[j], B.hi[j] + shift))

    def transform(self, theta):
        phi = self.ratio * theta
        offset = rotate_xy(self.offset, -phi)
        return rotate_xy(self.va, theta - phi) - offset, offset

    def _near(self, p, pad):
        r = norm(p)
        return np.flatnonzero((r + self.alen >= self.low - pad) &
                              (r - self.alen <= self.high + pad))

    def _contains(self, p, off, theta, delta):
        # Within an open interval without any boundary crossings, overlap can
        # only be strict containment (or, for a ring, being outside its hole).
        ap = rotate_xy(p[0], -delta)
        bp = rotate_xy(rotate_xy(self.vb[0], delta) + off, (self.ratio - 1) * theta)
        a_in_b = bool(contains_xy(self.pb, *ap))
        b_in_a = bool(contains_xy(self.pa, *bp))
        if self.a.internal:
            return b_in_a and not a_in_b
        if self.b.internal:
            return a_in_b and not b_in_a
        return not a_in_b and not b_in_a

    def pocket(self, theta, p, off, *, loaded=True):
        ix = self._near(p, NEAR)
        require(len(ix), "no overlapping tooth annuli")
        A = _Polar(p[ix], p[(ix + 1) % len(p)])
        B = self.B
        half = self.half
        a, bj = self.tree.query(box(A.r0, A.lo - half, A.r1, A.hi + half))
        b = self.idx[bj]
        lo = np.maximum(A.r0[a], B.r0[b])
        hi = np.minimum(A.r1[a], B.r1[b])
        use = hi > lo + 1e-12
        a, b, lo, hi = a[use], b[use], lo[use], hi[use]
        require(len(lo), "teeth do not interlock")
        d0 = wrap(A.at(a, lo) - B.at(b, lo))
        d1 = d0 + wrap(A.at(a, hi) - B.at(b, hi) - d0)
        left = np.maximum(-half, np.minimum(d0, d1))
        right = np.minimum(half, np.maximum(d0, d1))
        if loaded:
            # Coincident radial flanks of a spline have a zero-width contact
            # event. Keep its identity even though it excludes no open angle.
            work = self.a.work[ix[A.chord[a]]] & self.b.work[B.chord[b]]
            work_left, work_right = left[work], right[work]
        use = right > left
        left, right = left[use], right[use]
        order = np.argsort(left)
        starts = np.r_[-half, np.maximum.accumulate(right[order])]
        ends = np.r_[left[order], half]
        pockets = [(float(starts[i]), float(ends[i]))
                   for i in np.flatnonzero(ends > starts + EVENT_EPS)
                   if self._contains(p, off, theta, (starts[i] + ends[i]) / 2)]
        require(len(pockets) == 1 and pockets[0][0] > -half + 1e-11 and
                pockets[0][1] < half - 1e-11,
                "jammed, disengaged, ambiguous or incorrectly phased tooth pocket")
        if loaded:
            # The pocket endpoints already identify the limiting events.
            # A nearby working flank cannot turn a tip-only stop into a mesh.
            lo, hi = pockets[0]
            require(np.any(abs(work_right - lo) <= EVENT_EPS) and
                    np.any(abs(work_left - hi) <= EVENT_EPS),
                    "loaded boundary limited only by a tip, slot or relief")
        return pockets[0], ix

    def nominal(self, low, high):
        """Compare the single net error at the follower's working radius."""
        return self.rb * max(low, -high) <= FIT + EPS

    def contact(self, p, off, ix, delta):
        ae = rotate_xy(np.stack((p[ix], p[(ix + 1) % len(p)]), axis=1), -delta)
        lines = linestrings(ae)
        i, j = self.geos.query(lines, predicate="dwithin", distance=NEAR + 1e-10)
        hit = self.a.work[ix[i]] & self.b.work[j]
        u, v = i[hit], j[hit]
        separation = distance(lines[u], self.bl[v])
        ids = self.a.tooth_id[ix[i]].astype(np.int64) * self.b.teeth + self.b.tooth_id[j]
        count = len(np.unique(ids))
        az = rotate_xy(off, -delta) / self.center_distance
        # Use the resolution cell centred on the nominal loaded boundary
        # for the normal. The wider candidate band above counts neighbours,
        # but its outer facets must not change the angle of an unchanged gear.
        at_boundary = separation <= FIT / 2 + EPS
        if not at_boundary.any():
            raise Unresolved("no measured working normal at the loaded boundary")
        u, v = u[at_boundary], v[at_boundary]
        tangents = np.vstack((ae[u, 1] - ae[u, 0], self.be[v, 1] - self.be[v, 0]))
        # Angle between each measured normal and the working pitch tangent.
        cos_alpha = float(np.min(abs(tangents @ az) / norm(tangents)))
        require(cos_alpha > 1e-10, "no tangential force component on working surface")
        return math.degrees(math.acos(min(1, cos_alpha))), int(count)

    def sweep(self, driver, *, full=False):
        # Periodicity has to be *measured on every single chord*. Equal tooth
        # counts, averaged tooth widths or good involute fits alone do not
        # authorize repeating a station.
        periodic = not full and max(self.a.rolling_error, self.b.rolling_error) < 1e-8
        count = self.a.teeth * 24
        stations = 24 if periodic else count
        rows = []
        for i in range(stations):
            theta = TAU * i / count
            p, off = self.transform(theta)
            try:
                (lo, hi), ix = self.pocket(theta, p, off)
                require(self.nominal(lo, hi), "nominal rolling phase penetrates")
                alpha_l, count_l = self.contact(p, off, ix, lo)
                alpha_h, count_h = self.contact(p, off, ix, hi)
            except ValueError as exc:
                raise type(exc)(f"driver {driver}, station {i}/{count}: {exc}") from exc
            rows.append((lo * self.rb, hi * self.rb, alpha_l, alpha_h, count_l, count_h))
        values = np.asarray(rows)
        if periodic:
            # At a closed rating limit, even an otherwise immaterial residual
            # could change the comparison. Evaluate every physical station
            # there instead of extrapolating the first pitch.
            l, h = values[:, :2].T
            contour = self.a.rolling_error + self.b.rolling_error
            sensitivity = max(1e-6, math.cos(math.radians(values[:, 2:4].max())))
            guard = 8*contour/sensitivity + 1e-9
            margin = min(abs((h-l).min() - .06), abs((h-l).max() - .30),
                         abs(np.ptp(l) - .015), abs(np.ptp(h) - .015),
                         abs(l - FIT).min(), abs(h + FIT).min())
            if margin <= guard:
                return self.sweep(driver, full=True)
            values = np.tile(values, (self.a.teeth, 1))
        lo, hi, al, ah, cl, ch = values.T
        back = hi - lo
        return dict(driver=driver, samples=count, distinct_samples=stations,
                    lower_mm=lo.tolist(), upper_mm=hi.tolist(),
                    lower_alpha_deg=al.tolist(), upper_alpha_deg=ah.tolist(),
                    alpha_deg=float(max(al.max(), ah.max())),
                    backlash_min_mm=float(back.min()), backlash_max_mm=float(back.max()),
                    backlash_min_index=int(back.argmin()), backlash_max_index=int(back.argmax()),
                    lower_pp_mm=float(np.ptp(lo)), upper_pp_mm=float(np.ptp(hi)),
                    lower_contact_ratio=float(cl.mean()), upper_contact_ratio=float(ch.mean()),
                    min_contacts=int(min(cl.min(), ch.min())))

    def _separated(self, theta):
        """Nominal transverse material at one angle; an internal rim is a hole."""
        p, off = self.transform(theta)
        polygon = Polygon(p)
        if self.a.internal:
            clear = polygon.covers(self.pb)
        elif self.b.internal:
            clear = self.pb.covers(polygon)
        else:
            clear = polygon.relate_pattern(self.pb, "F********")
        if clear:
            return True
        # On intersection, use the same measured displacement as at a
        # scheduled station. Never inflate the pocket or erode both solids.
        try:
            bounds, _ = self.pocket(theta, p, off, loaded=False)
        except ValueError:
            return False
        return self.nominal(*bounds)

    def continuous(self):
        """Check separation between stations in the nominal rolling phase.

        Work in the follower's co-rotating frame. The velocity of an A point
        in that frame has norm |1-k| times its distance to the pitch point.
        A Taylor remainder bounds motion for the entire interval, separately
        for each chord. All other pitches are covered by the maximum measured
        distance to the same reference tooth on both wheels, twice each.
        """
        k = self.ratio
        require(abs(1 - k) > 1e-12, "coincident rolling axes")
        pitch_vec = self.offset * (-k / (1 - k))
        accel = (1 - k)**2 * self.ar + k**2 * self.center_distance
        envelope = 2 * CHORD + 2 * (self.a.periodic_error + self.b.periodic_error) + 2e-7
        stack = [(i * self.a.pitch / 24, (i + 1) * self.a.pitch / 24, 0)
                 for i in range(24)]
        cells, maxlevel, finite = 0, 0, 0
        while stack:
            lo, hi, level = stack.pop()
            mid = (lo + hi) / 2
            half = (hi - lo) / 2
            cells += 1
            maxlevel = max(maxlevel, level)
            p, off = self.transform(mid)
            speed = abs(1 - k) * norm(p + off - rotate_xy(pitch_vec, -k * mid))
            travel = speed * half + 0.5 * accel * half**2
            edge_motion = np.maximum(travel, np.roll(travel, -1))
            limit = edge_motion + envelope
            ix = self._near(p, limit)
            if not len(ix):
                continue
            a = linestrings(np.stack((p[ix], p[(ix + 1) % len(p)]), axis=1))
            i, j = self.geos.query(a, predicate="dwithin", distance=limit[ix])
            if len(i):
                # The distance envelope only selects suspect edges. At
                # contact resolution use the measured profiles themselves.
                drift = float(edge_motion[ix[i]].max())
                if drift <= FIT/2:
                    for theta in (lo, mid, hi):
                        require(self._separated(theta), f"rolling profiles overlap at {theta:g} rad")
                    finite += 1
                    continue
                if level >= 28 or cells > 15000:
                    raise Unresolved(f"rolling sweep not certified in [{lo:.12g},{hi:.12g}] rad")
                stack.extend([(lo, mid, level + 1), (mid, hi, level + 1)])
        return dict(continuous_ok=True, intervals=cells, max_depth=maxlevel, finite_intervals=finite,
                    chord_and_period_margin_mm=float(envelope))

