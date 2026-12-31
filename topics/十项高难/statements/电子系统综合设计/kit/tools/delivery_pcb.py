"""从重填并通过基本 DRC 的板重建交付检查。只对能归因到设计的缺陷计数。"""
from collections import defaultdict
from pathlib import Path
import math
import re
import tempfile
import unicodedata
import xml.etree.ElementTree as ET

import pcbnew as pcb
from formal import Incomplete, Invalid, perform, read_csv, read_json

_SILK = {pcb.F_SilkS, pcb.B_SilkS}
_DRC = {'silk_over_copper': '丝印被阻焊开窗裁切',
        'silk_edge_clearance': '丝印与板边间距不足',
        'silk_overlap': '丝印图文重叠'}


def _export(temp, *args):
    try:
        perform(['kicad-cli', 'pcb', 'export', *map(str, args), 'main.kicad_pcb'], cwd=temp)
    except Invalid as exc:
        raise Incomplete(f'已导入的 PCB 未能完成 {args[0]} 导出。{exc}') from exc


def _positions(d, temp, out, footprints, report):
    pos = out/'pos.csv'
    _export(temp, 'pos', '--side', 'both', '--units', 'mm', '--format', 'csv',
            '--exclude-dnp', '-o', pos)
    rows = defaultdict(list)
    for row in read_csv(pos):
        rows[row['Ref']].append(row)
    for ref, p in sorted(d.parts.items()):
        if not p.fit or p.kind in ('port', 'tim', 'mount'):
            continue
        if not rows[ref] and footprints[ref].GetAttributes() & pcb.FP_EXCLUDE_FROM_POS_FILES:
            report('placement', 'pos_excluded', ref, '实装件被排除在 KiCad 贴装表之外，检查封装贴装排除属性。')
            continue
        if len(rows[ref]) != 1:
            raise Incomplete(f'{ref} 的 KiCad 贴装记录数异常，无法由封装属性解释。')
        row = rows[ref][0]
        # Absolute KiCad export has +Y up and keeps the board angle on either face.
        delta = (float(row['PosX'])-100-p.at[0], float(row['PosY'])+100-p.at[1],
                 math.remainder(float(row['Rot'])-p.angle, 360))
        if (row['Side'] != ('bottom' if p.back else 'top') or
                not all(abs(v) <= .00001 for v in delta)):
            raise Incomplete(f'{ref} 的 KiCad 贴装坐标、面别或方向与 PCB 锚点不一致。')


def _stack(stack, temp, out, report):
    fab = out/'fab'
    fab.mkdir()
    # The job describes the physical stack even if an inner copper file is empty.
    _export(temp, 'gerbers', '--layers', 'F.Cu,B.Cu,Edge.Cuts',
            '--no-protel-ext', '-o', str(fab)+'/')
    result = check_job(fab, stack, [], report=report)
    if result is None:
        raise Incomplete('KiCad 未生成唯一的 Gerber Job。')


def _differences(plotted, expected, stack):
    for label, code, key in (('铜层', 'copper_thickness', 'Copper'),
                             ('介质间隙', 'dielectric_thickness', 'Dielectric')):
        for i, (mm, goal) in enumerate(zip(plotted[key], expected[key], strict=True), 1):
            if not math.isfinite(mm):
                raise Incomplete('Gerber Job 未给出有限材料厚度。')
            if abs(mm-goal) > 1e-9:
                yield (code, f'{label}{i}',
                       f'自顶面起第 {i} 个{label}为 {mm:g} mm，{stack["id"]} 规定 {goal:g} mm。')


def check_job(folder, stack, alerts, *, report=None):
    """导出和评分共用同一物理叠层判据。相邻铜层之间允许多片介质。"""
    jobs = list(folder.glob('*.gbrjob'))
    if len(jobs) != 1:
        alerts.append('缺少唯一的 Gerber Job 文件。请核对铜层和介质厚度。')
        return None
    copper, gaps = [], []
    for layer in read_json(jobs[0])['MaterialStackup']:
        kind = layer['Type']
        if kind == 'Copper':
            copper.append(float(layer['Thickness']))
        elif kind == 'Dielectric':
            if not copper:
                raise Incomplete('Gerber Job 材料顺序异常。')
            if len(gaps) < len(copper):
                gaps.append(0.)
            gaps[-1] += float(layer['Thickness'])
    n = stack['layers']
    if len(copper) != n or len(gaps) != n-1:
        raise Incomplete('Gerber Job 材料层数与已导入的板不一致。')
    outer = stack['outer_um']/1000
    target = [outer] + [stack['inner_um']/1000]*(n-2) + [outer]
    plotted = dict(Copper=copper, Dielectric=gaps)
    expected = dict(Copper=target, Dielectric=stack['dielectrics_mm'])
    differences = list(_differences(plotted, expected, stack))
    if report:
        for code, ref, message in differences:
            report('stack', code, ref, message)
    consistent = not differences
    if not consistent:
        alerts.append('Gerber Job 层厚与 KIT_STACKUP 不一致。请核对 plotted_stack_mm 和工艺表。')
    return dict(consistent=consistent, plotted=plotted, expected=expected)


def _silk(temp, report):
    seen = set()
    for violation in read_json(temp/'drc.json')['violations']:
        code = violation['type']
        if code not in _DRC:
            continue
        items = violation['items']
        if not items:
            raise Incomplete(f'KiCad 丝印检查 {code} 缺少涉事对象。')
        # One conflict per native object pair, regardless of order or number of hits.
        key = code, tuple(sorted((i['uuid'], i['pos']['x'], i['pos']['y']) for i in items))
        if key not in seen:
            seen.add(key)
            x, y = items[0]['pos']['x'], items[0]['pos']['y']
            refs = ' / '.join(i['description'][:120] for i in items)
            report('silk', code, refs, f'{_DRC[code]}，PCB 绝对坐标约 ({x:g}, {y:g}) mm。')


def _drawing(temp, out, side):
    svg = out/(side+'.svg')
    _export(temp, 'svg', '--mode-single', '--layers', f'{side}.Fab,{side}.Silkscreen,Edge.Cuts',
            '--exclude-drawing-sheet', '--page-size-mode', '2', '--black-and-white',
            '--crossout-DNP-footprints-on-fab-layers', *(['--mirror'] if side == 'B' else []),
            '-o', svg)
    # Outline fonts can be rendered as paths with no text metadata.
    ns = '{http://www.w3.org/2000/svg}'
    root = ET.parse(svg).getroot()
    if root.tag != ns+'svg':
        raise Incomplete('KiCad 输出的装配视图不是 SVG。')
    return {g.findtext(ns+'desc') for g in root.iter(ns+'g')
            if g.get('class') == 'stroked-text' and g.find(ns+'path') is not None}


def _ink(text, bounds):
    if not text.IsVisible():
        return False
    shape = text.GetEffectiveTextShape()
    return shape.Size() > 0 and bounds.Intersects(shape.BBox())


def _normalize(text):
    normalized = unicodedata.normalize('NFKC', text).upper()
    return normalized.translate(str.maketrans('−–—‐‑', '-----')).strip()


def _legends(silk_text, revision, report, terminals):
    # Matching includes actual terminal coordinates, independent of label net names.
    lines = [(re.sub(r'\$\{[^}]*\}', ' ', _normalize(s)),xy) for s,xy in silk_text]
    power = r'(?:P|DC|DCBUS|BUS|VBUS|VIN|BAT|B|PWR|POWER)'
    rules = {
        'DC+': rf'(?:{power}[ _-]?PLUS|(?:{power}[ ]*)?\+|正极)',
        'DC-': rf'(?:{power}[ _-]?MINUS|(?:{power}[ ]*)?-|负极)',
        **{phase: rf'(?:(?:PHASE|PH)[ _-]?)?{phase}' for phase in 'UVW'},
        'CTRL': r'(?:CTRL|CTL|CONTROL|JCTRL|控制口|控制接口)',
    }
    if revision.strip():
        rev = re.escape(_normalize(revision))
        rules['REV'] = rf'(?<!\.)(?:REV(?:ISION)?[ .:=_-]+)?{rev}(?!\.[A-Z0-9_])'
    else:
        report('legend', 'missing_legend', 'REV',
               'PCB 标题栏无版次，无法核对丝印。请填写版次，并在丝印上显示相同的独立标识。')
    for ref, pattern in rules.items():
        token = re.compile(r'(?<![A-Z0-9_+-])' + pattern + r'(?![A-Z0-9_+-])')
        marks=[xy for text,xy in lines if token.search(text)]
        if not marks:
            label = f'版次 {revision}' if ref == 'REV' else ref
            report('legend', 'missing_legend', ref, f'可见丝印缺少独立标识 {label}。')
        elif ref in terminals:
            # Mark centre must be local. Permit midline annotations and bent leaders,
            # but reject a label unambiguously closer to a different power pad.
            def matches(xy):
                d=math.dist(xy,terminals[ref])
                return d<=7.50+1e-6 and d<=min(math.dist(xy,p) for p in terminals.values())+2.00+1e-6
            if not any(map(matches,marks)):
                report('legend', 'misplaced_legend', ref, f'{ref} 未在对应焊盘附近找到标识，检查位置与极性。')


def _assembly(d, temp, out, footprints, report):
    plotted = {s: _drawing(temp, out, s) for s in ('F', 'B')}
    bounds = d.board.GetBoardEdgesBoundingBox()
    silk_text = set()

    def legend(text):
        if (text.GetLayer() in _SILK and hasattr(text, 'GetEffectiveTextShape')
                and _ink(text, bounds) and min(text.GetTextHeight(), text.GetTextWidth()) >= 100000
                and not (isinstance(text, pcb.PCB_FIELD) and text.IsReference())
                and text.GetText().strip() != '${REFERENCE}'):
            center=text.GetEffectiveTextShape().BBox().GetCenter()
            silk_text.add((text.GetShownText(False).strip(),(center.x/1e6-100,100-center.y/1e6)))

    for text in d.board.GetDrawings():
        legend(text)
    for ref, fp in sorted(footprints.items()):
        bottom = fp.IsFlipped()
        side = 'B' if bottom else 'F'
        layers = (pcb.B_Fab, pcb.B_SilkS) if bottom else (pcb.F_Fab, pcb.F_SilkS)
        ok = False
        reason = '没有关联到本封装的动态位号'
        for tx in (*fp.GetFields(), *fp.GraphicalItems()):
            legend(tx)
            if not hasattr(tx, 'GetEffectiveTextShape') or not tx.IsVisible():
                continue
            linked = ((isinstance(tx, pcb.PCB_FIELD) and tx.IsReference()) or
                      tx.GetText().strip() == '${REFERENCE}')
            if not linked or tx.GetShownText(False).strip() != ref:
                continue
            if tx.GetLayer() not in layers or tx.IsMirrored() != bottom:
                reason = '位号所在面、图层或镜像方向不符'
            elif min(tx.GetTextHeight(), tx.GetTextWidth()) < 100000:
                reason = '位号字号宽或高低于 0.10 mm'
            elif not _ink(tx, bounds):
                reason = '位号缺少实际笔画或整体超出装配图边界'
            else:
                ok = True
        if not ok:
            report('assembly', 'assembly_reference', ref,
                   f'{reason}。请在 {side}.Fab 或 {side}.Silkscreen 显示本封装的 Reference 字段或 '
                   '${REFERENCE} 动态文字。')
        elif ref not in plotted[side]:
            report('assembly', 'svg_text_metadata', ref,
                   '原生位号有笔画，装配图未识别到文字元数据。轮廓字体可能仅导出路径，请目检。', False)
    aliases={'PPLUS':'DC+','PMINUS':'DC-','U':'U','V':'V','W':'W'}
    terminals={aliases[p.data['port']]:p.pads[0]['xy'] for p in d.parts.values()
               if p.kind=='port' and p.data['port'] in aliases}
    _legends(silk_text, d.board.GetTitleBlock().GetRevision(), report, terminals)


def examine(d, temp):
    """使用原生 DRC、POS、Gerber Job、KiCad 字形和正反装配图，不读取提交者导出物。"""
    counts = dict(silk=0, placement=0, assembly=0, stack=0, legend=0)
    issues = []

    def report(group, code, ref, message, counted=True):
        counts[group] += int(counted)
        issues.append(dict(group=group, code=code, ref=ref, message=message, counted=counted,
                           severity='error' if counted else 'warning'))

    footprints = {f.GetReference(): f for f in d.board.GetFootprints()}
    if footprints.keys() != d.parts.keys():
        raise Incomplete('PCB 关联位号和导入器记录不一致。')
    try:
        with tempfile.TemporaryDirectory() as folder:
            out = Path(folder)
            _silk(temp, report)
            _positions(d, temp, out, footprints, report)
            _stack(d.stack, temp, out, report)
            _assembly(d, temp, out, footprints, report)
    except (OSError, ValueError, TypeError, KeyError, ET.ParseError) as exc:
        raise Incomplete(f'无法核实 KiCad 交付数据。{exc}') from exc
    return dict(issues=issues, counts=counts)
