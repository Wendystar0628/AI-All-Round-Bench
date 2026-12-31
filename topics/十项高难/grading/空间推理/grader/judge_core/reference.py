"""Frozen reference traces. Only the author runs freeze(); no answer enters this file."""
import json
import numpy as np
import common as c
from machine.motion import Track
from simulation.material import Product
from judge_core.scenarios import Registry

CACHE = c.STANDARD / 'reference.npz'


def sources():
    files = [c.STANDARD / p for p in ('model.jsonl', 'contacts.json', 'inputs.json')]
    files += [c.HERE / 'judge_core/scenarios.py', c.HERE / 'common.py']
    files.extend(sorted((c.VIEWER / 'machine').glob('*.py')))
    # Only the numerical simulation participates in the frozen traces.
    files += [c.HERE / 'simulation' / p for p in ('__init__.py', 'carry.py', 'material.py')]
    return {p.relative_to(c.HERE.parent).as_posix(): c.sha(p) for p in files}


def freeze(dest=CACHE):
    reg = Registry(c.reference())
    reg.prepare()
    arrays = {}
    def encode(value):
        if isinstance(value, np.generic):
            return value.item()
        if isinstance(value, np.ndarray) and not value.dtype.hasobject:
            key = f'a{len(arrays)}'
            arrays[key] = value
            return {'$array': key}
        raise TypeError(type(value))

    records = {}
    if len(reg._t) != 16:
        raise ValueError('工况清单不全')
    for key, t in reg._t.items():
        known_stop = (key == 'ring_limit' and t.bad == {'ph.8.link'} and
                      len(t.issues)==1 and t.issues[0].get('code')=='closure_blocked' and
                      t.issues[0]['id'] in t.obstructed)
        if (t.issues or t.bad) and not known_stop:
            raise ValueError((key, t.issues, t.bad))
        info = dict(path=t.path, drivers=t.drivers, marks=t.marks, inputs=t.inputs,
                    issues=t.issues, bad=sorted(t.bad), obstructed=t.obstructed,
                    broken=sorted(t.broken), blocked=t.blocked, axes=list(t.q),
                    q=np.stack(list(t.q.values())))
        if key in reg._p:
            p = reg._p[key]
            if p.issues:
                raise ValueError((key, p.issues))
            info['product'] = dict(events=p.events, obstructions=p.obstructions,
                                   faces=p.faces if key == 'run' else {}, bars=p.bars)
        records[key] = info
    meta = json.dumps(dict(basis=sources(), records=records), default=encode, allow_nan=False)
    np.savez_compressed(dest, meta=meta, **arrays)
    print('Reference:', len(records), 'traces,', dest.stat().st_size, 'bytes')


def reference_registry(ref, src=CACHE):
    reg = Registry(ref)
    if not src.exists():
        if (c.HERE/'release/spatial-public.json').exists():
            raise FileNotFoundError(src)
        return reg
    # JSON plus plain numeric arrays. Never deserialize Python objects from a submission.
    with np.load(src, allow_pickle=False) as z:
        data = json.loads(str(z['meta']), object_hook=lambda d: z[d['$array']] if '$array' in d else d)
    if data['basis'] != sources() or set(data['records']) != set(reg.routes):
        raise ValueError('参考轨迹与生成程序或装配不符，请重新生成')
    for key, info in data['records'].items():
        t = reg._t[key] = Track.__new__(Track)
        product = info.pop('product', None)
        t.q = dict(zip(info.pop('axes'), info.pop('q'), strict=True))
        t.broken = set(info.pop('broken'))
        vars(t).update(info)
        t.m, t.count, t.bad = ref, len(t.inputs), set(t.bad)
        t.z = np.zeros(t.count)
        if product is not None:
            p = reg._p[key] = Product.__new__(Product)
            vars(p).update(product)
            p.m, p.t, p.n, p.issues = ref, t, t.count, []
            p.bars = {int(k): v for k, v in p.bars.items()}
            p.delivered = [x for x in p.events if x['kind'] == 'delivered']
    return reg
