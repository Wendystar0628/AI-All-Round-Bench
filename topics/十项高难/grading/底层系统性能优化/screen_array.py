"""Predeclared array controls. Keep all P and Smax outcomes, including failures."""
import argparse
import fcntl
from pathlib import Path
import shutil

from array_calibrate import VARIANTS, build_variant, select_reference
from array_grade import run_stage, stage_cases, validate_config
from measurement import CPUS, build, digest, ext4, read, save
from scoring import VERSIONS, WEIGHTS, check

HERE = Path(__file__).resolve().parent
EXTRA = {"cache": (0, 3), "journal": (1, 3), "fastlog": (1, 1), "trend": (1, 3)}
NAMES = ["baseline", "journal", "cache", "fastlog", "trend", *VARIANTS]


def tuned(answer, kit, name):
    log, level = EXTRA[name]
    header = HERE/"controls"
    (answer/"src").mkdir(parents=True)
    for file in ("cache.inc", "delta.inc"):
        shutil.copyfile(header/file, answer/"src"/file)
    if name == "trend":
        # Also sample the same generic prefilter outside C and allow a 1/8-memory log.
        for file, token, replacement in (("delta.inc"," || budget.stage != AR_C",""),
                                         ("cache.inc","len > budget.memory_bytes/16","len > budget.memory_bytes/8")):
            path = answer/"src"/file
            check(path.read_text().count(token)==1, "普通差分对照不匹配")
            path.write_text(path.read_text().replace(token,replacement))
    src = (kit/"src/array.cpp").read_text()

    def replace(old, new, count=1):
        nonlocal src
        check(src.count(old)==count, "公开工程已变更 " + old)
        src = src.replace(old, new)

    replace("h.tag == magic && (!h.chunk || h.chunk == block)",
            "(h.tag == magic || h.tag == magic+1) && (!h.chunk || (h.chunk>=block && h.chunk<=block+2))")
    replace("void read_block(uint32_t id) {", '#include "delta.inc"\n    #include "cache.inc"\n    void load_original(uint32_t id) {')
    replace("    }\n\n    // Compact", "        filter(raw.data(), n, Offset(id)*block, true);\n    }\n\n    // Compact")
    replace("        end = sizeof(Header);\n", "        end = data_start();\n")
    replace("        uint32_t size = compress(raw.data(), n);", """        filter(raw.data(), n, Offset(id)*block, false);
        uint32_t size = compress(raw.data(), n);""")
    replace("        Bytes input(window);", """        if (AR_LOG && width(spec->type)==4) a.choose<uint32_t>(*budget);
        if (AR_LOG && width(spec->type)==8) a.choose<uint64_t>(*budget);
        Bytes input(window);""")
    replace("            uint32_t size = a.compress", """            a.filter(input.data()+pos%window, a.block_size(i), pos, false);
            uint32_t size = a.compress""")
    replace("if (a.end != sizeof(Header) + a.bytes)", "if (a.header.chunk != block || a.end != sizeof(Header) + a.bytes)")
    replace("        require(size >= sizeof h", """        a->load_log(size);
        a->load_reference();
        require(size >= sizeof h""")
    replace("const ar_budget *,", "const ar_budget *budget,", 2)
    replace("        auto &a = *static_cast<Archive *>(state);",
            "        auto &a = *static_cast<Archive *>(state);\n        a.open_cache(*budget);", 3)
    replace("        // Merge the cursors", """        if (a.append(*budget,count,patches) || a.rewrite_raw(count,patches)) return;
        a.drain(*budget);
        // Merge the cursors""")
    replace("        a.publish(*budget);\n    });\n}\n\nint ar_close", """        a.publish(*budget);
        a.reset_cache();
    });
}

int ar_close""")
    (answer/"src/array.cpp").write_text(src)
    (answer/"build.sh").write_text(f"""#!/bin/bash
set -eu
mkdir -p "$1/bin"
sdk="$KIT_DIR/sdk"
exec g++ -std=c++17 -O3 -march=x86-64-v3 -DNDEBUG -DAR_LOG={log} -DAR_LEVEL={level} \\
    -I"$sdk" -I"$KIT_DIR/src/c-blosc2-3.9.2/include" src/array.cpp \\
    "$sdk/libarray_driver.a" "$sdk/libblosc2.a" -pthread -ldl -lm -o "$1/bin/array"
""")


def controls(root, names):
    kit = root/"paper/projects/array/kit"
    base = root/"screen/array"
    outs = {}
    for name in names:
        if name == "baseline":
            outs[name] = kit/"baseline"
            continue
        check(name in NAMES, "未知对照")
        answer = base/"answers"/name
        if not answer.exists():
            if name in EXTRA:
                tuned(answer, kit, name)
            else:
                build_variant(kit, base, name)
        row, out = build("array", answer, kit, CPUS, base/"build"/name, None)
        check(row["status"]=="valid", f"{name} 常规对照未通过净构建")
        stamp = base/"ids"/(name+".json")
        ident = dict(**VERSIONS, source=digest(answer), artifact=digest(out), out=str(out))
        if stamp.exists():
            check(ident==read(stamp), "对照源码或产物有变")
        else:
            save(stamp, ident)
        outs[name] = out
    return outs


def sweep(root, split, names, stages, only, folder, dev_config=None):
    cases = root/f"array-{split}"
    kit = root/"paper/projects/array/kit"
    outs = controls(root, names)
    for stage in stages:
        metas = stage_cases(cases, stage)
        check(metas[0]["split"]==split and metas[0]["scale"]=="full", "全规模卷名错误")
        work = root/folder/stage

        def measure(phase, config):
            runs = {}
            for name, out in outs.items():
                d = work/phase/name
                marker = d/"stage.json"
                if not marker.exists():
                    print(split, stage, phase, name, flush=True)
                    d.mkdir(parents=True, exist_ok=True)
                    import tempfile
                    attempt = Path(tempfile.mkdtemp(dir=d, prefix="attempt-"))
                    r = run_stage(stage, kit=kit, cases=cases, out=out, work=attempt, cpus=CPUS,
                                  calibration=config)
                    save(marker, dict(r, attempt=attempt.name, artifact=digest(out), config=config))
                r = runs[name] = read(marker)
                check(r["config"]==config and r["artifact"]==digest(out), "不能混用预算或产物")
                check(all(c["content_id"]==m["content_id"] for c,m in zip(r["cases"],metas)),
                      "输入发生变化")
                print(split, stage, phase, name, r["status"], round(r["elapsed_ns"]/1e9, 3),
                      r.get("reason",""), flush=True)
            return runs

        if dev_config:
            config = read(dev_config/stage/"config.json")
            validate_config(metas, config)
        else:
            p = measure("P", None)
            if only:
                continue
            config = select_reference(metas, p)
            save(work/"proposal.json", config)
            print(stage, "volume", config["reference"], config["F_bytes"], flush=True)
        rows = measure("Smax", config)
        if not dev_config:
            check(rows[config["reference"]]["status"]=="valid", "最终预算复验失败")
            save(work/"config.json", config)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("root", type=ext4)
    cli.add_argument("--names", default=",".join(NAMES))
    cli.add_argument("--split", choices=("dev","formal","holdout"), default="dev")
    cli.add_argument("--stages", default="CRLUM")
    cli.add_argument("--folder")
    cli.add_argument("--only-p", action="store_true")
    cli.add_argument("--build-only", action="store_true")
    cli.add_argument("--dev-config", type=Path)
    args = cli.parse_args()
    names = args.names.split(",")
    check(set(args.stages) <= WEIGHTS["array"].keys() and len(set(names))==len(names), "参数不符")
    check(not args.dev_config or args.split=="dev", "其他开发配置仅限开发卷")
    with Path("/run/lock/extreme-opt.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if args.build_only:
            controls(args.root,names)
        else:
            sweep(args.root,args.split,names,args.stages,args.only_p,args.folder or args.split+"-size",args.dev_config)
