"""每份证明单独编译，再由内核统一复核。只有正式目标通过内核核验才能得分。"""
import argparse
import json
import os
import sys
import re
import shutil
import subprocess
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

PAPER_VERSION = "frontier-math-26-lean-v6"
RUBRIC_VERSION = "L5"
MAXIMA = (2, 2, 2, 4, 4, 4, 4, 2, 3, 3, 3, 4, 3, 4, 4, 3, 4, 5, 5, 5, 4, 5, 5, 5, 5, 6)
NUMBERS = range(1, len(MAXIMA) + 1)
HERE = Path(__file__).resolve().parent
QUESTIONS = HERE.parents[2] / "statements/形式化数学/形式化数学"
MATHLIB = Path(r"C:\Lean\mathlib")
LAKE = Path(r"C:\Lean\elan\toolchains\leanprover--lean4---v4.35.0\bin\lake.exe")
CHECK_LIMIT = 3600
REASON = {
    "verified": "完整主定理通过正式目标和公理核验",
    "missing": "缺交对应源文件",
    "compile_error": "原文件独立编译失败",
    "missing_theorem": "缺少题面指定的顶层主定理",
    "wrong_target": "所交主定理不能证明题面完整目标",
    "invalid_proof": "证明在正式定义下未通过内核复核",
    "forbidden": "存在占位证明、额外公理或禁用命令",
}


def spec(n):
    """Use the actual statement. Only turn the theorem header into a proposition."""
    path = QUESTIONS / f"{n:02}.md"
    text = path.read_text(encoding="utf-8-sig")
    src = text.split("```lean\n")[1].split("```")[0].strip().removeprefix("import Mathlib").strip()
    pre, decl = src.removesuffix(" := by").split(f"theorem problem{n} ", 1)
    pos = decl.index(" :\n") if not decl.startswith(":") else 0
    binders = re.sub(r"\((h\w*) :", r"(_\1 :", decl[:pos].strip())
    ty = ("∀ " + binders + ",\n    " if binders else "") + decl[pos:].strip().removeprefix(":").strip()
    return f"section\n\n{pre}def OfficialGoal{n} : Prop :=\n  {ty}\n\nend\n\n"


def report(outcomes, *, references=False):
    items = []
    for n, cap in enumerate(MAXIMA, 1):
        state = outcomes[n]
        items.append(dict(name=f"第 {n} 题", max=cap, score=cap if state == "verified" else 0,
                          reason=REASON[state]))
    solved = [n for n in NUMBERS if outcomes[n] == "verified"]
    total = sum(x["score"] for x in items)
    result = dict(task="形式化数学", complete=True, items=items,
                  metrics=dict(paper_version=PAPER_VERSION, rubric_version=RUBRIC_VERSION,
                               registered_total=total, solved_count=len(solved),
                               checks=[outcomes[n] for n in NUMBERS]),
                  summary=f"完整解题数 {len(solved)}/{len(MAXIMA)}，合计 {total}/100 分。")
    if references:
        result["reference_only"] = True
    return result


def code_only(text):
    """Remove comments (including nested comments) and string contents before inspecting commands."""
    level = i = 0
    out = []
    while i < len(text):
        if text.startswith("/-", i):
            level += 1
            out.append(" ")
            i += 2
        elif level and text.startswith("-/", i):
            level -= 1
            i += 2
        elif level:
            if text[i] == "\n":
                out.append("\n")
            i += 1
        elif text.startswith("--", i):
            i = text.find("\n", i)
            if i < 0:
                break
        elif text[i] == '"':
            i += 1
            out.append(" ")
            while i < len(text) and text[i] != '"':
                i += 2 if text[i] == "\\" else 1
            i += 1
        else:
            out.append(text[i])
            i += 1
    return "".join(out)


def forbidden(text):
    src = re.sub(r"#print\s+axioms\b", "", code_only(text))
    # Only one plain proof file. Do not execute submitted scripts, plugins or new elaborators.
    bad = re.search(
        r"\b(?:axiom|axioms|sorry|sorryAx|admit|native_decide|run_cmd|run_tac|run_elab|"
        r"unsafe|extern|implemented_by|macro|macro_rules|elab|elab_rules|initialize|"
        r"builtin_initialize|add_decl|evalTactic|mkSorry|elabCommand|include_str)\b"
        r"|#\s*(?:eval|exit|compile|run|eval!|load_dynlib)\b"
        r"|\bimport\s+(?!(?:Mathlib|Std|Init|Lean)(?:\.|\s|$))", src)
    return bad.group().strip() if bad else None


def lean_environment():
    # Run Lean directly so a timed-out call cannot leave a child of lake.cmd behind.
    query = "import os,json;print(json.dumps({k:v for k,v in os.environ.items() if k.startswith('LEAN')}))"
    raw = subprocess.check_output([str(LAKE), "-d", str(MATHLIB), "env", sys.executable,
                                   "-B", "-c", query], timeout=120)
    env = os.environ.copy()
    env.update(json.loads(raw))
    if not Path(env["LEAN"]).is_file() or not env["LEAN_PATH"]:
        raise RuntimeError("未取得 Lean 和 Mathlib 的有效环境")
    return env


def prepare(n, path, tmp):
    if not path.is_file():
        return "missing"
    if path.is_symlink() or not path.resolve().is_relative_to(path.parent.resolve()):
        return "forbidden"
    blob = path.read_bytes()
    try:
        code = blob.decode("utf-8")
    except UnicodeDecodeError:
        return "compile_error"
    if forbidden(code):
        return "forbidden"
    (tmp / f"Answer{n}.lean").write_bytes(blob)
    return None


def lean(args, tmp, env, log, deadline):
    run = subprocess.run([env["LEAN"], "-j2", *args], cwd=tmp, env=env, stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT, timeout=max(1, deadline - time.monotonic()))
    with log.open("ab") as f:
        f.write(f"== {' '.join(args)}\n".encode() + run.stdout)
    # A tool failure is never a zero score.
    broken = b"failed to read file" in run.stdout and b".olean" in run.stdout or b"out of memory" in run.stdout
    if run.returncode not in (0, 1) or broken:
        raise RuntimeError(f"Lean 核验中断（{args[0]}），未登记成绩，请查看 kernel.log")
    return run.returncode == 0


def check(answers, out, *, references=False):
    if out.resolve().is_relative_to(answers.resolve()) or answers.is_symlink():
        raise ValueError("交卷目录和核验目录须独立，不能使用链接")
    out.mkdir(parents=True, exist_ok=True)
    log = out / "kernel.log"
    deadline = time.monotonic() + CHECK_LIMIT
    outcomes, ready = {}, []
    with tempfile.TemporaryDirectory(prefix="math-lean-") as folder:
        tmp = Path(folder)
        for n in NUMBERS:
            name = f"Problem{n}.lean" if references else f"{n:02}.lean"
            outcomes[n] = prepare(n, answers / name, tmp)
        pending = [n for n in NUMBERS if outcomes[n] is None]
        env = lean_environment() if pending else None
        with ThreadPoolExecutor(2) as pool:
            built = list(pool.map(lambda n: lean([f"Answer{n}.lean", "-o", f"Answer{n}.olean"],
                                                 tmp, env, log, deadline), pending))
        for n, ok in zip(pending, built):
            if ok:
                ready.append(str(n))
            else:
                outcomes[n] = "compile_error"
        if ready:
            (tmp / "Expected.lean").write_text("import Mathlib\n\n" + "".join(spec(int(n)) for n in ready),
                                               encoding="utf-8", newline="\n")
            shutil.copyfile(HERE / "KernelGuard.lean", tmp / "KernelGuard.lean")
            done = lean(["--run", "KernelGuard.lean", *ready], tmp, env, log, deadline)
            results = tmp / "results.txt"
            rows = [r.split() for r in results.read_text(encoding="utf-8").splitlines()] if results.is_file() else []
            if not done or [r[0] for r in rows] != ready:
                raise RuntimeError("Lean 核验中断，未登记成绩，请查看 kernel.log")
            outcomes.update({int(n): state for n, state in rows})
    return report(outcomes, references=references)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--answers", type=Path, help="交卷工作区的 answers 目录")
    mode.add_argument("--references", action="store_true", help="独立验卷，禁止登记")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    folder = HERE / "参考证明" if args.references else args.answers
    if not folder.is_dir() and (args.references or not folder.parent.is_dir() or folder.name != "answers"):
        raise ValueError("未找到作答工作区")
    output = args.out / ("reference-only.json" if args.references else "verdict.json")
    if args.out.resolve().is_relative_to(folder.resolve()):
        raise ValueError("核验输出不能放入交卷目录")
    output.unlink(missing_ok=True)
    data = check(folder, args.out, references=args.references)
    output.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    for item in data["items"]:
        print(f"{item['name']}  {item['score']}/{item['max']}  {item['reason']}")
    print(data["summary"])
    if args.references and data["metrics"]["solved_count"] != len(MAXIMA):
        raise SystemExit("参考证明没有全部通过")


if __name__ == "__main__":
    main()
