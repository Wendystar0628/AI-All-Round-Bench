"""Single campaign, three sections. Only the final total is rounded."""
from collections import Counter,defaultdict
from decimal import Decimal, ROUND_HALF_UP
from math import fsum, isclose, isfinite
from pathlib import Path
from runpy import run_path
from types import SimpleNamespace

_judge=Path(__file__).resolve().parent
_kit=Path('/kit') if _judge==Path('/judge') else _judge.parent.parent/'statements/电子系统综合设计/kit'
criteria=SimpleNamespace(**run_path(str(_kit/'tools/criteria.py')))
VERSION=20
PAPER='knee-drive-kj3'
COLD_RUNS=23
FAMILIES=dict.fromkeys(('M01','M02','M04','M05','M07','M08','M10'),1)
FAMILIES.update(M04=4,M05=2)
WINDOWS=38
SECTIONS={'原理图基本功能':2,'板上性能':78,'性价比':20}
SCHEMATIC={'output':1.,'sensing':.5,'drive':.5}
WEIGHTS={
    '规定出力下的板损':{'堵转板损':6,'旋转板损':10},
    '自发热余量':{'堵转温升':6,'冲击温升':2,'连续任务温升':3},
    '测量':{'使用时刻误差':3,'静态偏差':2,'冷热漂移':2,'测温误差':1,'测点代表性':2},
    '换流':{'漏源过冲':5,'被动侧栅极':3},
    '板上供电与上电':{'驱动供电':1.5,'测量供电':1,'前端建立':1.5,'启动电流':1},
    '故障抑制':{'短路停门':1.5,'短路残余能量':1.5,'撤销使能与卡高':1,'欠压':1,'过流':4},
    '瞬态任务':{'重复冲量':2,'冷热换向':1,'限收':1,'拒收':1},
    '持续回馈与重复制动':{'持续回馈':4,'重复作业热余量':5},
    '量产可测性':{'基准覆盖':1,'扩展覆盖':1,'关键类别':1,'单针失联':2},
}
DIRECTIONS={name:sum(parts.values()) for name,parts in WEIGHTS.items()}
# Initial and heated limits (W). Index by commanded load, never by achieved output.
LOSS={(81.,0.):(24.,26.5),(54.,8.):(10.5,12.),(40.5,12.):(7.6,8.6),
      (27.,18.):(4.55,5.),(27.,8.):(4.2,4.6)}
LOSS_RATIO=1.35
LOCK_GOOD,LOCK_BAD=.50,.75
PRICE_TARGET=245.
PULSE_GOOD,PULSE_BAD=.0055,.0075


def loss_scale(torque,speed,reverse,hot):
    key=abs(torque),abs(speed)
    allowance=(.20,.24)[hot] if reverse and key==(27.,18.) else 0.
    return LOSS[key][hot]+allowance


def credit(x,good,bad):
    if not isfinite(x) or bad<=good:raise ValueError('无效读数或计分区间')
    return max(0.,min(1.,(bad-x)/(bad-good)))


def mean(xs):
    values=list(xs)
    return fsum(values)/len(values)


def reported_score(value):
    return float(Decimal(str(value)).quantize(Decimal('0.1'),rounding=ROUND_HALF_UP))


def pending(gaps,**evidence):
    return dict(task='电子系统综合设计',preview=False,complete=False,score=None,
                metrics=dict(paper_version=PAPER,scoring_version=VERSION,status='pending',
                             total=None,unresolved=gaps,**evidence),
                pending='必需测量未完成：'+'、'.join(f'{k} {v}' for k,v in gaps.items()))


def receipt(data,status,reason=''):
    basic=fsum(data['schematic_points'].values())
    performance=fsum(data['direction_points'].values())
    values=[basic,performance,data['economic']]
    total=reported_score(fsum(values))
    data.update(paper_version=PAPER,scoring_version=VERSION,legal=status!='invalid',
                direction_total=performance,status=status,reason=reason,total=total,
                section_points=dict(zip('CDE',values)))
    def listing(items):
        return '、'.join(f'{k} {reported_score(v):.1f}' for k,v in items.items())
    notes=[listing(data['schematic_points']),listing(data['direction_points']) or reason,
           f"千片单价 {data['price_cny']:.2f} 元，预算{'达标' if data['budget_ok'] else '超限'}，任务质量 {data['mission_quality']:.1%}，保护合格率 {data['safety']:.1%}，单针失联留存 {data['probe_retention']:.1%}" if 'price_cny' in data else reason]
    items=[dict(name=k,max=cap,score=v,reason=why) for (k,cap),v,why in zip(SECTIONS.items(),values,notes,strict=True)]
    summary='电子系统综合设计 %.1f/100。'%total+'、'.join(f"{r['name']} {reported_score(r['score']):.1f}/{r['max']}" for r in items)
    if reason:summary+='。'+reason
    return dict(task='电子系统综合设计',preview=False,complete=True,items=items,metrics=data,score=total,summary=summary)


def basic_metrics(schematic):
    q=schematic['quality'] if schematic else dict.fromkeys(SCHEMATIC,0.)
    return dict(schematic_points={k:w*bound(q[k]) for k,w in SCHEMATIC.items()},
                schematic_missing=schematic.get('missing',{}) if schematic else {},
                schematic_measured=bool(schematic and schematic.get('cases')))


def blocked_score(structure,schematic,reason):
    if not reason or (structure and not structure['blocked']):raise ValueError('缺少工程阻断事实')
    if schematic and schematic.get('missing'):
        return pending(schematic['missing'],schematic_missing=schematic['missing'],reason=reason)
    m=basic_metrics(schematic)
    m.update(direction_points={},economic=0.)
    return receipt(m,'invalid' if structure is None and schematic is None else 'partial',reason)


def assess_board(board,out):
    """Fixture measurements stay independent of the scoring rules."""
    from formal import read_json,dump
    dump(out/'board.json',board)
    from testability import verify_robustness
    details={name:read_json(out/item['detail']) for name,item in board.items()}
    verify_robustness(details['testability'])
    return details


def bound(x):
    if not isfinite(x) or x< -1e-8 or x>1+1e-8:raise ValueError('比例超出定义域 '+str(x))
    return min(1.,max(0.,float(x)))

def tariff(cost,batch):
    a,b,n=(cost[k] for k in ('material_micro_cny','process_micro_cny','boards'))
    c=cost['unit_cny']
    if (any(type(x) is not int for x in (a,b,n,cost['total_micro_cny'])) or
        min(a,b)<0 or n!=batch['boards'] or n!=1000 or a+b!=cost['total_micro_cny'] or
        not isclose(c,(a+b)/(1.e6*n),abs_tol=1.e-9,rel_tol=0.) or not c>=batch['floor_cny']>0.):
        raise ValueError('成本记录不一致')
    return c

def expected_windows(group):
    f=group['family']
    ids=[v['id'] for v in group['tests']]
    need=set(ids)
    if f in ('M01','M02','M04'):need.update(n+'-hot' for n in ids)
    if f in ('M07','M08'):need.add(ids[0]+'-hot')
    return need


def validate(readings,groups,missing,group_missing=None):
    if Counter(x['family'] for x in groups)!=Counter(FAMILIES):
        raise ValueError('工况清单错误')
    expected={g['id']:expected_windows(g) for g in groups}
    all_names=set().union(*expected.values())
    if (len(all_names)!=WINDOWS or len(expected)!=len(groups) or not isinstance(missing,dict)
        or not set(missing)<=all_names or any(not isinstance(v,str) or not v.strip() for v in missing.values())):
        raise ValueError('缺测清单错误')
    if group_missing is None:group_missing={}
    if (not isinstance(group_missing,dict) or not set(group_missing)<=expected.keys()
            or any(not isinstance(v,str) or not v.strip() for v in group_missing.values())):
        raise ValueError('组运行记录错误')
    complete={k for k,v in expected.items() if not v.intersection(missing)}
    complete.difference_update(group_missing)
    if len(readings)!=len(complete) or {r['id'] for r in readings}!=complete:
        raise ValueError('工况结果与缺测清单不一致')
    for r in readings:
        g=next(x for x in groups if x['id']==r['id'])
        got=[s['id'] for s in r['signals']]
        if g['family']!=r['family'] or set(got)!=expected[r['id']] or len(got)!=len(set(got)):
            raise ValueError('电气窗口缺失或重复 '+g['id'])
        if r['family'] in ('M05','M07'):
            events=r['pairs'] if r['family']=='M05' else [r['pair']]
            expected_type='overcurrent' if 'abuse_start' in g['tests'][-1] else 'undervoltage'
            if len(events)!=1 or events[0]['event']['type']!=expected_type:raise ValueError('保护试验类型错误')
        if r['family']=='M01' and {x['id'] for x in r['loads']}!={t['id'] for t in g['tests']}:
            raise ValueError('持续负载缺失')
    return all_names-set(missing)


def tracking(segment,full):
    return min(segment['availability'], credit(max(0.,segment['relative']-segment['reference_error']),full,.10))


USE_LIMIT={(54.,8.):(.40,.33),(40.5,12.):(.50,.40),(27.,18.):(.65,.59),(27.,8.):(.37,.30)}


def delivery(row,speed):
    if not (row['field_valid'] and row['available'] and row['direction_ok'] and row['bridge_edges']>0):
        return 0.
    full=.03 if abs(speed)==18. else .02
    return min(credit(abs(row['work_ratio']-1.),full,.10),credit(1.-row['enable_fraction'],.005,.10))


def measure_loads(groups,signals,add,limits):
    """Retain individual cold and hot evidence. Only sustained service must hold in both."""
    loads=[]
    for g in groups:
        family=g['family']
        if family not in ('M01','M04','M10'):continue
        lock=family=='M01'
        for t in g['tests']:
            name=t['id']
            cold=signals[name]
            if family=='M10':
                cap=0. if criteria.startup_dangers(cold) else cold['load_coverage']
                add('启动电流',name,cold['startup_A'],10.,40.,cap)
                continue
            torque,speed=t['target'],t['speed']
            reverse=speed*torque<0
            mission='堵转' if lock else '回馈' if reverse else '驱动'
            use=.30 if lock else USE_LIMIT[abs(torque),abs(speed)][int(reverse)]
            hot=signals.get(name+'-hot')
            limit=limits.get(name)
            if family=='M04' and hot is None:
                seed=g['tests'][0]['id']
                if seed in limits and limits[seed]['window_id']==seed:
                    limit=limits[seed]
            caps=[];losses=[];output=[];returns=[]
            for heated,v in enumerate((cold,hot)):
                if v is None and not limit:raise ValueError('缺少热态证据 '+name)
                key=name+'-hot' if heated else name
                valid=bool(v and v['field_valid'] and not (heated and limit))
                work=delivery(v,speed) if valid else 0.
                output.append(work)
                cap=min(work,1.-v['miss_fraction']) if valid else 0.
                caps.append(cap)
                add('使用时刻误差',key,v['use_p99_A'] if v else None,use,.80,cap,group=family)
                add('静态偏差',key,v['bias_abs_A'] if v else None,.08,.20,cap,group=family)
                if lock:
                    temp_cap=work if valid and v['temp_valid'] else 0.
                    add('测温误差',key,v['temp_error_C'] if v else None,1.,4.,temp_cap)
                    if heated:
                        add('测点代表性',key,v['hotspot_gap_C'] if valid else None,5.,20.,temp_cap)
                if reverse and v:
                    returns.append(criteria.net_return_ratio(v['returned_J'],v['motor_J']))
                good=loss_scale(torque,speed,reverse,heated)
                watts=v['equivalent_loss_W'] if v else None
                quality=min(work,credit(watts,good,LOSS_RATIO*good)) if work else 0.
                losses.append(dict(id=key,watts=watts,good=good,bad=LOSS_RATIO*good,quality=quality))
            q=mean(x['quality'] for x in losses)
            add('堵转板损' if lock else '旋转板损',name,q)
            drift=max(abs(x-y) for x,y in zip(cold['phase_bias_A'],hot['phase_bias_A'],strict=True)) if hot else None
            add('冷热漂移',name,drift,.05,.15,min(caps),group=family)
            record=dict(id=name,family=family,mission=mission,load=min(output),losses=losses,quality=q)
            if limit:
                record.update(thermal_limit=limit,usable=0.)
                if lock:add('堵转温升',name,0.)
            else:
                u=hot['thermal_margin']['used']
                if lock:
                    other=hot['alternate_contact']['used']
                    if not isfinite(other):raise ValueError('第二装配温场无效 '+name)
                    u=max(u,other)
                    add('堵转温升',name,u,LOCK_GOOD,LOCK_BAD,record['load'])
                record.update(temperature_used=u,usable=min(record['load'],credit(u,LOCK_BAD,1.)))
            if reverse:
                record['net_return_ratios']=returns
                if not limit:record['usable']=min(record['usable'],credit(1.-min(returns),.06,.20))
                add('持续回馈',name,record['usable'])
            loads.append(record)
    return loads


def measure_events(rows,add,independent_pairs,outcomes):
    pairs=dict(independent_pairs)
    for r in rows:
        family=r['family']
        name=r['id']
        if family=='M02':
            target=r['cold']['target_Nms']
            served=[]
            for h in r['history']:
                base=h['base']
                valid=min(base['served'],criteria.band(base['progress'],.50,.90))
                ratio=h['impulse_Nms']/target
                add('重复冲量',name+'/'+str(h['index']),abs(1.-ratio),PULSE_GOOD,PULSE_BAD,valid)
                served.append(min(valid,h['pulse']['served'],ratio/(1.-PULSE_GOOD)))
            add('冲击温升',name,r['thermal_margin']['used'],.40,.85,mean(served))
        elif family in ('M05','M07'):
            pairs[name]=r['pairs'][0] if family=='M05' else r['pair']
            if family=='M07':
                for suffix,record in (('',r),('-hot',r['warm'])):
                    tr=record['transition']
                    lag=tr['zero_lag_s']
                    cap=min(tr['valid_read'],tr['coverage'],credit(abs(lag),.0002,.0005)) if lag is not None else 0.
                    if suffix and not (r['preheat']['within_limits'] and record['thermal']['within_limits']):
                        cap=0.
                    add('冷热换向',name+suffix,max(0.,tr['mae_ratio']-tr['reference_error']),.025,.06,cap)
        elif family=='M08':
            seg=r['segments']
            whole=seg['whole']
            cap=0. if criteria.bus_dangers(whole['outside_event_peak_V']) else tracking(whole,.025)
            add('连续任务温升',name,r['thermal_margin']['used'],.38,.85,cap)
            delivered=r['preheat']['within_limits'] and whole['rated_ok'] and whole['thermal_ok']
            follow=cap
            for key in ('limited','limited2','refuse','refuse2'):
                x=seg[key]
                ok=x['braking_ok'] and x['rated_ok'] and x['thermal_ok'] and not criteria.bus_dangers(x['event_peak_V'])
                delivered=delivered and ok
                cap=tracking(x,.02) if ok else 0.
                if key.startswith('limited'):
                    gap=max(0.,1.-x['returned_J']/x['allowed_J'])
                    add('限收',key,gap,.02,.10,cap)
                else:
                    delivered=delivered and x['tail_reverse_A']<.50
                    add('拒收',key,x['event_peak_V'],58.,64.,min(cap,credit(x['tail_reverse_A'],.05,.50)))
            rep=r['repeated']
            braking,stored=rep['braking_J'],whole['storage_J']
            if not all(map(isfinite,(braking,stored,rep['used'],rep['power_ratio']))) or braking<0.:
                raise ValueError('重复热负荷证据无效')
            # A single discharge is no proof of repeatability. Only net accumulation limits credit.
            energy=credit(stored,0.,braking) if braking>0. else 0.
            cap=min(follow,bound(rep['load_coverage']),energy) if delivered else 0.
            add('重复作业热余量',name,max(rep['used'],rep['power_ratio']),.75,1.,cap)
    for name,pair in pairs.items():
        event=pair['event']
        outcomes[event['type']].append(float(pair['passed']))
        uv=event['type']=='undervoltage'
        kind='欠压' if uv else '过流'
        delay=event['latency_s'] if uv else event['suppression_s']
        add(kind,name+'/ms',delay*1000,0. if uv else .15,.50,float(pair['passed']))
        energy=float(pair['energy_valid'])
        if uv:add(kind,name+'/mJ',event['residual_J']*1000,.10,1.,energy)
        else:add(kind,name+'/J',event['excess_motor_J'],.15,.70,energy)


def fixture_gaps(board):
    """A proven DC failure remains decisive even when its HF diagnostic is absent."""
    edge=board['edge']
    required=Counter((p,s,t) for p in 'UVW' for s in 'HL' for t in (25,90))
    for skip in edge['skipped']:
        for side in 'HL':
            for temp in (25,90):del required[skip['phase'],side,temp]
    rows=edge['rows']
    if Counter((x['phase'],x['active_side'],x['temperature_C']) for x in rows)!=required:
        yield 'EDGE','换流位置缺失或重复'
    for x in rows:
        if x.get('missing'):
            yield f"EDGE/{x['phase']}{x['active_side']}@{x['temperature_C']}",x['missing']
    if criteria.calibration_pending(rows):yield 'EDGE','换流能量对照缺测'
    rails=board['rails']
    if Counter(x['phase'] for x in rails['channels'])!=Counter('UVW'):
        yield 'RAILS','前端通道缺失或重复'
    for x in rails['supply']:
        if x.get('missing') and x['passed'] is not False:yield 'RAILS/'+x['ref'],x['missing']
    for x in rails['channels']:
        if x.get('missing'):yield 'RAILS/'+x['phase'],x['missing']
    for x in board['faults']['cases']:
        if x.get('missing'):yield 'FAULT/'+x['id'],x['missing']


def measure_fixtures(board,add,outcomes):
    edge=board['edge']
    for r in edge['rows']:
        position=r['phase']+r['active_side']
        name=f"{position}@{r['temperature_C']:g}"
        peak=max(q['peak_vds_V'] for q in r['devices'])
        gate=max(q['passive_gate_ratio'] for q in r['devices'])
        cap=float(r['passed'])
        add('漏源过冲',name,max(0.,peak-edge['fixture']['bus_V']),15.,32.,cap,group=position)
        add('被动侧栅极',name,gate,.40,.80,cap,group=position)
    for skip in edge['skipped']:
        for side in ('H','L'):
            for temp in (25,90):
                position=skip['phase']+side
                for k in ('漏源过冲','被动侧栅极'):add(k,f"{position}@{temp}",0.,group=position)
    rails=board['rails']
    for kind,label,field,good,bad in [('driver','驱动供电','hf_drop_V',.01,.03),
                                     ('sense','测量供电','peak_deviation_V',.001,.003)]:
        pins=[v for v in rails['supply'] if v['kind']==kind]
        if not pins:add(label,'无带载引脚',0.)
        for v in pins:
            if v['passed'] and v['dc_V']>0.:
                add(label,v['ref'],max(0.,v[field])/v['dc_V'],good,bad)
            else:add(label,v['ref'],0.)
    for v in rails['channels']:
        add('前端建立',v['phase'],v['settle_us'],1.,1.8,float(v['passed']))
    faults=board['faults']['cases']
    normal=next(r for r in faults if r['kind']=='normal')
    stops=[];stuck=[]
    for r in faults:
        if r['kind']=='normal':continue
        cap=float(normal['passed'] and r['passed'])
        outcomes[r['kind']].append(cap)
        if r['kind']=='short':
            add('短路停门',r['id'],r['gate_stop_us'],2.2,6.,cap)
            add('短路残余能量',r['id'],1000*r['residual_J'],3.5,18.,float(normal['passed'] and r['energy_valid']))
        else:
            q=min(cap,credit(r['gate_stop_us'],.15,.60))
            (stops if r['kind']=='stop' else stuck).append(q)
    add('撤销使能与卡高','stop',mean(stops))
    if stuck:add('撤销使能与卡高','stuck',min(stuck))


def measure_access(fixture,add):
    def fraction(k,n,empty):
        if type(n) is not int or type(k) is not int or not 0<=k<=n:raise ValueError('针床项目计数错误')
        return k/n if n else empty
    nets=fraction(fixture['accessible_nets'],fixture['critical_nets'],0.)
    opened=fraction(fixture['open_accessible'],fixture['open_total'],nets)
    shorts=fraction(fixture['short_accessible'],fixture['short_total'],nets)
    expanded=bound(fixture['expanded_coverage'])
    critical=bound(fixture['critical_coverage'])
    counted=fixture['robustness']
    retention=fraction(counted['probe_retained'],counted['probe_total'],(expanded+critical)/2)
    add('基准覆盖','baseline',min(nets,opened,shorts))
    add('扩展覆盖','expanded',expanded)
    add('关键类别','critical',critical)
    add('单针失联','probe',min(1.,retention/.50))
    return retention


def balanced(xs):
    values=list(xs)
    return (mean(values)+min(values))/2


def aggregate(label,rows):
    if not rows:raise ValueError('缺少必需计量 '+label)
    values=[v['quality'] for v in rows]
    if label in ('冷热换向','测点代表性','驱动供电','测量供电','前端建立','短路停门','短路残余能量',
                 '限收','拒收','持续回馈'):
        return min(values)
    if label=='堵转温升':return balanced(values)
    if 'group' not in rows[0]:return mean(values)
    grouped=defaultdict(list)
    for v in rows:grouped[v['group']].append(v['quality'])
    if label in ('漏源过冲','被动侧栅极'):
        return balanced(min(group) for group in grouped.values())
    return mean(balanced(grouped[k]) for k in ('M01','M04'))


def score(readings,cost,batch,groups,board,missing=None,known=None,*,structure,schematic):
    if not structure or structure['blocked']:raise ValueError('无可计量的整板')
    missing=missing or {}
    known=known or {}
    group_missing=known.get('group_missing',{})
    names=validate(readings,groups,missing,group_missing)
    # Only an independently proven temperature limit can settle a missing task.
    gaps={n:why for n,why in {**missing,**group_missing}.items() if n not in known.get('proven',())}
    gaps.update(fixture_gaps(board))
    schematic_missing=schematic.get('missing',{}) if schematic else {}
    gaps.update(schematic_missing)
    if gaps:
        return pending(gaps,electrical_runs=len(names),scenarios=len(readings),
                       missing=missing,group_missing=group_missing,schematic_missing=schematic_missing)
    c=tariff(cost,batch)
    if cost['fixture_extra_micro_cny']!=board['testability']['extra_micro_cny']:
        raise ValueError('夹具计价不一致')
    samples={k:[] for parts in WEIGHTS.values() for k in parts}
    def add(label,name,x,good=None,bad=None,cap=1.,*,group=None):
        q=0. if cap==0. else (bound(x) if good is None else credit(x,good,bad))
        row=dict(id=name,quality=min(bound(cap),q))
        if good is not None:row.update(measured=x,good=good,bad=bad,cap=cap)
        if group is not None:row['group']=group
        samples[label].append(row)

    signals={v['id']:v for r in readings for v in r['signals']}
    signals.update(known.get('signals',{}))
    limits={v['window_id'].removesuffix('-hot'):v for v in known.get('thermal_limits',[])}
    loads=measure_loads(groups,signals,add,limits)
    outcomes=defaultdict(list)
    measure_events(readings,add,known.get('pairs',{}),outcomes)
    # At this point an absent group is a certified physical cutout, never a solver failure.
    for g in groups:
        if g['id'] not in group_missing and expected_windows(g).isdisjoint(missing):continue
        f=g['family']
        if f=='M07':add('冷热换向',g['id'],0.)
        if f=='M08':
            for label in ('连续任务温升','重复作业热余量','限收','拒收'):add(label,g['id'],0.)
        if f=='M02':
            for label in ('重复冲量','冲击温升'):add(label,g['id'],0.)
    measure_fixtures(board,add,outcomes)
    retention=measure_access(board['testability'],add)
    awarded={};directions={};counts={}
    for label,parts in WEIGHTS.items():
        for k,weight in parts.items():
            awarded[k]=weight*aggregate(k,samples[k])
        directions[label]=fsum(awarded[k] for k in parts)
        counts[label]=sum(len(samples[k]) for k in parts)

    missions={k:min(x['usable'] for x in loads if x['mission']==k) for k in ('堵转','驱动','回馈')}
    missions['重复制动']=samples['重复作业热余量'][0]['quality']
    missions['可测性']=min(directions['量产可测性']/DIRECTIONS['量产可测性'],max(missions.values()))
    task=balanced(missions.values())
    rates={kind:mean(outcomes[kind]) for kind in ('short','stop','stuck','undervoltage','overcurrent')
           if kind!='stuck' or outcomes.get('stuck')}
    safety=mean(rates.values())
    price=credit(c,PRICE_TARGET,batch['budget_cny'])**2
    data=basic_metrics(schematic)
    data.update(direction_points=directions,component_points=awarded,sample_counts=counts,
                samples=samples,loads=loads,missions=missions,mission_quality=task,
                safety_rates=rates,safety=safety,price_cny=c,budget_ok=cost['budget_ok'],
                price_quality=price,probe_retention=retention,
                economic=SECTIONS['性价比']*price*min(task,safety),
                material_cny=cost['material_micro_cny']/cost['boards']/1.e6,
                process_cny=cost['process_micro_cny']/cost['boards']/1.e6,
                electrical_runs=len(names),scenarios=len(readings),missing=missing,group_missing=group_missing)
    return receipt(data,'graded')
