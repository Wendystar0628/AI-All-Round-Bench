"""按实例配对计量。每个完整实例是唯一可复用的最小检查点。"""
import importlib
import os
from pathlib import Path
from statistics import median

from scoring import VERSIONS, WEIGHTS, check, positive, progress, time_progress

POLICY = "live-tiered-log15-v2"
TRIPLE = {"qemu": ("G2","G3"), "array": ("R0","R1","R2","R3","L0","L1","L2","M0","M1")}
REFERENCE, CANDIDATE = "reference", "candidate"


def order(task, stage, ident):
    """奇数实例从原版开始，偶数从答卷开始。轮次间交换，边界没有性能分。"""
    from instance_scoring import names
    if task == "array" and ident == stage+"E":
        return (CANDIDATE,)
    ids = [i for s in WEIGHTS[task] for i in names(task,s)]
    pos = ids.index(ident)
    pair = (REFERENCE, CANDIDATE) if pos % 2 == 0 else (CANDIDATE, REFERENCE)
    count = 3 if ident in TRIPLE[task] else 1
    return tuple(role for j in range(count) for role in (pair if j%2 == 0 else pair[::-1]))


def check_series(task, stage, row):
    ident = row["id"]
    seq = order(task,stage,ident)
    trials = row["runs"]
    valid = row["status"] == "valid"
    check(row.get("comparison")==POLICY and row["status"] in ("valid","invalid")
          and 0 < len(trials) <= len(seq) and (not valid or len(trials)==len(seq)),
          f"{ident} 配对记录缺失")
    for j, trial in enumerate(trials):
        data = trial["data"]
        check(trial["role"] == seq[j] and data["id"] == ident
              and trial["path"] == f"{j+1:02d}-{seq[j]}"
              and data.get("role", seq[j]) == seq[j], f"{ident} 输入、角色或测量顺序不符")
        last_error = not valid and j == len(trials)-1
        if last_error:
            check(trial["role"]==CANDIDATE and data["status"]=="invalid"
                  and data.get("reason"), "判零必须有答卷失败证据")
        else:
            check(data["status"]=="valid", f"{ident} 不能使用失败的原版或未决样本")


def comparison(task, stage, row, cfg):
    """先取得双方完整的成本样本，再各取中位数。没有以历史耗时补缺的分支。"""
    from instance_scoring import raw_costs
    check_series(task,stage,row)
    if row["status"] != "valid":
        return {}, None
    groups = {role:[trial["data"] for trial in row["runs"] if trial["role"]==role]
              for role in (REFERENCE,CANDIDATE)}
    r = None
    if (task,stage)==("qemu","S"):
        r = [median(v) for v in zip(*(d["rounds_ns"] for d in groups[REFERENCE]),strict=True)]
    samples = {role:[raw_costs(task,stage,d,r) for d in runs] for role,runs in groups.items()}
    results = {}
    for k, cell in cfg["costs"].items():
        base, cand = ([s[k] for s in samples[role]] for role in (REFERENCE,CANDIDATE))
        t, x = positive(median(base)), positive(median(cand))
        unit = {"storage":"ratio","peak":"B"}.get(k,"ns")
        # 只有时间目标以无量纲倍率固定。字节量和压缩比保持物理目标。
        speed = unit == "ns"
        factor = cell["T"]/cell["E"] if speed else None
        # 先求相对制题时的缩放量，等速复算时精确保留原端点。
        goal = (t/cell["T"])*cell["E"] if speed else cell["E"]
        check(0 < goal < t, f"{row['id']}/{k} 临场原版与目标无法区分，需题方核验")
        score = time_progress if speed else progress
        p = score(x,t,goal)
        # 各对的离散程度只作诊断，不从三次里挑最高分，也不充当置信区间。
        band = []
        if len(base)>1:
            for a,b in zip(base,cand,strict=True):
                e = (a/cell["T"])*cell["E"] if speed else goal
                if not e < a:
                    band = []
                    break
                band.append(score(b,a,e))
        results[k] = dict(T=t,E=goal,X=x,unit=unit,p=p,
                          low=min([p]+band) if band else None,
                          high=max([p]+band) if band else None,
                          repeat_observations=len(base), reference_samples=base,
                          candidate_samples=cand, ratio=t/x, target_speedup=factor)
    return results, r


def _run_case(task, stage, ident, run, verify, folder, params):
    """仅成功的整组或确凿的答卷失败可结案。中断时不跨时段拼接。"""
    from measurement import save
    edge = task=="array" and ident.endswith("E")
    trials = []
    result = dict(id=ident, edge=edge, comparison=POLICY, runs=trials, status="valid",
                  elapsed_ns=0,reference_elapsed_ns=0)
    for j,role in enumerate(order(task,stage,ident),1):
        path = folder/f"{j:02d}-{role}"
        path.mkdir()
        data = run(ident,role,path)
        save(path/"result.json",data)
        check(data.get("status") in ("valid","invalid"), f"{ident} {role} 未结案：{data.get('reason','')}")
        verify(ident,role,path,data)
        trials.append(dict(role=role,path=path.name,data=data))
        elapsed = positive(data["elapsed_ns"])
        result["reference_elapsed_ns" if role==REFERENCE else "elapsed_ns"] += elapsed
        if data["status"]=="invalid":
            check(role==CANDIDATE, f"{ident} 原版临测失败：{data.get('reason','')}")
            result.update(status="invalid",reason=data["reason"])
            break
    check_series(task,stage,result)
    if not edge:
        # 对照或端点故障须在写入终态前拦下，确保续测能够重建同一时段的一组。
        comparison(task,stage,result,params["instances"][ident])
    return result


def measure(task,stage,*,out,kit,cases,work,cpus,settings,params,replay=False):
    from instance_scoring import names, time_limits
    from measurement import checkpoint, read
    check(params["comparison"] == POLICY, "缺少同场测量策略")
    check(settings["limits_ns"] == time_limits(task,stage), "独立时限与公开规则不符")
    entry = "bin/qemu-system-riscv64" if task=="qemu" else "bin/array"
    check((kit/"baseline"/entry).is_file() and os.access(kit/"baseline"/entry,os.X_OK),
          "临场原版缺失或不可执行")
    if not (out/entry).is_file() or not os.access(out/entry,os.X_OK):
        return dict(status="invalid_task",reason="缺少可执行入口 "+entry)
    run,verify = importlib.import_module("live_"+task).prepare(
        stage,out=out,kit=kit,cases=cases,cpus=cpus,settings=settings,params=params)
    rows = []
    for ident in names(task,stage,edges=True):
        directory = work.parent/"instances"/ident
        resumed = (directory/"record.json").is_file()
        check(not replay or resumed, f"{ident} 已结案场次缺少实例证据")
        def collect(attempt):
            return _run_case(task,stage,ident,run,verify,attempt,params)
        item = checkpoint(directory,collect)
        if item["status"]!="pending":
            check_series(task,stage,item)
            check(item["id"]==ident and Path(item["attempt"]).name==item["attempt"]
                  and item["attempt"].startswith("attempt-"), "实例检查点标识错误")
            if resumed:
                for trial in item["runs"]:
                    path = directory/item["attempt"]/trial["path"]
                    check(read(path/"result.json")==trial["data"], "已结案计量证据不符")
                    verify(ident,trial["role"],path,trial["data"])
        rows.append(dict(item,id=ident))
    result = dict(**VERSIONS,task=task,stage=stage,cases=rows,comparison=POLICY,
                  elapsed_ns=sum(r.get("elapsed_ns",0) for r in rows),
                  reference_elapsed_ns=sum(r.get("reference_elapsed_ns",0) for r in rows))
    for status,verdict in (("pending","pending"),("invalid","partial")):
        errors=[f"{r['id']} {r['reason']}" for r in rows if r["status"]==status]
        if errors:
            return dict(result,status=verdict,reason="。".join(errors))
    return dict(result,status="valid")
