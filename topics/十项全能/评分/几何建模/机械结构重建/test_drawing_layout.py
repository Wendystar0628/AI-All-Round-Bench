"""图纸排版回归测试。"""

import argparse
import copy
import json
from pathlib import Path
from types import SimpleNamespace

import pytest
import drawing_common as dc
import drawing_layout as layout


def view(name, box, grid=None, *, dimension_bbox=None, at=None):
    return SimpleNamespace(
        name=name,
        box_geom=box,
        box_full=box,
        scale=1.0,
        grid=grid,
        dims=[],
        marks=dc.Marks(),
        dimension_bbox=dimension_bbox,
        paper_origin=None,
        spec={'at': at} if at is not None else {},
    )


def candidate(key, typ='front', *, parent=None, frame='part', part='1', **extra):
    result = dict(
        view_key=key,
        name=key,
        kind='basic',
        frame=frame,
        part=part,
        parts=[part],
        parent_key=parent,
        direction=[0, 1, 0],
        u=[1, 0, 0],
        v=[0, 0, 1],
        origin=[0, 0, 0],
        section=None,
        keep=None,
        hidden=False,
        spec=dict(type=typ, name=key),
        geometry_bbox=[0, 0, 50, 30],
    )
    result.update(extra)
    return result


def fake_context(candidates, dimensions, *, problem='08', size=(70, 45)):
    def measure(sheet, scale):
        return [
            view(
                v['name'],
                [0, 0, size[0] * v.get('scale', scale), size[1] * v.get('scale', scale)],
                None if v.get('free') else layout.BASIC_GRID.get(v['type']),
            )
            for v in sheet['views']
        ]

    heads = [dict(id='old', frame='part', part='1', title='测试', views=[], notes=[])]
    return dict(problem=problem, title='测试', head_sheets=heads, measure_sheet=measure)


def test_fixed_readability_and_a2_scaling():
    a, b = layout.drawing_style('A3'), layout.drawing_style('A2')
    assert (a['DIM_H'], a['FRAME_H'], a['LABEL_H'], a['thin_width'], a['thick_width']) == (8, 7, 9, 0.5, 1)
    for key in ('DIM_H', 'FRAME_H', 'LABEL_H', 'thin_width', 'thick_width', 'hatch_spacing'):
        assert b[key] == pytest.approx(a[key] * 1.4)
    assert (b['EXT_GAP'], b['EXT_OVER']) == (1.5, 2.5)  # 统一规范第二节的绝对纸面间隙。
    with pytest.raises(layout.LayoutError):
        layout.drawing_style('A1')


def test_first_angle_origins_remain_aligned_with_asymmetric_dimensions():
    a = view('主', [-20, -10, 50, 40], (0, 0))
    b = view('俯', [-5, -20, 50, 10], (1, 0))
    c = view('左', [-40, -5, 10, 40], (0, 1))
    free = view('剖', [0, 0, 40, 20])
    assert layout.arrange_views([a, b, c, free], [0, 0, 250, 180], [], style=layout.drawing_style('A3'))
    assert a.paper_origin[0] == b.paper_origin[0]
    assert a.paper_origin[1] == c.paper_origin[1]
    assert b.paper_origin[1] < a.paper_origin[1]
    assert c.paper_origin[0] > a.paper_origin[0]


def test_dimension_return_bbox_and_arrow_wings_cannot_hide_outside_frame():
    v = view('图', [0, 0, 20, 20], dimension_bbox=[0, 0, 500, 20])
    assert not layout.arrange_views([v], [0, 0, 200, 150], [], style=layout.drawing_style('A3'))
    assert v.paper_origin is None
    v.dimension_bbox = None
    v.marks.arrow([0, 0], [1, 0], size=30)
    assert layout._extent(v)[1] <= -12


def test_explicit_position_and_reservations_are_enforced_atomically():
    v = view('图', [0, 0, 30, 30], at=[10, 10])
    assert not layout.arrange_views([v], [0, 0, 200, 100], [], style=layout.drawing_style('A3'))
    assert v.paper_origin is None
    v.spec['at'] = [50, 50]
    assert not layout.arrange_views(
        [v], [0, 0, 200, 100], [[30, 30, 70, 70]], style=layout.drawing_style('A3')
    )


def test_no_dimension_count_pagination_and_no_input_mutation():
    c = candidate('v1')
    top = candidate('top', 'top', direction=[0, 0, -1])
    ctx = fake_context([c, top], [])
    d = [
        dict(
            _id=f'D{i}',
            view_key='v1',
            value=i,
            source_feature=i,
            category='test',
            covers_features=[i],
            _witness_3d={'point': [i, 0, 0]},
        )
        for i in range(1, 39)
    ]
    before = copy.deepcopy(([c, top], d))
    sheets = layout.plan_sheets([c, top], d, context=ctx)
    assert len(sheets) == 1  # 数量本身不是切页条件；真实尺寸框由 measure 返回。
    assert sheets[0]['scale'] in layout.STANDARD_SCALES
    assert sheets[0]['paper'] == 'A3'
    assert sheets[0]['dimensions'] == [dict(x, view='v1') for x in d]
    assert ([c, top], d) == before


def test_oversize_dimension_group_requires_new_upstream_witness():
    cs = [candidate('front'), candidate('top', 'top', direction=[0, 0, -1])]
    ctx = fake_context(cs, [])
    ctx['parts'] = ['1']
    ds = [dict(_id=f'D{i}', view_key='front', value=i) for i in range(26)]
    with pytest.raises(layout.LayoutError, match='超过单页25项'):
        layout.plan_sheets(cs, ds, context=ctx)


def test_identical_projection_repeated_on_head_pages_is_emitted_once():
    a, b = candidate('old:v1'), candidate('old2:v1')
    top = candidate('top', 'top', direction=[0, 0, -1])
    d = [dict(_id='D1', value=5, view_key=a['view_key']), dict(_id='D2', value=6, view_key=b['view_key'])]
    sheets = layout.plan_sheets([a, b, top], d, context=fake_context([a, b, top], d))
    assert len(sheets) == 1
    assert len(sheets[0]['views']) == 2
    assert [d['_id'] for d in sheets[0]['dimensions']] == ['D1', 'D2']


def test_alias_merge_rebinds_c_witness_key_without_changing_points():
    a, b = candidate('a'), candidate('alias')
    top = candidate('top', 'top', direction=[0, 0, -1])
    proof = dict(view_key='alias', points=[[1, 2], [4, 2]], elements=[{'kind': 'axis'}])
    d = dict(
        _id='D1', view_key='alias', value=3, _dimension_witness=proof, _witness_3d={'original': [1, 2, 3]}
    )
    ctx = fake_context([a, b, top], [d])
    measure = ctx['measure_sheet']

    def c_guard(sheet, scale):
        for dim in sheet['dimensions']:
            assert dim['_dimension_witness']['view_key'] == dim['view_key']
        return measure(sheet, scale)

    ctx['measure_sheet'] = c_guard
    output = layout.plan_sheets([a, b, top], [d], context=ctx)[0]['dimensions'][0]
    assert output['_dimension_witness'] == dict(proof, view_key='a')
    assert d['_dimension_witness']['view_key'] == 'alias'
    assert output['_witness_3d'] == d['_witness_3d']


def test_only_explicit_unused_alternatives_can_be_omitted():
    root = candidate('root')
    top = candidate('top', 'top', direction=[0, 0, -1])
    cut = candidate('alternative', section={'point': [0, 3, 0]}, layout_optional=True)
    cut['spec']['free'] = True
    cs = [root, top, cut]
    sheets = layout.plan_sheets(cs, [], context=fake_context(cs, []))
    assert {v['view_key'] for s in sheets for v in s['views']} == {'root', 'top'}
    d = dict(_id='D1', view_key='alternative', value=3)
    sheets = layout.plan_sheets(cs, [d], context=fake_context(cs, [d]))
    assert [x['_id'] for s in sheets for x in s['dimensions']] == ['D1']
    assert 'alternative' in {v['view_key'] for s in sheets for v in s['views']}


def test_optional_direction_source_is_kept_without_adding_hidden_crop_parent():
    root = candidate('source', role='overview', layout_optional=True)
    middle = candidate(
        'orient',
        kind='auxiliary',
        role='detail',
        source_key='source',
        layout_optional=True,
        direction=[1, 0, 0],
    )
    middle['spec'].update(type='auxiliary', free=True, label='A')
    crop = candidate('crop', layout_optional=True, direction=[0, 0, 1])
    used = candidate(
        'end',
        kind='auxiliary',
        role='detail',
        source_key='orient',
        parent='crop',
        layout_optional=True,
        direction=[1, 1, 0],
    )
    used['spec'].update(type='auxiliary', free=True, label='B')
    cs = [root, middle, crop, used]
    ds = [dict(_id='D1', view_key='end', value=9)]
    sheets = layout.plan_sheets(cs, ds, context=fake_context(cs, ds))
    assert {v['view_key'] for s in sheets for v in s['views']} == {'source', 'orient', 'end'}
    assert [d['value'] for s in sheets for d in s['dimensions']] == [9]


def test_full_cut_uses_real_piercing_plane_when_cropped_locator_only_has_break_lines():
    root = candidate('root', role='overview')
    end = candidate(
        'empty',
        kind='auxiliary',
        role='detail',
        layout_optional=True,
        source_key='root',
        keep={'shape': 'circle', 'center': [25, 15], 'r': 4},
    )
    cut = candidate(
        'cut',
        kind='auxiliary',
        role='detail',
        source_key='empty',
        parent='empty',
        direction=[1, 0, 0],
        section={'point': [25, 0, 15], 'mode': 'full'},
    )
    cut['spec'].update(type='auxiliary', free=True, label='A', section=dict(cut['section'], label='A'))
    cs = [root, end, cut]
    ctx = fake_context(cs, [])
    outline = [[0, 0], [50, 0], [50, 30], [0, 30], [0, 0]]
    ctx['project_candidate'] = lambda c, scale: dict(
        lines=[dc.g2.polyline(outline, 'wave' if c['view_key'] == 'empty' else 'visible')], hatches=[]
    )
    sheets = layout.plan_sheets(cs, [], context=ctx)
    assert {v['view_key'] for s in sheets for v in s['views']} == {'root', 'cut'}
    spec = next(v for s in sheets for v in s['views'] if v['view_key'] == 'cut')
    assert spec['source_key'] == 'root' and spec['parent_key'] == 'empty'
    assert cut['source_key'] == 'empty'
    assert ctx['layout_report']['section_source_changes'] == [dict(section='cut', old='empty', new='root')]


def test_small_parts_keep_their_own_labels_and_projection_grids():
    cs = [candidate(f'part{n}', part=n) for n in ('1', '2')]
    ctx = fake_context(cs, [])
    ctx['head_sheets'] = [
        dict(id='old' + n, frame='part', part=n, title='零件' + n, views=[], notes=[]) for n in ('1', '2')
    ]

    def measure(sheet, scale):
        out = []
        for spec in sheet['views']:
            v = view(spec['name'], [0, 0, 40 * scale, 20 * scale], layout.BASIC_GRID[spec['type']])
            v.spec = spec
            v.candidate = spec['_candidate']
            out.append(v)
        return out

    ctx['measure_sheet'] = measure
    sheets = layout.plan_sheets(cs, [], context=ctx)
    assert len(sheets) == 1
    assert sheets[0]['parts'] == ['1', '2']
    assert [v['name'] for v in sheets[0]['views']] == ['件1 part1', '件2 part2']


def test_continuation_uses_hidden_dependencies_and_resolved_source_and_target_pages():
    root = candidate('root')
    cuts = []
    for i in range(5):
        c = candidate(
            f'cut{i}',
            parent='root',
            section={'point': [0, i, 0], 'mode': 'full'},
            source_key='root',
            layout_group=f'feature{i}',
            role='detail',
        )
        c['spec'].update(free=True, section={'label': chr(65 + i), 'point': [0, i, 0], 'parent': 'root'})
        cuts.append(c)
    ctx = fake_context([root] + cuts, [], size=(45, 25))
    sheets = layout.plan_sheets([root] + cuts, [], context=ctx)
    assert len(sheets) == 2
    locator = [v for v in sheets[1]['views'] if v['_candidate'].get('role') == 'locator']
    assert not locator
    assert len(sheets[1]['views']) <= 4
    assert all(v['_source_reference']['sheet_index'] == 1 for v in sheets[1]['views'])
    source = sheets[0]['views'][0]
    assert {x['target_sheet'] for x in source['section_references']} == {1, 2}
    for sheet in sheets:
        for spec in sheet['views']:
            if spec.get('section'):
                assert spec['section']['source_sheet'] == 1


def test_cross_page_auxiliary_arrows_are_collected_on_real_source():
    root = candidate('root')
    aux = []
    for i in range(5):
        c = candidate(
            f'aux{i}',
            kind='auxiliary',
            parent='root',
            source_key='root',
            layout_group=f'interface{i}',
            role='detail',
            direction=[i + 1, 1, 1],
        )
        c['spec'].update(type='auxiliary', free=True, label=chr(65 + i), arrow_at=[i, 0])
        aux.append(c)
    ctx = fake_context([root] + aux, [], size=(45, 25))
    ctx['layout_capabilities'] = {'source_references': True}
    sheets = layout.plan_sheets([root] + aux, [], context=ctx)
    references = sheets[0]['views'][0]['auxiliary_references']
    assert {r['target_sheet'] for r in references} == {2}
    assert len(references) == 2
    assert not ctx['layout_report']['pending_source_references']
    assert all(v.get('parent') is None for v in sheets[1]['views'])


def test_unfit_content_is_not_silently_scaled_or_clipped():
    c = candidate('v1')
    ctx = fake_context([c], [])
    ctx['measure_sheet'] = lambda sheet, scale: [view('拥挤尺寸', [0, 0, 900, 900])]
    with pytest.raises(layout.LayoutError, match='固定字高'):
        layout.plan_sheets([c], [], context=ctx)
    assert ctx['layout_report']['failures']


def test_detail_uses_its_own_standard_scale_to_keep_250px_width():
    root = candidate('root')
    detail = candidate(
        'end',
        parent='root',
        keep={'shape': 'circle', 'center': [15, 15], 'r': 15},
        geometry_bbox=[0, 0, 30, 30],
        role='detail',
    )
    detail['spec']['free'] = True
    ctx = fake_context([root, detail], [], size=(50, 30))
    sheets = layout.plan_sheets([root, detail], [], context=ctx)
    for sheet in sheets:
        for spec in sheet['views']:
            if spec['view_key'] == 'end':
                scale = spec.get('scale', sheet['scale'])
                assert scale in layout.STANDARD_SCALES
                assert 30 * scale / dc.PAPERS[sheet['paper']][0] * 1300 >= 250


def test_tiny_complex_overview_is_rejected_even_if_annotation_box_fits():
    c = candidate('body', role='overview')
    ctx = fake_context([c], [])
    ctx['parts'] = [{'name': '1'}]

    def measure(sheet, scale):
        v = view('主体', [0, 0, 100, 60])
        v.candidate = c
        return [v]

    ctx['measure_sheet'] = measure
    with pytest.raises(layout.LayoutError):
        layout.plan_sheets([c], [], context=ctx)


def test_frame_notes_and_parts_are_measured_not_blanket_reserved():
    info = dict(title='检验标题', drawing_no='JX-08', scale=0.5, material='HT250', quantity=1)
    marks, box, reserved = layout.sheet_frame('A3', info, 2, 12, [], [])
    assert len(reserved) == 1
    assert box[3] > 270
    _, notes_box, notes_reserved = layout.sheet_frame('A3', info, 2, 12, [], ['说明文字'] * 3)
    assert notes_box[3] < box[3]
    assert len(notes_reserved) == 2
    texts = [m for m in marks.items if m['kind'] == 'text']
    for i, a in enumerate(texts):
        ba = dc.text_box(a['text'], a['at'], a['height'], a['anchor'])
        assert layout._contains([25, 5, 415, 292], ba)
        for b in texts[i + 1 :]:
            assert not dc.box_overlap(ba, dc.text_box(b['text'], b['at'], b['height'], b['anchor']))


def test_two_nonadjacent_sparse_groups_can_share_one_sheet():
    cs = []
    for i in range(8):
        c = candidate(str(i), kind='auxiliary', role='detail', direction=[i, 1, 0])
        c['spec'].update(type='auxiliary', free=True)
        cs.append(c)
    ctx = fake_context(cs, [])
    compatible = [set('0145'), set('2367')]

    def measure(sheet, scale):
        keys = {v['view_key'] for v in sheet['views']}
        if not any(keys <= group for group in compatible):
            return []
        return [view(v['name'], [0, 0, 30 * scale, 20 * scale]) for v in sheet['views']]

    ctx['measure_sheet'] = measure
    sheets = layout.plan_sheets(cs, [], context=ctx)
    assert [{v['view_key'] for v in s['views']} for s in sheets] == compatible


def test_finalized_paper_repositions_displaced_text_together_with_its_view():
    box = dc.g2.polyline([[0, 0], [30, 0], [30, 15], [0, 15], [0, 0]], 'visible')

    def entry(name, x):
        return dict(
            name=name,
            lines=[box],
            hatches=[],
            role='detail',
            position=None,
            placement=dict(scale=1.0, paper_origin=[x, 80]),
            definition=dict(parts=['1']),
            annotations=[dict(kind='text', text=name, at=[50, 15], height=9, anchor='mb', angle=0)],
            dimensions=[],
        )

    doc = dict(
        paper=dict(size='A3'),
        title_block=dict(title='终稿', drawing_no='JX'),
        scale='1:1',
        sheet_index=1,
        sheet_count=1,
        parts_list=[],
        notes=[],
        views=[entry('A', 50), entry('B', 80)],
    )
    before = copy.deepcopy(doc)
    assert layout.arrange_finalized_page(doc)
    assert [v['placement']['paper_origin'] for v in before['views']] != [
        v['placement']['paper_origin'] for v in doc['views']
    ]
    assert [v['annotations'] for v in before['views']] == [v['annotations'] for v in doc['views']]
    stable = copy.deepcopy(doc)
    assert layout.arrange_finalized_page(doc) and doc == stable


def test_whole_page_1300_ink_readability():
    # 真实渲染、整页缩小后测墨迹；不是仅检验名义字号。
    import numpy as np
    from PIL import Image

    for paper in ('A3', 'A2'):
        style = layout.drawing_style(paper)
        w, h = dc.PAPERS[paper][:2]
        canvas = dc.render.Canvas(w, h, 240)
        f = 1.4 if paper == 'A2' else 1.0
        for i, text in enumerate('0123456789'):
            canvas.text(text, (30 * f + i * 18 * f, 90 * f), style['DIM_H'], 'lb')
        canvas.text('中文说明', (30 * f, 50 * f), style['FRAME_H'], 'lb')
        canvas.polyline([[30 * f, 20 * f], [130 * f, 20 * f]], style['thin_width'])
        img = canvas.image().resize((1300, round(h / w * 1300)), Image.Resampling.LANCZOS)
        arr = np.array(img)
        k = 1300 / w
        for i in range(10):
            x = (30 + i * 18) * f * k
            y = (h - 90 * f) * k
            crop = arr[round(y - 12 * f * k) : round(y + 2 * f * k), round(x - 1) : round(x + 10 * f * k)]
            rows = (crop < 128).any(axis=1)
            assert rows.sum() >= 16, (paper, i, rows.sum())
        y = (h - 50 * f) * k
        crop = arr[round(y - 11 * f * k) : round(y + 2 * f * k), round(30 * f * k) : round(70 * f * k)]
        assert (crop < 128).any(axis=1).sum() >= 20
        x, y = round(70 * f * k), round((h - 20 * f) * k)
        # 抗锯齿后的等效黑线宽，而非非白像素外缘。
        thickness = (255 - arr[y - 5 : y + 6, x].astype(float)).sum() / 255
        assert thickness >= 1.5, (paper, thickness)
