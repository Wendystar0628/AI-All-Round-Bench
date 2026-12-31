"""Constructive per-instance QEMU targets for the full paper.

All durations are integer ns, peak is bytes in addition to guest RAM.
The cycle envelopes are assumptions, not new observations.  See 整机理论推导.md.
Only Python's standard library is needed. No measurement or submission input.
"""
import json
from collections import Counter

KIB = 1 << 10
MIB = 1 << 20
GUEST = 2048 * MIB
GROUP = 4096 * MIB
STAGE_NS = 120_000_000_000
GHZ = 4
SLEEP_NS = 300_000
CASES = tuple(group + str(n + 1) for group, count in zip("GPCMS", (4, 2, 3, 2, 2))
              for n in range(count))
G_RUNS = {"G1": 3, "G2": 4, "G3": 16, "G4": 6}
# Number of calls to functions generated in this round. The other calls
# deliberately revisit prior code (or the current generation in round 1).
S_CALLS = 40_960
S_FRESH = {
    "S1": (5, 5, 9, 9, 3, 3, 7, 3),
    "S2": (5, 5, 9, 9, 9, 9, 3, 3),
}


def _ceil(n, d):
    return (n + d - 1) // d


def _cpus(case):
    return 4 if case[0] in "PS" else 1


def workspace(case):
    """One bounded implementation. Count each pool even during its idle phase."""
    n = _cpus(case)
    return {
        "host_page_tables": 5*MIB,
        "devices_runtime_threads": 12*MIB,
        "io_image_windows": 3*MIB,
        "text_slots": 131_072*192,
        "tags_links_unwind": 131_072*64,
        "page_epoch_and_reverse_index": (GUEST//4096)*8,
        "tlb_per_vcpu": n*8192*64,
        "state_dispatch_scratch": n*1024*KIB,
    }


def startup(case):
    """Cycle counts on the critical path, all service groups paid in series."""
    return {
        "prefill": _ceil(GUEST * GHZ * 10**9, 32 * 1024*MIB),
        "firmware_images_devices": 150_000_000,
        "first_translation": 175_000*2304,
        "linked_hot_paths": 3_168_000_000//3,
        "state_rechecks": 992_000_000//8,
        "extra_vcpu": (_cpus(case)-1)*16_000_000,
    }


def _program(case):
    """Application and input-sensitive execution costs in critical-path cycles."""
    if case in G_RUNS:
        k = G_RUNS[case]
        dispatch = {"indirect_page_work": 3*(1 << 18)*128}
        if case == "G1":
            return {**dispatch, "compile": k*5*768_000_000,
                    "link": k*512_000_000, "execute_verify": k*128_000_000}
        if case == "G2":
            return {**dispatch, "runtime_sort_emit": k*576_000_000,
                    "records": k*65_536*40_000}
        if case == "G3":
            samples = k*32*(640*360*3//2)
            return {**dispatch, "grid": k*24*256*256*72,
                    "reconstruct": (samples//4)*128,
                    "digest": (samples+k*256*256*8)*14}
        chunk = k*16*MIB
        return {**dispatch, "zstd_3": chunk*24, "zstd_9": chunk*40,
                "digest_verify": 2*chunk*20}
    if case == "P1":
        n, steps = 1 << 20, 80
        return {
            "initial_data": n*64,
            "terms": _ceil(steps*n*8*36, 2),
            "ownership_and_barriers": steps*2*200_000,
            "digest": steps*n*4*14,
        }
    if case == "P2":
        n, phases = 1 << 20, 20
        shape = ((8, 4), (32, 64), (64, 8), (32, 64)) * (phases//4)
        return {
            "batches": sum(n//b*9_600 for b, _ in shape),
            "backpressure": sum(_ceil(n//b, cap)*24_576 for b, cap in shape),
            "items": _ceil(phases*n*144, 2),
            "verify_digest": phases*n*(40+4*14),
            "remap_handoff": phases*1_200_000,
        }
    if case == "C1":
        return {"read_digest": 4096*14}
    if case == "C2":
        return {
            "children": 32*12_800_000,
            "short_loop": sum(3072+17*i for i in range(32))*96,
        }
    if case == "C3":
        blocks = 17*(8192+2048)
        return {"generate": blocks*256, "execute": blocks*1_100,
                "protect_emit": 16_000_000}
    if case == "M1":
        vertices, hot_rows = 1 << 22, 1 << 18
        return {
            "input_and_setup": vertices*96,
            "rows": 2*vertices*96,
            "edges": 2*vertices*8*144,
            "revisit": 4*hot_rows*8*112,
            "digest": 2*vertices*4*14,
        }
    if case == "M2":
        pages = 384*MIB//4096
        return {
            "first_page_pair": pages*48_000,
            "second_page_pair": pages*8_000,
            "fault_and_restore": 2*2*(pages//32)*132_000,
        }
    raise ValueError("未知的单轮实例 " + str(case))


def pressure_pair_cycles(even_id):
    """Charge the 8-block and 16-block functions paired by stress.h."""
    if even_id < 0 or even_id % 2:
        raise ValueError("压力对必须从偶数编号开始")

    def price(kind):
        if kind == 0:
            return 3000  # vector setup, load, arithmetic and store
        if kind < 5:
            return 1800  # scalar load, update and store
        if kind < 9:
            return 1500  # conditional transfer
        return 1100      # integer, indirect transfer or return

    return sum(price((even_id+offset+i) % 16)
               for offset, blocks in ((0, 8), (1, 16)) for i in range(blocks))



def _pressure(tenths, round_no):
    fresh = S_CALLS*tenths//10
    rewritten = (2*(S_CALLS//2))//4 if round_no == 4 else 0
    # Each storage slab reserves 16 pages for 128 functions. Charge even
    # unused slots on writes. Calls visit 8/16 blocks in equal numbers.
    words = 1 << 24
    return {
        "fork_and_wait": 8*4_000_000,
        "initialize": words*32,
        "permutation": _ceil(words*112, 2),
        "generate_and_patch": (fresh+rewritten)*16*512,
        "execute": S_CALLS*((8+16)//2)*1_632,
        "protect_switch_emit": 48_000_000,
    }


def schedule(case):
    """Return the auditable cycle ledger before rounding phase durations."""
    if case not in CASES:
        raise ValueError("未知整机实例 " + str(case))
    if case in S_FRESH:
        spans = [_pressure(p, n) for n, p in enumerate(S_FRESH[case], 1)]
    else:
        spans = [_program(case)]
    # The first request includes the first exec after the guest is READY.
    for j, span in enumerate(spans):
        span["start_and_service"] = 112_000_000 if j == 0 else 4_000_000
        span["sleep"] = SLEEP_NS * GHZ
    teardown = {"shutdown": 56_000_000, "extra_vcpu": (_cpus(case)-1)*8_000_000}
    return {"boot": startup(case), "rounds": spans, "shutdown": teardown,
            "memory": workspace(case)}


def _case(case):
    ledger = schedule(case)

    def duration(cycles):
        return _ceil(sum(cycles.values()), GHZ)

    return {"boot_ns": duration(ledger["boot"]),
            "rounds_ns": [duration(r) for r in ledger["rounds"]],
            "shutdown_ns": duration(ledger["shutdown"]),
            "peak": sum(ledger["memory"].values())}


def targets(limits_ns=None):
    """Compute all 13 full targets. Optionally supply fixed per-case ns limits.

    Without a frozen manifest, check against equal slices of each stage's
    wall budget. With a manifest also verify the shared S limit and budgets.
    """
    counts = Counter(c[0] for c in CASES)
    if limits_ns is None:
        limits_ns = {c: STAGE_NS//counts[c[0]] for c in CASES}
    if set(limits_ns) != set(CASES) or limits_ns["S1"] != limits_ns["S2"]:
        raise ValueError("逐例时限清单或同前缀时限不符")
    # All length pairs occur with these eight possible instruction phases.
    if max(pressure_pair_cycles(i) for i in range(0, 16, 2)) > 24*1_632:
        raise ValueError("压力短块统一单价不足")
    # RX and RW aliases map the same guest pages. No second full copy.
    for fresh in S_FRESH.values():
        code_bytes = sum(fresh)*(S_CALLS//10)*512
        if code_bytes + 64*MIB + S_CALLS*24 > GUEST:
            raise ValueError("压力场代码与数据装不进客体主存")
    rows = {case: _case(case) for case in CASES}
    if rows["S1"]["rounds_ns"][:4] != rows["S2"]["rounds_ns"][:4]:
        raise ValueError("压力实例前缀不同")
    totals, limits = Counter(), Counter()
    for case, row in rows.items():
        times = row["rounds_ns"]
        elapsed = row["boot_ns"] + sum(times) + row["shutdown_ns"]
        cap = limits_ns[case]
        if type(cap) is not int or not 0 < elapsed <= cap:
            raise ValueError(case + " 构造超出实例时限或时限错误")
        if len(times) != (8 if case in S_FRESH else 1) or min(times) < SLEEP_NS:
            raise ValueError(case + " 轮次或定时器预算不符")
        if not 0 < row["peak"] <= GROUP-GUEST or row["peak"] % 4096:
            raise ValueError(case + " 额外内存构造不符")
        totals[case[0]] += elapsed
        limits[case[0]] += cap
    if max(totals.values()) > STAGE_NS or max(limits.values()) > STAGE_NS:
        raise ValueError("构造或时限之和超出整场墙钟")
    return rows


if __name__ == "__main__":
    print(json.dumps(targets(), indent=2))
