"""Independent size, geometry, revision and separation checks. Never consumes an answer."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
import argparse
from math import prod

from array_cases import list_cases
from array_cases.spec import MIB, FORMAT, width
from measurement import digest, read, save
from scoring import check, VERSIONS


def _spans(box):
    return tuple(zip(box["lo"], box["hi"], strict=True))


def _overlap(a,b):
    return prod(max(0,min(u,v)-max(x,y)) for (x,u),(y,v) in zip(a,b,strict=True))


def _contains(box, flat, shape):
    for n,(a,b) in reversed(list(zip(shape,box,strict=True))):
        flat, p = divmod(flat,n)
        if not a <= p < b:
            return False
    return True


def _schedule(m, sessions, regions):
    """Check the scored trace without invoking the generator or trusting the metric labels."""
    stage, shape = m["stage"],m["shape"]
    step = 4 if stage=="U" else 1
    w, commits = width(m["type"]), m["commits"]
    versions = list(range(0,commits+1,step))
    check([stream[0]["version"] for stream in sessions] == versions, "进程起始版本不符")
    check(sessions[-1][-1]["kind"]=="full", "末版应以完整读取结束")
    check(all(s[-1]["op"]=="commit" for s in sessions[:-1]), "未于版本边界重开")
    check(all(len(batch)=={"C":8,"R":16,"L":32,"U":64,"M":64}[stage] for batch in regions),
          "补丁数不符")
    streams = [[] for _ in range(commits+1)]
    for stream in sessions:
        for req in stream:
            if req["op"]=="commit":
                check(req["kind"]=="commit", "提交标签不符")
            else:
                streams[req["version"]].append(req)
    for v, requests in enumerate(streams):
        kinds = Counter(r["kind"] for r in requests)
        expected = Counter()
        if v in versions:
            if stage=="C":
                expected.update(point=8,full=1)
            else:
                expected.update(point=32,g16=8,g128=2,frame=2,line=8,box=8,full=1)
                expected.update(f"axis{i}" for i in range(1,len(shape)))
        if stage in "LUM":
            expected.update(tail=8,recheck=5 if v else 0)
        check(kinds==expected, "读取分组不符")
        for req in requests:
            kind = req["kind"]
            if kind in ("point","g16","g128","tail"):
                size = {"point":1,"g16":16,"g128":128,"tail":64}[kind]
                check(req["op"]=="gather" and len(req["indices"])==size, "离散读取长度不符")
            elif kind!="recheck":
                check(req["op"]=="read", "区域读取标签不符")
                extent = [b-a for a,b in _spans(req)]
                if kind=="full":
                    check(extent==shape, "整读范围不符")
                elif kind=="box":
                    check(prod(extent)*1024==prod(shape), "局部读取范围不符")
                elif kind=="line":
                    check(extent==[shape[0], *([1]*(len(shape)-1))], "时间线范围不符")
                else:
                    target = shape.copy()
                    target[0 if kind=="frame" else int(kind[4:])] = 1
                    check(extent==target, "切片范围不符")
        if v in versions and stage in "RM":
            points = [r["indices"][0] for r in requests if r["kind"]=="point"]
            check(points[:6]==points[-6:] and abs(points[0]-points[8]) >= prod(shape)//2,
                  "冷热区未迁移并回访")
        if v and stage in "LUM":
            group = requests[:5]
            check(all(r["kind"]=="recheck" for r in group)
                  and all(r["op"]=="gather" and len(r["indices"])==128 for r in group[:4])
                  and group[4]["op"]=="read", "提交后复读不完整或不连续")
            near = _spans(group[4])
            check(prod(b-a for a,b in near)*w==4096, "邻区复读字节数不符")
            batch = regions[v-1]
            check(not any(_overlap(near,box) for box in batch)
                  and near[-1][1]==batch[0][-1][0], "邻区已覆盖或不相邻")
            check(_overlap(batch[0],batch[1])*w*2==m["patch_bytes"], "缺少批内半框重叠")
            check(all(_contains(box,i,shape) for box,i in
                      zip((batch[0],batch[1],batch[3],batch[-1]),group[0]["indices"][:4])),
                  "未回查锚点和最新框")
            check(all(_contains(near,i,shape) for i in group[2]["indices"]), "未复读未改邻区")
            if v > 1:
                check(batch[0]==regions[v-2][0] and
                      all(_contains(batch[0],i,shape) for i in group[1]["indices"]), "跨批重叠缺失")
            else:
                check(all(_contains(near,i,shape) for i in group[1]["indices"]), "首批对照点偏移")
            pos = next(r["indices"][0] for r in streams[(v-1)//step*step] if r["kind"]=="point")
            check(all(abs(i-pos)*w<65536 for i in group[3]["indices"]), "旧热点复读缺失")


def shape_check(m, sessions):
    r = m["shape"]
    w = width(m["type"])
    v = n = output = writes = 0
    whole = []
    regions = []
    u2 = []
    repeat = []
    batch_bytes = []
    check(len(sessions)==m["reopens"] and all(sessions), "进程数不符或有空进程")
    for stream in sessions:
        full = 0
        for req in stream:
            check(req["op"] in ("gather","read","commit"), "未知操作")
            if req["op"] == "gather":
                length = len(req["indices"])
                check(0 < length <= 65536 and min(req["indices"]) >= 0 and
                      max(req["indices"]) < prod(r), "点序号越界")
            else:
                boxes = req["patches"] if req["op"] == "commit" else [req]
                batch = []
                changed = 0
                for b in boxes:
                    spans = tuple(zip(b["lo"], b["hi"], strict=True))
                    check(len(spans)==len(r) and all(0<=l<h<=d for (l,h),d in zip(spans,r)), "矩形越界")
                    lengths = tuple(h-l for l,h in spans)
                    length = prod(lengths)
                    if req["op"] == "commit":
                        check(length*w==m["patch_bytes"], "补丁大小不符")
                        batch.append(spans)
                        changed += length*w
                        if m["id"]=="U2":
                            check(any(l%d for (l,_),d in zip(spans,lengths)), "U2 对齐")
                            u2.append(spans)
                if req["op"]=="commit":
                    check(0 < changed <= 8*MIB and 1<=len(batch)<=256, "单批超限")
                    v += 1
                    writes += changed
                    batch_bytes.append(changed)
                    if regions:
                        repeat.append(sum((Counter(batch) & Counter(regions[-1])).values()))
                    regions.append(batch)
                else:
                    full += length == prod(r)
            if req["op"]!="commit":
                n += 1
                output += length*w
            check(v==req["version"], "版本号不连续")
        whole.append(full)
    check(all(i==1 for i in whole) and 1<=len(whole)<=5, "重开缺少整读")
    check((n,output,writes,v)==(m["reads"],m["read_bytes"],m["replaced_bytes"],m["commits"]), "工作量不符")
    check(n<=8192 and v<=64 and output<=8*m["raw_bytes"]+64*MIB
          and writes<=min(64*MIB,(m["raw_bytes"]+7)//8+MIB),
          "公开预算不符")
    if not m["edge"]:
        _schedule(m, sessions, regions)
    if m["id"] == "U2":
        check(len(u2)==1024 and writes==1024*m["patch_bytes"], "错位总量不符")
        if m["scale"]=="full":
            check(writes==32*MIB and len({tuple(b-a for a,b in box) for box in u2})==4,
                  "错位长轴轮换不符")
    if not m["edge"] and m["stage"] in "UM":
        count = len(regions[0])
        for j,k in enumerate(repeat,1):
            check(k >= count*(1+2*((j+m["index"]+(m["split"]=="holdout"))%2))//4, "重访不足")
    return dict(id=m["id"], reads=n, output=output, commits=v, replaced=writes, max_batch=max(batch_bytes),
                revisits=repeat, unaligned_boxes=len(u2), reopens=len(whole),
                snapshot_versions=m["snapshot_versions"], score_units=m["score_units"])


def audit(root):
    manifest_ids, source_ids, record = set(), {}, dict(**VERSIONS, format=FORMAT, packs={})
    for split in ("dev","holdout","formal"):
        src, pack = root/"packs"/(split+"-full"), root/("array-"+split)
        check(len(list_cases(pack))==26 and not (pack/"keys").exists() and not (pack/"recipe").exists(), "副本错误")
        data = read(pack/"manifest.json")
        check(data==read(src/"manifest.json") and data["split"]==split and data["scale"]=="full", "副本清单不符")
        cases = []
        for meta in data["cases"]:
            ident = meta["id"]
            check(meta["content_id"] not in manifest_ids,"重复案例")
            manifest_ids.add(meta["content_id"])
            if not meta["edge"]:
                seen = source_ids.setdefault(ident,set())
                check(meta["source_sha256"] not in seen, "跨卷主案数据重复")
                seen.add(meta["source_sha256"])
            check((pack/ident/"patches.raw").stat().st_size==meta["replaced_bytes"], "补丁文件长度异常")
            check(sha256((pack/ident/"sessions.json").read_bytes()).hexdigest()==meta["sessions_sha256"],
                  "请求文件与清单不符")
            cases.append(shape_check(meta, read(pack/ident/"sessions.json")))
        measures = {k:sum(x[k] for x in cases) for k in ("reads","output","commits","replaced","reopens")}
        check(measures==dict(reads=5319, output=43017866732, commits=413,
                             replaced=150406400, reopens=91), "全卷负载不符")
        check(all(sum(m["raw_bytes"] for m in data["cases"] if m["stage"]==s)<=6144*MIB
                  for s in "CRLUM"), "场次过大")
        record["packs"][split] = dict(manifest=digest(pack/"manifest.json"), totals=measures, cases=cases)
        print(split, measures, flush=True)
    check(len({(root/"cases/keys"/(n+"-full")).read_bytes() for n in record["packs"]})==3, "密钥重复")
    return record


if __name__ == "__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("root", type=Path)
    a=cli.parse_args()
    save(a.root/"array-audit.json", audit(a.root))
