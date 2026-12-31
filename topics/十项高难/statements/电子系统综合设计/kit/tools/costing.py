"""Uniform batch-price calculation. All money is integral micro-yuan until display."""
import math
from collections import defaultdict,Counter
from formal import *

def nesting(w,h,tariff):
    W=tariff['panel_w_mm']-2*tariff['margin_mm']
    H=tariff['panel_h_mm']-2*tariff['margin_mm']
    margin=tariff['gap_mm']
    def count(x,y):
        return (math.floor((W+margin+1e-9)/(x+margin)),math.floor((H+margin+1e-9)/(y+margin)))
    fit=[(*count(w,h),0),(*count(h,w),90)]
    nx,ny,angle=max(fit,key=lambda v:v[0]*v[1])
    if nx*ny<1:raise Incomplete('工艺费用表未覆盖板形')
    return (nx,ny,angle)

def calculate(d,folder=None):
    cat=d.cat
    batch=cat.batch['boards']
    lev=d.stack['id'];proc=cat.process[lev]
    items=[];process=[]
    left,bottom,right,top=d.outline.bounds
    # Round outwards to a 0.1 mm production grid.
    w=math.ceil((right-left)*10-.0001)/10
    h=math.ceil((top-bottom)*10-.0001)/10
    nx,ny,angle=nesting(w,h,proc)
    panels=math.ceil(batch/(nx*ny))
    sides=set();joints=places=0
    live=defaultdict(list)
    for part in d.byref:
        live[part.pid].append(part)
        if part.kind not in ('mount','port','tim'):
            places+=1
            joints+=len(part.pads)
            sides.add('B' if part.back else 'F')
    for pid,parts in sorted(live.items()):
        qty=len(parts)*batch
        tier,price=cat.price(pid,qty)
        items.append(dict(part_id=pid,refs=' '.join(p.ref for p in parts),per_board=len(parts),
            batch_qty=qty,tier=tier,unit_micro_cny=price,total_micro_cny=qty*price))
    def charge(code,unit,count,price=None):
        rate=proc[code+'_micro_cny'] if price is None else price
        if type(rate) is not int or rate<0:raise Incomplete('加工费率错误 '+code)
        process.append(dict(process=code,unit=unit,count=count,unit_micro_cny=rate,total_micro_cny=rate*count))
    charge('panel','panel',panels)
    charge('setup','batch',1)
    charge('side','batch_face',len(sides))
    charge('placement','placement',places*batch)
    charge('joint','joint',joints*batch)
    charge('test','board',batch)
    from testability import evaluate
    fixture=evaluate(d,None,folder)
    extra=fixture['extra_micro_cny']
    charge('probe_fixture','board',batch,extra)
    charge('holes','via',batch*d.vias,cat.batch['via_micro_cny'])
    if not 0<=d.pad_vias<=d.pad_vias+d.port_vias<=d.vias:raise Incomplete('通孔分类不符')
    charge('fill_cap','via',batch*d.pad_vias,cat.batch['fill_cap_micro_cny'])
    charge('assembly','mount_or_tim',batch*sum(p.kind in ('mount','tim') for p in d.byref),cat.batch['mechanical_micro_cny'])
    cost=sum(r['total_micro_cny'] for r in items)
    fab=sum(r['total_micro_cny'] for r in process)
    unit=(cost+fab)/(batch*1e6)
    budget=cat.batch['budget_cny']
    result=dict(release=VERSION,fixture_extra_micro_cny=extra,boards=batch,stackup=lev,bounding_mm=[w,h],panels=panels,per_panel=nx*ny,
                layout=[nx,ny,angle],sides=sorted(sides),placement=places,joints=joints,vias=d.vias,
                pad_vias=d.pad_vias,port_vias=d.port_vias,
                material_micro_cny=cost,process_micro_cny=fab,total_micro_cny=cost+fab,
                unit_cny=unit,budget_cny=budget,budget_ok=unit<=budget)
    if folder:
        table(folder/'items.csv',items)
        table(folder/'process.csv',process)
        dump(folder/'total.json',result)
    return result

def component_floor(cat):
    """Exactly four mounting sets and one connector per port. Relax other design choices."""
    n=cat.batch['boards']
    def best(kind,count,port=None):
        return min(cat.price(pid,n*count)[1] for pid,row in cat.parts.items()
                   if row['kind']==kind and (not port or row['port']==port))
    mandatory=4*best('mount',4)+sum(best('port',1,port) for port in ('PPLUS','PMINUS','U','V','W','CTRL'))
    # Mandatory terminal faces span X. Top of CTRL to edge of the southern mounting web bounds Y.
    f=cat.fit
    width=max(float(r['x_mm'])+.5*float(r['w_mm']) for r in cat.ports)-min(float(r['x_mm'])-.5*float(r['w_mm']) for r in cat.ports)-2*f['port_tol_mm']-.004
    height=max(float(r['y_mm'])+.5*float(r['h_mm']) for r in cat.ports)-f['port_tol_mm']-.002-min(y for x,y in f['mounts_mm'])-f['mount_tol_mm']+f['hole_d_mm']/2+f['edge_web_mm']-.005
    process=[]
    for t in cat.process.values():
        nx,ny,_=nesting(width,height,t)
        process.append(t['setup_micro_cny']+n*t['test_micro_cny']+math.ceil(n/(nx*ny))*t['panel_micro_cny'])
    return ((mandatory+4*cat.batch['mechanical_micro_cny'])*n+min(process))/(1e6*n)
