"""array endpoints, computed from manifest geometry, with no candidate execution.

All costs are conditional on the declared service model. The necessary floor
is diagnostic. The scored target is the cost of a single constructive schedule.
Use array_schedule / array_targets for the current workload.
"""
import argparse
from collections import defaultdict
from itertools import product
from math import ceil, fsum, prod, sqrt
from pathlib import Path
from statistics import geometric_mean, mean

from array_cases.spec import EDGE, MIB, width


def check(condition, message):
    if not condition:
        raise ValueError(message)


MEASURED = {
    "C": ("storage",),
    "R": ("gather", "slice", "full"),
    "L": ("gather", "slice", "full", "encode", "commit", "peak", "tail"),
    "U": ("storage", "gather", "slice", "full", "commit", "tail"),
    "M": ("storage", "gather", "slice", "full", "encode", "commit", "peak", "tail"),
}
STAGE_NS = 120_000_000_000

KIB = 1024
PAGE = 4096
NS = 10**9


def divup(n, d):
    return (n+d-1)//d


def rounded(n, unit=PAGE):
    return ceil(n/unit)*unit


def fixed_bits(n):
    return (n-1).bit_length()


def representation(m, key_period):
    """Count a reversible base representation, not an encoder. All arithmetic is integer."""
    n, t, w, f, r = m["raw_bytes"], m["shape"][0], width(m["type"]), m["family"], m["irregular_run"]
    b = 8*w
    units = n//w
    if m["edge"]:
        return dict(header=64,period=len(EDGE)*w)
    if f=="N":
        return dict(header=64, verbatim=n)
    # One directory for random access to base blocks and one for their exceptions.
    parts = dict(header=128, directory=16*divup(n,65536))
    def sparse(count):
        return divup((b+6)*count//64,8)

    def difference(count, run):
        chunks = 256//run if run else 1
        choices = 7
        if run:
            choices *= 5**(chunks-1)*(2*(run-2))**chunks
        bits = b*3//4 + fixed_bits(choices) + 256*(b//4)
        return divup(divup(bits,8)*count,256)

    if f=="A":
        # Each of seven shifted copies explicitly carries its rotation and its independent low bits.
        parts.update(original=n//8, offsets=7*3*4, residual=(units//8)*sum(range(2,9))//8)
    if f=="P":
        parts.update(sparse=sparse(units))
    if f=="D":
        parts.update(high_and_low=difference(units,r))
    if f=="T":
        parts.update(first=n//t, low=(n-n//t)//2)
        if r:
            groups=4096//(r*w)
            bits=fixed_bits(7*(2*r)**groups)
            parts.update(exceptions=((n-n//t)//4096)*divup(bits,8))
    if f=="M":
        # One fixed-width record per four tiles. In the low-memory stage both residual
        # tiles fit verbatim, so there is no need to identify the temporal one at all.
        # The C inventory has three independently permuted groups in every
        # 256 KiB (4x32 + 4x16 + 4x16). L retains the older 4x64 KiB group.
        groups_per_tile = 3 if m["stage"] == "C" and r else 1
        parts.update(choice_bytes=groups_per_tile*(n//(4*65536)), sparse=sparse(units//4),
                     difference=difference(units//4,r), noise=n//4)
        if m["stage"]=="L":
            parts.update(literal=n//4)
        else:
            parts.update(temporal=n//8+divup(n,2*t), presence=divup(groups_per_tile*(n//t//65536),8))
    if f=="V":
        frames=divup(t,key_period)
        parts.update(keys=frames*(n//t), low_and_residual=divup((t-frames)*(n//t)*12,32))
    check(len(parts)>2,"未知数组族")
    return parts


def information_floor(m):
    """Injective fixed-size classes. Initial version only. The model has no external dictionary."""
    f,n,t,w=m["family"],m["raw_bytes"],m["shape"][0],width(m["type"])
    b,words=w*8,n//w
    # P gives at least 2^(b-1) distinct nonzero words for each choice of position.
    # D keeps all low bits and a free high seed per group. T also keeps the first frame.
    if f=="N":
        return n
    if f=="A":
        bits=(words//8)*sum(range(2,9))
    elif f=="P":
        bits=(words//64)*(6+b-1)
    elif f=="D":
        bits=words*(b//4)+(words//256)*(3*b//4)
    elif f=="T":
        bits=(words+words//t)*(b//2)
    elif f=="M":
        bits=n*2+words//4*(b//2+b//4)+(words//256)*(6+b-1)
    elif f=="V":
        # In the 24-bit range at least eight distinct rounded offsets survive clipping.
        bits=(words//t)*32+(words-words//t)*11
    else:
        raise ValueError("未知输入族")
    return divup(bits,8)


def commit_requests(sessions):
    """U can have several commits in a single open process."""
    return [req for seq in sessions for req in seq if "patches" in req]


def log_sizes(m, sessions):
    # Literal, zero or repeated word. Even inverse patches are fully charged as literals.
    # No old contents need to be read to classify the patch.
    sizes = [0]
    for req in commit_requests(sessions):
        boxes = req["patches"]
        if m["family"]=="N":
            sizes.append(0)
            continue
        added = 16+sum(104+(m["patch_bytes"],0,width(m["type"]),m["patch_bytes"])[i%4]
                       for i in range(len(boxes)))
        sizes.append(sizes[-1]+added)
    return sizes


# Serial service prices. Numbers are explicit hypotheses, in ns, bytes and MiB/s.
RATES = dict(load=7000, emit=7200, cold=3200, hot=8200, ram=24*1024)
FIXED, CALL, BOOT = 32000, 7000, 750000
CODEC = {"N": (0,0), "P": (6800,10000), "D": (5400,9000), "T": (6600,10000),
         "M": (4000,7000), "V": (3800,4500), "A": (3000,5000)}
TILE = 65536
CHUNK = 8*MIB


def svc(n, rate):
    return ceil(n*NS/(rate*MIB)) if rate else 0


def transfer(n, how, calls=1):
    if not n:
        return 0
    return svc(n, RATES[how])+max(calls,divup(n,CHUNK))*CALL


def range_bytes(req, m):
    w = width(m["type"])
    if req["op"]=="gather":
        return len(req["indices"])*w, len({i*w//TILE for i in req["indices"]})
    dims = m["shape"]
    sizes = [h-l for h,l in zip(req["hi"],req["lo"])]
    axis = len(dims)-1
    while axis>0 and sizes[axis]==dims[axis]:
        axis -= 1
    span = prod(sizes[axis:])*w
    runs = prod(sizes[:axis])
    return runs*span, min(divup(m["raw_bytes"],TILE), runs*divup(span+TILE-1,TILE))


def hot_windows(m, patches):
    """Count dirty windows exactly, including non-contiguous strides and crossed boundaries."""
    shape = m["shape"]
    strides = [width(m["type"])*prod(shape[j+1:]) for j in range(len(shape))]
    # A row is contiguous. Splitting it only at the last axis gives an exact union.
    dirty = set()
    for b in patches:
        if m["stage"]=="M" and len(shape)==2:
            # A tile is 16x16 words. Two U64 tiles share one page.
            (y,x),(h,w)=b["lo"],b["hi"]
            dirty.update((i*(shape[1]//16)+j)//2 for i in range(y//16,divup(h,16))
                         for j in range(x//16,divup(w,16)))
            continue
        axes = tuple(zip(b["lo"], b["hi"], strides))
        l,h,w = axes[-1]
        for coords in product(*(range(a*d,b*d,d) for a,b,d in axes[:-1])):
            x = sum(coords)
            dirty.update(range((x+l*w)//PAGE,(x+h*w-1)//PAGE+1))
    pages = sorted(dirty)
    options = []
    for power in range(12):
        window = PAGE<<power
        touched = len({i>>power for i in pages})
        options.append((window, touched))
    return options


def raw_update(m, options, resident, buffer):
    """Optimal fixed power-of-two writeback windows in the stated schedule family."""
    def price(w, k):
        volume = w*k
        return transfer(volume,"hot",k)+(0 if resident else transfer(volume,"load",k))
    return min((price(w,k),w,k) for w,k in options if w<=buffer)


def aggregate(stamps):
    """One disjoint classification of the service times, matching case_metrics."""
    groups = defaultdict(list)
    for k, _, ns in stamps:
        if k in ("point", "g16", "g128"):
            key = "gather"
        elif k in ("line", "frame", "box") or k.startswith("axis"):
            key = "slice"
        elif k in ("recheck", "commit"):
            key = "commit"
        else:
            check(k in ("full", "tail"), f"未知计量类别 {k}")
            key = k
        groups[key].append(ns)
    tail = groups.pop("tail", [])
    out = {key: fsum(ns) for key, ns in groups.items()}
    if tail:
        check(len(tail) >= 3, "尾延迟请求不足")
        out["tail"] = geometric_mean(sorted(tail, reverse=True)[:3])
    return out


def cone_bytes(m, req, period):
    """Cardinality of the union of periodic stencil ancestors of a rectangular query."""
    shape = m["shape"]
    lo,hi = req["lo"],req["hi"]
    cells=0
    for left in range(lo[0]//period*period, hi[0], period):
        last = min(left+period, hi[0])-1
        span = [b-a for a,b in zip(lo[1:],hi[1:])]
        for t in range(last,left-1,-1):
            cells += prod(span)
            if t>left:
                axis = (t-1)%len(span)
                span[axis] = min(shape[axis+1],span[axis]+2)
    return cells*width(m["type"])


def v_gather(m, indices, period, *, blocked=False):
    """Exact predecessor union for the periodic three-point stencil, counted by 4 KiB slabs."""
    dims = m["shape"][1:]
    frame = prod(dims)
    strides = [prod(dims[i+1:]) for i in range(len(dims))]
    seen = set()
    pages = set()
    todo = [divmod(i,frame) for i in set(indices)]
    while todo:
        t,p = todo.pop()
        if (t,p) in seen:
            continue
        seen.add((t,p))
        # One page of original values or one aligned part of the packed 12-bit stream.
        if blocked:
            z,offset=divmod(p,dims[1]*dims[2])
            y,x=divmod(offset,dims[2])
            pages.add((t//period,z,y//16,x//16))
        else:
            pages.add((t,p//1024))
        if t % period:
            axis = (t-1)%len(dims)
            stride = strides[axis]
            size = dims[axis]
            x = p//stride % size
            for step in (-1,0,1):
                todo.append((t-1,p+((x+step)%size-x)*stride))
    return len(seen),len(pages)


def slab_boxes(m,period,req):
    """One V brick spans four frames, a single z plane and a 16x16 patch."""
    t,z,y,x=m["shape"]
    check(period==4 and all(a%b==0 for a,b in zip((t,z,y,x),(4,1,16,16))),"扩散砖尺寸不匹配")
    block=16*16*(32+3*12)//8
    dims=(z,y,x)
    for left in range(req["lo"][0]//4*4, req["hi"][0],4):
        last=min(left+4,req["hi"][0])-1
        extents=[]
        for axis,(size,unit) in enumerate(zip(dims,(1,16,16))):
            pad=int(any(step%3==axis for step in range(left,last)))
            a=req["lo"][axis+1]
            b=req["hi"][axis+1]
            tiles=sorted({(i%size)//unit for i in range(a-pad,b+pad)})
            runs=1+sum(u+1!=v for u,v in zip(tiles,tiles[1:]))
            extents.append((len(tiles),runs))
        nt=last-max(left,req["lo"][0])+1
        count=prod(v[0] for v in extents)
        # File order is period, z, tile-y, tile-x. A complete tile row
        # meets its successor with no padding. Stop at the plane boundary
        # so a read never requires more than one live compressed plane.
        calls_per_z = (extents[1][1] if extents[2][0] == x//16
                       else extents[1][0]*extents[2][1])
        calls=extents[0][0]*calls_per_z
        yield left,last,nt,count*block,calls


def stencil_stripes(m,req,period):
    """Compact route. Retain a whole selection if it fits, otherwise advance by z with two halos."""
    t,z,y,x=m["shape"]
    slab=y*x*68//8
    ns=0
    for left,last,nt,size,calls in slab_boxes(m,period,req):
        start=last-nt+1
        # Only the tile stripe along z need stay live for each single-frame sweep.
        if size<=3*slab:
            ns+=transfer(size,"load",calls)
        else:
            # Stream in z order. A cyclic predecessor may require rereading both end stripes.
            ns+=nt*transfer(size+2*slab,"load",calls+2)
        for u in range(start,last+1):
            q=dict(lo=[u,*req["lo"][1:]],hi=[u+1,*req["hi"][1:]])
            decoded=cone_bytes(m,q,period)
            if size > 3*slab and any(step%3 == 0 for step in range(left,u)):
                # Count even a second decode of both cyclic z boundary planes.
                decoded += 2*(u-left+1)*y*x*width(m["type"])
            ns+=svc(decoded,CODEC["V"][1])+svc(decoded,RATES["ram"])
    return ns


def compact_difference(m,req):
    """One directory of high predictors, low quarters grouped in 16x16 tiles."""
    desc=representation(m,1)["high_and_low"]-m["raw_bytes"]//4
    a,b,c=[divup(h,u)-l//u for u,l,h in zip((1,16,16),req["lo"],req["hi"])]
    q=prod(h-l for l,h in zip(req["lo"],req["hi"]))*width(m["type"])
    low=a*b*c*16*16*(width(m["type"])//4)
    return (transfer(desc,"load",divup(desc,256*KIB))+transfer(low,"load",a*b)+
            svc(q,CODEC["D"][1])+svc(q,RATES["ram"]))


def region_cost(m,req,period):
    """Bound narrow reads by the requested coordinates, including stencil dependencies."""
    f=m["family"]
    if f=="N" and len(m["shape"])==2:
        # Read the intersecting tiles by rows. Buffer only the current 16 output rows.
        a,b=[divup(h,16)-l//16 for l,h in zip(req["lo"],req["hi"])]
        return transfer(a*b*2048,"load",a*divup(b*2048,256*KIB))+svc(a*b*2048,RATES["ram"])
    if f=="V":
        return stencil_stripes(m,req,period)
    if f=="D":
        return compact_difference(m,req)
    return float("inf")


def temporal_pages(m,indices):
    """Coalesce points per logical 4 KiB group in each of the two T streams."""
    w = width(m["type"])
    frame_words = prod(m["shape"][1:])
    check(frame_words*w % PAGE == 0, "时间组不可跨帧")
    # High words are indexed by the position *inside* the frame. The low
    # half and that group's fixed-size exception record are adjacent on disk.
    high = {(i%frame_words)*w//PAGE for i in indices}
    low = {i*w//PAGE for i in indices}
    return len(high) + len(low)


def temporal_strips(m,req):
    """One bounded T strip at a time, including the corresponding high frame."""
    w, r = width(m["type"]), m["irregular_run"]
    units = PAGE//w
    desc = divup(fixed_bits(7*(2*r)**(units//r)),8) if r else 0
    frame_bytes = m["raw_bytes"]//m["shape"][0]
    q = prod(b-a for a,b in zip(req["lo"],req["hi"]))*w
    # A window may join neighbouring C-order rows. It must start at an
    # integral logical page and may not straddle the frame boundary.
    options = []
    h = PAGE
    while h <= min(256*KIB,frame_bytes):
        check(frame_bytes%h == 0, "时间窗不可跨帧")
        count = aligned_count(m["shape"],req,h//w)
        low = h//2 + (h//PAGE)*desc
        high = h//2
        check(low+high+h <= 3*256*KIB, "码窗与输出空间不足")
        options.append(transfer(low*count,"load",count)+transfer(high*count,"load",count)
                       +svc(h*count,CODEC["T"][1])+svc(q,RATES["ram"]))
        h *= 2
    return min(options)


def classification(m):
    """Upper cost of the generic identification work, including ambiguous mixed blocks."""
    n,f,t=m["raw_bytes"],m["family"],m["shape"][0]
    sample=min(n,MIB)
    bound=transfer(sample,"load",4)+svc(5*sample,RATES["ram"])
    out=dict(sample_ns=bound)
    if f=="A":
        # The image invariant is checked from the high plane only.
        out["rotation_ns"]=svc(2*65*7*(n//16),RATES["ram"])
    if f=="M" and m["stage"]=="L":
        # Two independent tests on each tile in the current input buffer, then at most
        # 4*3 distinct ordered pairs. The remaining two slots keep their original order.
        out.update(comparison_ns=svc(2*n,RATES["ram"]),cover_ns=n//(4*TILE)*12*10)
    elif f=="M":
        # Classes of exact normalized high planes per group. A 4-way bitset cover
        # resolves ties, including components seen in exactly one temporal frame.
        groups=(3 if m["irregular_run"] else 1)*(n//(4*TILE*t))
        checks=groups*t**4
        out.update(block_pass_ns=transfer(n,"load",groups*t*4),
                   comparison_ns=svc(n*(t+5),RATES["ram"]),cover_ns=checks*10)
    return out


def compact_scan(m, base, q):
    """A compact streaming alternative, using no cached full frame across requests."""
    n,f = m["raw_bytes"],m["family"]
    dec=CODEC[f][1]
    load=base
    extra_calls=0
    if f=="T":
        load += n//2
        extra_calls=m["shape"][0]
    unpack=svc(n,dec)
    if f=="M" and m["stage"]=="L":
        # The two literal tiles only need a copy. The other half is exactly one
        # sparse tile and one ordinary difference tile per fixed record.
        unpack=svc(n//4,CODEC["P"][1])+svc(n//4,CODEC["D"][1])+svc(n//2,RATES["ram"])
    return transfer(load,"load",divup(load,256*KIB)+extra_calls)+unpack+svc(q,RATES["ram"])


def aligned_count(shape,req,words):
    """Exact count of aligned logical windows touching a rectangle, without scanning its cells."""
    check(words>0 and prod(shape)%words==0,"分段长度不能整除数组")
    axis=len(shape)-1
    while axis>0 and words>=shape[axis]:
        check(words%shape[axis]==0,"分段跨越不整齐的行")
        words//=shape[axis]
        axis-=1
    check(shape[axis]%words==0,"分段边界不整齐")
    lo,hi=req["lo"],req["hi"]
    prefix=prod(hi[j]-lo[j] for j in range(axis))
    return prefix*(divup(hi[axis],words)-lo[axis]//words)


def compact_windows(m,req,q,base,buffer):
    """Stream in C order through three fixed buffers. Only the current box is known."""
    f,w,n=m["family"],width(m["type"]),m["raw_bytes"]
    check(m["stage"]=="L" and f in "PNTM","分段适用范围错误")
    if f=="M":
        parts=representation(m,1)
        payload=base-parts["header"]-parts["directory"]-parts["choice_bytes"]
        groups=n//(4*TILE)
        check(payload%groups==0 and payload//groups<=buffer and 4*TILE<=buffer,
              "单遍混合布局不适配工作区")
        k=aligned_count(m["shape"],req,4*TILE//w)
        size=k*TILE
        return (transfer(k*(payload//groups),"load",k)+svc(size,CODEC["P"][1])+
                svc(size,CODEC["D"][1])+svc(2*size,RATES["ram"])+svc(q,RATES["ram"]))
    options=[]
    h=PAGE
    while h<=buffer:
        k=aligned_count(m["shape"],req,h//w)
        v=k*h
        if f=="P":
            packed,bits=divmod(h//w//64*(w*8+6),8)
            check(bits==0 and h%(64*w)==0,"稀疏分段需精确字节边界")
            charge=transfer(k*packed,"load",k)
        elif f=="T":
            check(not m["irregular_run"] and (n//m["shape"][0])%h==0,"时间分段超出规则")
            # Each touched segment reads both the canonical high half and local low half.
            charge=2*transfer(v//2,"load",k)
        else:
            charge=transfer(v,"load",k)
        options.append(charge+svc(v,CODEC[f][1])+svc(q,RATES["ram"]))
        h*=2
    return min(options)


def _by_plane(changes):
    """Acceleration of the *accounting* only. Service still pays for every comparison."""
    index = defaultdict(list)
    for change in changes:
        for j, box in enumerate(change["patches"]):
            for a in range(box["lo"][0], box["hi"][0]):
                index[a].append((box, j%4))
    return index


def gather_sources(m,sessions,i,indices,index_by_plane=None):
    """Count distinct visible base points and literal lookups, using only committed boxes."""
    unique=list(dict.fromkeys(indices))
    if i==0 or m["family"]=="N":
        return unique,0
    if index_by_plane is None:
        index_by_plane = _by_plane(commit_requests(sessions)[:i])
    base=[]
    literals=0
    for index in unique:
        point=[]
        value=index
        for dim in reversed(m["shape"]):
            value,x=divmod(value,dim)
            point.append(x)
        point.reverse()
        for b,kind in reversed(index_by_plane.get(point[0], ())):
            if all(lo<=x<hi for lo,x,hi in zip(b["lo"],point,b["hi"],strict=True)):
                literals+=int(kind in (0,3))
                break
        else:
            base.append(index)
    return base,literals


def overlay(m, sessions, i, req, compact):
    """Price a compact log index and literals without retaining all past values."""
    if not i or m["family"]=="N":
        return 0
    boxes = [(j%4 in (0,3),box) for change in commit_requests(sessions)[:i]
             for j,box in enumerate(change["patches"])]
    if req["op"]=="gather":
        return len(req["indices"])*len(boxes)*3
    calls=size=filled=0
    for literal,box in boxes:
        if all(a<d and b>c for a,b,c,d in zip(req["lo"],req["hi"],box["lo"],box["hi"])):
            axes=2 if compact and m["family"]=="V" else 1
            planes=prod(min(box["hi"][j],req["hi"][j])-max(box["lo"][j],req["lo"][j])
                        for j in range(axes))
            volume=planes*(m["patch_bytes"]//prod(box["hi"][j]-box["lo"][j] for j in range(axes)))
            filled+=volume
            if literal:
                calls+=planes
                size+=volume
    # Load at most one cross-section of each literal at a time, in output order.
    return (transfer(size,"load",calls) if compact else 0)+svc(filled,RATES["ram"])+len(boxes)*50


def workspace(m, batch, sizes, sessions):
    """A bounded construction for encode, read and commit. Buffers are reused across calls."""
    n,f = m["raw_bytes"],m["family"]
    compact = m["stage"] in "LM"
    if compact:
        # Fixed-offset codes need no resident per-tile array. Store variable directories in the file.
        fixed=dict(runtime=704*KIB,descriptors=32*KIB,stack=64*KIB,
                   directory=96*KIB,log_index=64*KIB)
        if f!="N":
            metadata=sum(16+sum(104+(width(m["type"]) if j%4==2 else 0)
                                for j in range(len(req["patches"]))) for req in commit_requests(sessions))
            check(metadata<=fixed["log_index"],"日志索引超过常驻预算")
        # Two alternating time levels, each with at most three neighbouring
        # planes. In four frames the dependence axis rotates at most once per axis.
        planes = 6*prod(m["shape"][-2:])*width(m["type"]) if f=="V" else 0
        active=defaultdict(int)
        if f!="N":
            for change in commit_requests(sessions):
                for j,box in enumerate(change["patches"]):
                    if j%4 in (0,3):
                        axes = 2 if f == "V" else 1
                        ranges=[range(box["lo"][a],box["hi"][a]) for a in range(axes)]
                        size=m["patch_bytes"]//prod(map(len,ranges))
                        for plane in product(*ranges):
                            active[plane]+=size
        overlay_bytes=rounded(max(active.values(),default=0))
        slabs=3*prod(m["shape"][-2:])*68//8 if f=="V" else 0
        headers=representation(m,1)["high_and_low"]-n//4 if f=="D" else 0
        read_buffer=max(3*256*KIB+planes+slabs,headers+512*KIB)+overlay_bytes
        transient=max(read_buffer,rounded(batch)+256*KIB)
        return dict(**fixed,transient=transient),dict(payload=rounded(batch),planes=planes,active=overlay_bytes,
                        slabs=slabs,headers=headers,buffer=256*KIB,room=0,kind="striped")
    # Cache decisions at open may use only the observed format and the public maxima.
    # Reserve space for 8 MiB of driver data and 64 MiB of values plus all 64 box lists.
    reserve = 48*MIB + 8*MIB + 64*MIB + rounded(64*(16+256*104))
    if f=="V":
        reserve += 2*(n//m["shape"][0])
    if f=="A":
        reserve += 2*n
    return dict(reserve=reserve),dict(payload=rounded(batch),planes=0,canonical=0,buffer=CHUNK,
              room=m["memory_bytes"]-reserve,kind="cached")


def service(m, sessions, sizes, base, dirty, period, budgets):
    """One complete trajectory for every scored axis, without fitting an individual request."""
    n,f = m["raw_bytes"],m["family"]
    stage = m["stage"]
    enc,dec = CODEC[f]
    room = budgets["room"]
    compact = budgets["kind"]=="striped"
    buf=budgets["buffer"]
    idx = 64 if f=="N" else 128+16*divup(n,TILE)
    support = 0
    if compact:
        # Source strips for the predictor and temporal exemplars are reread in encode.
        support={"V":n*3,"T":n-n//m["shape"][0]}.get(f,0)
    local_mix = f=="M" and stage=="L"
    split_streams = f=="T" or (f=="M" and not local_mix)
    recognition=classification(m)
    identify=sum(recognition.values())
    stores=n//(4*TILE)+2 if local_mix else divup(base,buf)
    encode = (BOOT+identify+transfer(n+support,"load",divup(n+support,buf))
              +transfer(base,"cold",stores)+svc(n,enc))
    floors = dict(encode=max(1,n/96))
    stats, low, updates, schedules = [], [], [], []
    elapsed = encode
    version = 0
    committed = []
    by_plane = {}
    for seq in sessions:
        initial_version = version
        cached = False
        cached_raw = n<=room
        cache_ok = cached_raw or base<=room
        directory=min(idx,96*KIB) if compact else idx
        logs=min(sizes[version],64*KIB) if compact else sizes[version]
        restart = BOOT + transfer(directory+logs,"load",version+1)+svc(logs,RATES["ram"])
        elapsed += restart
        for req in seq:
            kind = req["kind"]
            v = req["version"]
            check(v == version + (kind=="commit"), f"版本不连续 {m['id']}")
            t = FIXED
            if kind=="commit":
                patches=req["patches"]
                changed=len(patches)*m["patch_bytes"]
                # Receive the entire batch, pay for all boxes, comparisons and placement.
                t += transfer(changed+len(patches)*104,"load")+svc(changed,RATES["ram"])+len(patches)*500
                if f=="N":
                    rw,win,count = raw_update(m, dirty[version], cached, buf)
                    detail = dict(policy="rewrite",window=win,count=count,hot=cached,traffic=count*win)
                    t += rw
                else:
                    extra = sizes[v]-sizes[version]
                    t += transfer(extra,"cold",divup(extra,buf))+transfer(128,"hot")
                    t += svc(changed,RATES["ram"])
                    detail = dict(policy="log",added=extra,hot=cached)
                version = v
                committed.append(req)
                if f != "N":
                    by_plane = _by_plane(committed)
                updates.append(dict(**detail, payload=changed, commit_ns=t+restart/len(seq)))
                minimum = changed/96
            else:
                q,k = range_bytes(req,m)
                minimum = q/96
                t += transfer(q,"emit",divup(q,buf))
                if req["op"]=="gather":
                    count = len(req["indices"])
                    points,literals=gather_sources(m,sessions,version,req["indices"],by_plane)
                    ops,pages = (v_gather(m,points,period,blocked=compact)
                                 if f=="V" and not (cached and cached_raw)
                                 else (len(points),len(points)*(2 if split_streams else 1)))
                    if f=="N" and len(m["shape"])==2 and compact:
                        cols=m["shape"][1]
                        pages=len({((j//cols//16)*(cols//16)+(j%cols)//16)//2 for j in req["indices"]})
                    if compact and f=="T" and stage=="M":
                        pages=temporal_pages(m,points)
                    t += transfer(8*count,"load")+count*90+ops*40
                    if not cached:
                        unit=2176 if f=="V" and compact else PAGE
                        t += transfer(pages*unit,"load",pages)+pages*900
                        if compact and f=="D":
                            hdr=budgets["headers"]
                            t+=min(transfer(hdr,"load",divup(hdr,buf)),
                                   transfer(len(points)*PAGE,"load",len(points))+len(points)*900)
                    if compact and literals:
                        t += transfer(literals*width(m["type"]),"load",literals)
                    if sizes[v]:
                        t += overlay(m,sessions,v,req,compact)
                else:
                    whole=q==n
                    if compact and f in ("V","D"):
                        scan=region_cost(m,req,period)
                    elif compact:
                        scan=compact_scan(m,base,q)
                    else:
                        scan=transfer(base,"load")+svc(n,dec)
                    copies=2 if split_streams else 1
                    if f=="V":
                        touched=cone_bytes(m,req,period)
                        # A slab spans at most one whole tile in each contiguous run.
                        calls=k*min(40,period**3)
                        amount=min(n,calls*TILE)
                    else:
                        touched=min(n,k*TILE)
                        calls=k*copies
                        amount=copies*touched
                    selective = transfer(amount,"load",calls)+svc(touched,dec)
                    if compact:
                        if stage=="L":
                            selective=min(selective,compact_windows(m,req,q,base,buf))
                        elif f in ("V","D"):
                            selective=scan
                        elif f=="N" and len(m["shape"])==2:
                            selective=region_cost(m,req,period)
                        if f=="T" and stage=="M":
                            selective=temporal_strips(m,req)
                    if cached and cached_raw:
                        t += svc(q,RATES["ram"])
                    elif cached:
                        decoded=touched if f=="V" else q
                        t += svc(decoded,dec)+svc(decoded,RATES["ram"])
                    elif cache_ok and (whole or scan<=selective):
                        t += scan + svc(n if cached_raw else base,RATES["ram"])
                        cached=True
                    else:
                        t += scan if whole else min(scan,selective)
                    if sizes[v]:
                        t += overlay(m,sessions,v,req,compact)
            elapsed += t
            stats.append((kind,v,t+restart/len(seq)))
            low.append((kind,v,max(1,minimum)))
        schedules.append(dict(version=initial_version, last_version=version,
                              restart_ns=restart, resident=cached,
                              kind=("raw" if cached_raw else "coded") if cached else "stream",
                              requests=len(seq)))
    check(abs(encode+fsum(t for _,_,t in stats)-elapsed) < .01, "开闭分摊不守恒")
    costs = dict(encode=encode)
    if stage!="C":
        costs.update(aggregate(stats))
        floors.update(aggregate(low))
    tails = [ns for k,_,ns in stats if k=="tail"]
    return dict(costs=costs, floors=floors, elapsed=elapsed, period=period,
                tail_sum_ns=fsum(tails), tail_count=len(tails),
                updates=updates, budgets=budgets, recognition=recognition, sessions=schedules)



def _limits(m):
    n = m["raw_bytes"]
    extra = divup(n, 8) + 8*MIB
    capacity = m.get("saved_bytes", n+extra)
    scratch = m.get("work_bytes", capacity+extra)
    deadline = NS + divup(n*NS, (64 if m["stage"]=="C" else 32)*MIB)
    check(divup(n, 8) <= capacity <= n+extra and capacity <= scratch <= capacity+extra,
          f"{m['id']} 容量超出公开范围")
    return capacity, scratch, min(deadline, m.get("encode_limit_ns", deadline))


def _trace(m, sessions):
    """Check the time axis before indexing the archive versions."""
    check(m["raw_bytes"] == prod(m["shape"])*width(m["type"]), "形状与字长不符")
    check(0 < len(sessions) <= 6 and all(sessions), "缺少完整重开轨迹")
    if m["edge"]:
        return
    step = 4 if m["stage"] == "U" else 1
    check(len(sessions) == m["commits"] // step + 1, "重开次数改变")
    v = rechecks = 0
    tails = defaultdict(int)
    full = []
    for j, seq in enumerate(sessions):
        check(v == j*step, "重开时版本不符")
        for req in seq:
            kind = req["kind"]
            if rechecks:
                check(kind == "recheck", "写后复读中断")
                if rechecks == 1:
                    check(req["op"] == "read" and range_bytes(req, m)[0] == PAGE,
                          "写后区域复读必须为 4 KiB")
                else:
                    check(req["op"] == "gather" and len(req["indices"]) == 128,
                          "写后散点复读必须为 128 点")
                rechecks -= 1
            elif kind == "commit":
                v += 1
                check(req["op"] == "commit" and req["patches"], "提交缺少载荷")
                if m["stage"] in "LUM":
                    rechecks = 5
            elif kind == "full":
                full.append(v)
            elif kind == "tail":
                check(len(req["indices"]) == 64, "尾延迟请求长度改变")
                tails[v] += 1
            else:
                check(kind != "recheck", "多余复读")
            check(req["version"] == v, "请求版本不符")
    check(v == m["commits"] and not rechecks and full == list(range(0,v+1,step)),
          "版本、复读或整读未覆盖")
    if m["stage"] in "LUM":
        check(all(tails[i] == 8 for i in range(v+1)), "尾延迟未覆盖全部版本")


def _audit_bounds(m, sessions, sizes, base):
    """Extra U reopen checks. Bound all candidate versions, independently of sampling.

    A fresh process can always use the uncached point path followed by a
    complete scan for the small rectangle. No part of this is a score cost.
    """
    if m["stage"] != "U":
        return {}
    n, f = m["raw_bytes"], m["family"]
    idx = 64 if f == "N" else 128 + 16*divup(n, TILE)
    depth = {"V": 40, "T": 2}.get(f, 1)
    bounds = {}
    for seq in sessions:
        for req in seq:
            v = req["version"]
            if req["kind"] != "recheck" or v % 4 == 0:
                continue
            if v not in bounds:
                bounds[v] = BOOT + transfer(idx + sizes[v],"load",v+1) + svc(sizes[v],RATES["ram"])
            q, _ = range_bytes(req,m)
            ns = FIXED + transfer(q, "emit")
            if req["op"] == "gather":
                count = len(req["indices"])
                pages = count * depth
                ns += transfer(8*count, "load") + count*90 + pages*40
                ns += transfer(pages*PAGE, "load", pages) + pages*900
            else:
                ns += transfer(base, "load") + svc(n,CODEC[f][1]) + svc(n,RATES["ram"])
            if sizes[v]:
                ns += overlay(m,sessions,v,req,False)
            bounds[v] += ns
    check(max(bounds.values(),default=0) <= m.get("audit_ns",5*NS), "中间快照复读超时")
    return {str(v): ns for v, ns in bounds.items()}


def array_schedule(meta, sessions):
    """One auditable schedule built from the input shapes and ordered requests.

    Pass saved_bytes to validate against the final storage cap. Without that
    field only the wide capacity P is checked. No observed score is an input.
    """
    m = meta
    _trace(m, sessions)
    cap, scratch, max_encode = _limits(m)
    source = "saved_bytes" if "saved_bytes" in m else "P"
    if m["edge"]:
        row = _boundary(m, sessions, cap, scratch, max_encode)
        check(row["elapsed_ns"] <= m.get("limit_ns", STAGE_NS), "边界案超过实例限时")
        return dict(row, edge=True, targets={}, capacity_source=source, work_bytes=scratch)
    n, stage = m["raw_bytes"],m["stage"]
    commits = commit_requests(sessions)
    sizes=log_sizes(m,sessions)
    dirty = [hot_windows(m, req["patches"]) for req in commits] if m["family"]=="N" else []
    batch = max(len(req["patches"])*m["patch_bytes"] for req in commits)
    footprint,budgets=workspace(m,batch,sizes,sessions)
    period=4 if m["family"]=="V" else 1
    layout=representation(m,period)
    base=sum(layout.values())
    length=base+sizes[-1]
    room=budgets["room"]
    if room and min(n,base)<=room:
        footprint["resident"]=n if n<=room else base
    peak=rounded(sum(footprint.values()))
    check(length<=cap and peak<=m["memory_bytes"] and room>=0,
          f"{m['id']} 理论轨迹超限，归档 {length}/{cap}，内存 {peak}/{m['memory_bytes']}")
    route=service(m,sessions,sizes,base,dirty,period,budgets)
    check(route["costs"]["encode"]<=max_encode, f"{m['id']} 理论编码超时")
    check(route["elapsed"]<=m.get("limit_ns",STAGE_NS), f"{m['id']} 理论轨迹超过实例限时")
    costs = dict(route["costs"], storage=length/n, peak=peak)
    targets = {key: costs[key] for key in MEASURED[stage]
               if key != "storage" or m["family"] != "N"}
    check(all(v>0 for v in targets.values()), "理论目标必须为正数")
    keys = [k for k in targets if k not in ("storage","peak")]
    return dict(id=m["id"],family=m["family"],edge=False,raw_bytes=n,saved_bytes=cap,
                audit_bounds_ns=_audit_bounds(m,sessions,sizes,base),
                capacity_source=source, targets=targets, elapsed_ns=route["elapsed"],encode_ns=costs["encode"],
                work_bytes=scratch,encode_limit=max_encode,peak=peak,footprint=footprint,
                max_bytes=length,min_bytes=information_floor(m),layers_bytes=sizes,layout=layout,trajectory=route,
                costs={k:route["costs"][k] for k in keys},floors={k:route["floors"][k] for k in keys})


def array_targets(meta, sessions):
    """units: ns, peak bytes, dimensionless archive ratio. Edge cases earn no points."""
    return array_schedule(meta, sessions)["targets"]


def _boundary(m, sessions, cap, scratch, deadline):
    """Bound the unscored case with order-preserving gather and live driver buffers."""
    n,w=m["raw_bytes"],width(m["type"])
    base=sum(representation(m,1).values())
    enc=BOOT+transfer(n,"load")+svc(n,3000)+transfer(base,"cold")
    elapsed=enc
    peak=0
    size=base
    for stream in sessions:
        elapsed+=BOOT+transfer(size,"load")+svc(n,3000)
        for req in stream:
            elapsed+=FIXED
            if req["op"]=="commit":
                check(len(req["patches"])==1 and m["patch_bytes"]==w,"边界案单点不符")
                size+=4+w
                elapsed+=transfer(104+w,"load")+transfer(4+w,"cold")
            else:
                count=len(req.get("indices",[]))
                peak=max(peak,rounded(2*MIB+n+count*(8+w)))
                elapsed+=transfer(count*8,"load")+count*130+transfer(count*w or n,"emit")
    check(len(sessions)==5 and size==base+(4+w)*64 and size<=cap<=scratch
          and peak<=m["memory_bytes"] and enc<=deadline,"边界案构造不合规")
    return dict(id=m["id"],elapsed_ns=elapsed,encode_ns=enc,encode_limit=deadline,
                max_bytes=size,saved_bytes=cap,peak=peak,processes=len(sessions)+1)


def array_case(m, pack, config):
    from array_grade import limits
    from measurement import read
    cap, scratch, deadline = limits(m, config["F_bytes"][m["id"]])
    if m["family"] == "A" and m["scale"] == "full":
        high=(pack/m["id"]/"source.raw").read_bytes()[1::2]
        first=b"".join(high[o:o+256] for o in range(0,len(high)//2,512) if (o//512)%512<256)
        check(len(first)==m["raw_bytes"]//16 and first.count(max(first))==65,"原始高位平移依据有变")
    limit_ns = config.get("limits_ns",{}).get(m["id"], STAGE_NS)
    return array_schedule(dict(m, saved_bytes=cap, work_bytes=scratch, encode_limit_ns=deadline,
                               limit_ns=limit_ns),
                          read(pack/m["id"]/"sessions.json"))


def boundary(m, pack, config):
    return array_case(m, pack, config)


def array_limit(stage, pack, config):
    from array_grade import stage_cases, validate_config
    metas=stage_cases(pack,stage)
    validate_config(metas,config)
    rows=[array_case(m,pack,config) for m in metas if not m["edge"]]
    edge=boundary(next(m for m in metas if m["edge"]),pack,config)
    seconds=(edge["elapsed_ns"]+sum(r["elapsed_ns"] for r in rows))/NS
    check(seconds < 120, f"{stage} 模型超时 {seconds}")
    return dict(cases=rows, edge=edge, elapsed_upper_s=seconds,
                targets={r["id"]:r["targets"] for r in rows})


def calculate(qemu, array, budgets):
    from measurement import read
    from qemu_grade import manifest
    from qemu_theory import targets
    from scoring import VERSIONS
    qcases=manifest(qemu)["cases"]
    qtargets=targets()
    check({c["id"] for c in qcases} == qtargets.keys(), "整机清单不符")
    return dict(**VERSIONS, model="service-6", rates=RATES,
                codec={k:list(v) for k,v in CODEC.items()}, qemu=qtargets,
                array={s:array_limit(s,array,read(budgets/s/"config.json")) for s in MEASURED})


def record_theory(path, data):
    """A replay can check the existing derivation but must never change a frozen input."""
    from measurement import read, save
    if path.exists():
        check(read(path)==data, "推导输入或结果改变，请在新目录制作，保留原有证据")
    else:
        save(path,data)


if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("root",type=Path)
    cli.add_argument("--split",choices=["dev","holdout","formal"],default="formal")
    a=cli.parse_args()
    q={"dev":"development","holdout":"holdout","formal":"official"}[a.split]
    report=calculate(a.root/f"qemu-{q}", a.root/f"array-{a.split}",a.root/f"{a.split}-size")
    record_theory(a.root/("theory.json" if a.split=="formal" else f"theory-{a.split}.json"),report)
    print("逐例理论构造已计算。")
