"""从新卷真实对照和可复算的联合构造生成逐例参数。没有答卷输入。"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from measurement import CPUS, digest, ext4, read, save
from scoring import RELEASE, TIME_POWER, VERSIONS, WEIGHTS, check, paper
from live_pairs import POLICY, REFERENCE, TRIPLE, order
from instance_scoring import calculate, check_headroom, fit, names, row_index, time_limits, weights
from reference_measurements import base, identity
from array_grade import limits, stage_cases, validate_config
from array_calibrate import select_reference
from qemu_grade import manifest
from qemu_theory import targets
from theory import array_schedule
from prepare_paper import verify_paper


def stamp(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, allow_nan=False,
                                     separators=(",", ":")).encode()).hexdigest()


def matching_sources(role, recorded, installed):
    """仅接受原盘记录与本次更名后文件清单的一一对应。计分参数、工作量和历史记录不参与迁移。"""
    if recorded == installed:
        return True
    pins = read(HERE / "source_pins.json")[role]
    return stamp(recorded) == pins["disk"] and stamp(installed) == pins["installed"]


def same_configuration(recorded, calculated):
    return (matching_sources("judge", recorded["judge"], calculated["judge"])
            and stamp(recorded) == stamp(dict(calculated, judge=recorded["judge"])))


def refs(root, task, stage, cohorts):
    """不同批次必须使用相同输入、同一原版和同一套存储预算。"""
    current = identity(root, task)
    data = {i:[] for i in names(task,stage,True)}
    baseline = {i:[] for i in names(task,stage)}
    sources, config = {}, None
    for tag in cohorts:
        check(tag.isidentifier(), "非法标定批次")
        folder = root/"references"/tag/task/stage
        binding = read(folder/"binding.json")
        check(matching_sources(task, binding["engine"], current["engine"])
              and binding == dict(current, engine=binding["engine"]),
              f"{task}/{stage} 标定记录与当前环境不符")
        def get(k):
            row = read(folder/k/"record.json")
            check(all(row.get(a) == b for a,b in VERSIONS.items()),"标定记录不匹配")
            if k.endswith("baseline"):
                check(row["program"] == digest(root/"paper/projects"/task/"kit/baseline"),"原版不匹配")
            return row
        if task == "qemu":
            rows = row_index(task,stage,get("baseline"),calibration=True)
            for i,row in rows.items():
                data[i].append(row["elapsed_ns"])
                baseline[i].append(row)
                sources[i] = "baseline"
            config = {}
            continue
        metas = stage_cases(base(root,task),stage)
        check(metas[0]["scale"]=="full" and metas[0]["split"]=="formal","不可冻结缩尺卷")
        wide = {k:get("P-"+k) for k in ("baseline","trend")}
        selected = select_reference(metas,wide)
        check(selected == read(folder/"storage.json") and config in (None, selected), "体积对照漂移")
        config = selected
        who = config["reference"]
        strict = wide if stage=="C" else {k:get("Smax-"+k) for k in {who, "baseline"}}
        check(strict[who]["program"] == wide[who]["program"],"体积对照产物不一致")
        validated = row_index(task,stage,strict[who],calibration=True)
        primary = row_index(task,stage,wide["baseline"],calibration=True)
        attempted = {r["id"]:r for r in strict["baseline"]["cases"]}
        for m in metas:
            i = m["id"]
            ref, p = validated[i], primary[i]
            saved = limits(m, config["F_bytes"][i])[0]
            check(ref["saved_bytes"] == saved and ref["max_bytes"] <= saved and
                  ref["content_id"] == p["content_id"] == m["content_id"],f"{i} 体积或内容不符")
            a = attempted[i]
            valid = a.get("status","valid" if strict["baseline"]["status"]=="valid" else None)
            if valid=="valid":
                check(a["content_id"] == m["content_id"] and a["saved_bytes"] == saved, "原版输入漂移")
                row, src = a, "Smax"
            else:
                check(valid=="invalid" and p["max_bytes"]>saved and
                      ("encode failed" in a.get("reason","") or "commit failed" in a.get("reason","")
                       or "length" in a.get("reason","")), f"{i} 原版失败不能仅归因于容量：{a.get('reason')}")
                row, src = p, "P"
            data[i].extend([row["elapsed_ns"],ref["elapsed_ns"]])
            if not m["edge"]:
                check(sources.setdefault(i,src)==src, "同一案例不可拼接两种容量的原版")
                baseline[i].append(row)
    check_headroom(task, stage, data)
    return dict(config, limits_ns=time_limits(task,stage)),baseline,sources


def theoretical(root,task,stage,settings):
    goals, details = {}, {}
    if task == "qemu":
        all_q = targets()
        for i in names(task,stage):
            a = all_q[i]
            elapsed = a["boot_ns"] + sum(a["rounds_ns"]) + a["shutdown_ns"]
            check(elapsed <= settings["limits_ns"][i] and a["peak"] <= 2<<30,
                  f"{i} 理论整机轨迹超过资源限额")
            goals[i] = details[i] = a
    else:
        directory = base(root,task)
        metas = stage_cases(directory,stage)
        validate_config(metas,settings)
        for m in metas:
            i = m["id"]
            saved,work,enc = limits(m,settings["F_bytes"][i])
            meta = dict(m,saved_bytes=saved,work_bytes=work,encode_limit_ns=enc,
                        limit_ns=settings["limits_ns"][i])
            path = directory/i/"sessions.json"
            check(hashlib.sha256(path.read_bytes()).hexdigest()==m["sessions_sha256"],"轨迹摘要错误")
            a = array_schedule(meta,read(path))
            details[i] = a
            if not m["edge"]:
                goals[i] = a["targets"]
    return goals,details


def compile_stage(root,task,stage,tags):
    settings,baseline,sources = refs(root,task,stage,tags)
    goals,details = theoretical(root,task,stage,settings)
    params = fit(task,stage,baseline,goals,sources)
    params["comparison"] = POLICY
    result = exercise_targets(task,stage,params,details,baseline)
    return dict(settings=settings, params=params, case_scoring=True), details, result


def exercise_targets(task,stage,params,details,baseline):
    """仅作算术验收。按制题原版的速度复算联合构造，不运行程序或保存成绩。"""
    rows = []
    for i in names(task,stage,True):
        a = details[i]
        if task == "qemu":
            rows.append(dict(a, id=i, status="valid", extra_bytes=a["peak"]))
        elif a["edge"]:
            rows.append(dict(id=i, edge=True, status="valid"))
        else:
            values = {k: {"samples":v} for k,v in a["costs"].items()}
            values["peak"] = {"samples":a["peak"]}
            rows.append(dict(id=i,edge=False,status="valid",values=values,
                             max_bytes=a["max_bytes"],raw_bytes=a["raw_bytes"]))
    # 按规定对数复制同一条制题轨迹验证计分路径，不能充当独立测量。
    pairs = []
    for candidate in rows:
        i = candidate["id"]
        edge = candidate.get("edge",False)
        trials = []
        for j,role in enumerate(order(task,stage,i),1):
            data = baseline[i][0] if role==REFERENCE else candidate
            trials.append(dict(role=role,path=f"{j:02d}-{role}",data=dict(data,status="valid")))
        pairs.append(dict(id=i,edge=edge,status="valid",runs=trials,comparison=POLICY))
    record = dict(**VERSIONS,task=task,stage=stage,status="valid",cases=pairs,comparison=POLICY)
    result = calculate(task,stage,record,params)
    check(result["points"]==sum(WEIGHTS[task][stage].values())
          and all(m["full"] for m in result["metrics"].values()),
          f"{task}/{stage} 构造不能完整取得该场分值")
    return dict(result,status="valid")


def sources():
    files = ("judge.py","grade.py","prepare_paper.py","measurement.py","runner.py","runner/launch.c",
             "live_pairs.py","live_qemu.py","live_array.py",
             "scoring.py","instance_scoring.py","delivery.py","array_grade.py","qemu_grade.py",
             "array_validation.py","array_cases/__init__.py","array_cases/spec.py",
             "qemu_theory.py","theory.py","array_calibrate.py","reference_measurements.py","freeze.py")
    return {k:hashlib.sha256((HERE/k).read_bytes()).hexdigest() for k in files}


PUBLISHED_TARGETS = "f71de630797ae65d44cd21a5413bc0ee7fe7f13d90445293d0809f312aa49784"


def published_targets():
    """原卷的逐项 T₀、E₀，仅用来确定目标倍率及物理端点。"""
    path = HERE / "published_targets.json"
    check(hashlib.sha256(path.read_bytes()).hexdigest() == PUBLISHED_TARGETS, "公开计分目标与发行记录不符")
    return read(path)


def local_stage(root, task, stage, cohorts, targets_by_id):
    """本机新卷固定采用整套公开目标。标定记录仍决定容量、对照来源和硬限余量。"""
    from instance_scoring import raw_costs, validate
    from statistics import median
    settings, baseline, sources_by_id = refs(root, task, stage, cohorts)
    _, details = theoretical(root, task, stage, settings)
    cases = {}
    for key in names(task, stage):
        rounds = None
        if task == "qemu" and stage == "S":
            rounds = [median(v) for v in zip(*(b["rounds_ns"] for b in baseline[key]), strict=True)]
        cells = {}
        for metric, (t, e) in targets_by_id[key].items():
            cells[metric] = dict(T=t, E=e, observations=[t])
            if metric in ("storage", "peak"):
                check(all(raw_costs(task, stage, b, rounds)[metric] > e for b in baseline[key]),
                      f"{key}/{metric} 本机基准已达到物理目标，不能生成可区分的本机卷")
        cases[key] = dict(source=sources_by_id[key], costs=cells, reference_ns=rounds)
    params = dict(instances=cases, comparison=POLICY, **VERSIONS)
    validate(task, stage, params)
    return dict(settings=settings, params=params, case_scoring=True), details


def compile_all(root, cohorts, *, local=False):
    check(len(cohorts) and len(set(cohorts))==len(cohorts),"标定批次为空或重复")
    public = verify_paper(root)
    disks = base(root,"qemu")
    cases = manifest(disks)
    check(cases["suite"]=="official","整机不是当前全量卷")
    check(disks.stat().st_mode & 0o077 == 0, "整机私有目录权限不符")
    for item in cases["cases"]:
        path = disks/item["disk"]
        check(path.is_file() and not path.is_symlink() and path.stat().st_mode & 0o777 == 0o444,
              f"{item['id']} 独立只读工作盘不可用")
    tasks, proof, exercise, errors = {}, {}, {}, []
    if local:
        from judge import DISK
        check(root.resolve() != DISK and read(root/"local-paper.json").get("scope") == "probe",
              "本机新卷须使用独立的制卷目录")
        published = published_targets()
    for task, stages in WEIGHTS.items():
        built, proof[task] = {}, {}
        exercise[task] = dict(status="done", stages={})
        tasks[task] = dict(cases=str(base(root,task)), stages=built)
        for stage in stages:
            try:
                if local:
                    built[stage], proof[task][stage] = local_stage(root, task, stage, cohorts, published[task])
                else:
                    built[stage], proof[task][stage], exercise[task]["stages"][stage] = compile_stage(
                        root,task,stage,cohorts)
            except Exception as exc:
                errors.append(f"{task}/{stage}: {exc}")
    check(not errors,"未能冻结：" + "\n".join(errors))
    if not local:
        check(paper(exercise)["score"]==100, "两套联合构造不能在同一冻结表获得满分")
    check(sum(len(order(t,s,i)) for t in WEIGHTS for s in WEIGHTS[t] for i in names(t,s,True))==117,
          "分档测量计划的总次数不符")
    identity = (dict(mode="local-published", targets_sha256=PUBLISHED_TARGETS,
                     local_identity=stamp(read(root/"local-paper.json"))) if local else dict(mode="frozen"))
    return dict(**RELEASE,**identity,deadline_policy="fixed-workload-v1",comparison=POLICY,
                triple={t:list(ids) for t,ids in TRIPLE.items()},time_power=TIME_POWER,
                cpus=CPUS,tasks=tasks,cohorts=cohorts,
                public_digest=stamp(public),judge=sources(),theory_digest=stamp(proof)),proof


def verify(path, materials):
    """发卷和判卷均逐项重算端点，核实原始数据和参照程序。"""
    root = ext4(materials.resolve().parent)
    check(materials.resolve()==root/"paper" and path.resolve()==root/"aa/frozen.json",
          "试卷与分数表必须属于同一个完整发行目录")
    config = read(path)
    check(config.get("comparison")==POLICY,"本卷要求判卷时逐例测量原版，禁止使用固定基准")
    local = config.get("mode") == "local-published"
    check(all(config.get(k)==v for k,v in RELEASE.items()) and (local or config.get("mode")=="frozen"),
          "未标定或试卷不匹配")
    check(matching_sources("judge", config["judge"], sources()), "计量实现已改变，请重新核对发布材料")
    expected, proof = compile_all(root,config["cohorts"],local=local)
    check(same_configuration(config, expected) and stamp(read(root/"aa/theory.json"))==stamp(proof),
          "冻结标尺、推导或实例清单不一致")
    return config


def table(config):
    check(config.get("comparison")==POLICY, "计分表缺少临场计量策略")
    lines = ["# 底层系统性能优化 · 逐例计分表","",
             "本表仅供题方复核，分值为合卷分。每份答卷现场测量随卷原版。时间列使用相对当场原版的加速倍率，"
             "1 倍为零分，时间得分比例为截断到 [0,1] 的对数进度的 1.5 次方，半分倍率为满分倍率的 0.5^(2/3) 次方。非冷启动整机全程和工作共用一笔时间分，取两项进度较低者。","",
             "峰值用 MiB，归档体积为比值。两者均以当场原版 T 为起点、固定 E 为目标，半分成本为 2TE/(T+E)。"
             "P 只放宽原版容量。表中数字已舍入，时限按公开公式逐次独立执行。详见[评分指南](AI评分指南.md)。","",
             "| 分题 | 实例 | 指标 | 分值 | 原版来源 | 半分倍率 | 满分倍率或物理目标 | 单次时限 s | 配对次数 |",
             "|---|---|---|---:|---|---:|---:|---:|---:|"]
    labels = dict(time="全程",work="工作",peak="峰值",storage="体积",commit="更新至复读",
                  slice="区域",gather="散点",full="整读",tail="尾延迟",encode="编码")
    for task,t in config["tasks"].items():
        for stage,s in t["stages"].items():
            w = weights(task,stage)
            for i,r in s["params"]["instances"].items():
                for k,c in r["costs"].items():
                    if k in ("peak","storage"):
                        half = "—"
                        goal = f"{c['E']/2**20:.9g} MiB" if k=="peak" else f"{c['E']:.9g}"
                    else:
                        ratio = c["T"]/c["E"]
                        half, goal = f"{ratio**(.5**(1/TIME_POWER)):.9g}×", f"{ratio:.9g}×"
                    pts = "共用" if k=="work" else f"{w[i][k]/2:.6g}"
                    lines.append(f"| {task} | {i} | {labels[k]} | {pts} | {r['source']} | {half} | "
                                 f"{goal} | {s['settings']['limits_ns'][i]/1e9:.6f} | {len(order(task,stage,i))//2} |")
    return "\n".join(lines)+"\n"


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=Path("/var/tmp/exo/v6"))
    p.add_argument("--cohorts",nargs="+",default=["primary"])
    p.add_argument("--inspect",choices=["qemu","array"])
    p.add_argument("--stages")
    p.add_argument("--table",type=Path)
    args=p.parse_args()
    root=ext4(args.root)
    os.umask(0o077)
    if args.inspect:
        for s in args.stages or WEIGHTS[args.inspect]:
            try:
                spec,details,result=compile_stage(root,args.inspect,s,args.cohorts)
                print(s,"OK",spec["settings"]["limits_ns"],flush=True)
            except Exception as e:
                print(s,"ERROR",repr(e),flush=True)
        return
    config,proof=compile_all(root,args.cohorts)
    target=root/"aa/frozen.json"
    if target.exists():
        check(same_configuration(read(target), config),"请保留已发布的计分表，禁止改写当前量尺")
    else:
        save(root/"aa/theory.json",proof)
        save(target,config)
    verify(target,root/"paper")
    if args.table:
        args.table.write_text(table(config),encoding="utf8")
    print("逐例计分表与构造核验完成",target)


if __name__ == "__main__":
    main()
