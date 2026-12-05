"""尺寸标注回归测试。"""
import copy
from types import SimpleNamespace

import numpy as np
import pytest

import drawing_dimensions as dd
from drawing_common import Marks, Occupancy, g2, marks_bounds

def candidate(key='v1', **kwargs):
    c = dict(view_key=key, name=key, part='1', frame='part', kind='basic',
             direction=[0, 1, 0], u=[1, 0, 0], v=[0, 0, 1], origin=[0, 0, 0],
             section=None, _head_sheet='s1', expresses=[], spec={})
    c.update(kwargs)
    return c


def box(x=0, width=40):
    return dict(type='extrude', plane='XY', loops=[dict(rect=[x, 0, x+width, 20])], depth=[0, 30], op='add')


def box_lines(x=0, width=40):
    return [g2.line(a, b, 'visible') for a, b in [([x, 0], [x+width, 0]), ([x+width, 0], [x+width, 30]),
            ([x+width, 30], [x, 30]), ([x, 30], [x, 0])]]


def linear(fid=1, value=40, start=None, end=None, ident='D1'):
    start, end = start or [0, 0, 0], end or [40, 20, 30]
    return dict(_id=ident, type='linear', value=value, text=str(value), view='v1', view_key='v1', _head_sheet='s1',
                category='链式或相对定位尺寸', source_feature=fid, covers_features=[fid],
                _witness_3d=dict(feature=box(), axis='X', point=end, shared_points=[dict(feature=fid, point=end)],
                                   **{'from': start, 'to': end}))


def context(features, projections):
    return dict(parts=[dict(name='1', features=features)],
                project_candidate=lambda c, scale=1.: projections[c['view_key']])


def view(c, projection, scale=1):
    bounds = g2.bounds(projection['lines'])
    bounds = [x*scale for x in bounds]
    v = SimpleNamespace(view_key=c['view_key'], candidate=c, vdef=c, name=c['name'],
                        geom=projection, scale=scale, marks=Marks(), box_geom=bounds, dims=[])
    v.occ = Occupancy(bounds)
    for curve in projection['lines']:
        v.occ.add_curve(g2.xform(curve, scale, (0, 0)))
    return v


def test_unique_assignment_preserves_original_and_does_not_use_legacy():
    dims = [linear()]
    original = copy.deepcopy(dims)
    a, b = candidate(), candidate('v2')
    ctx = context([box()], {c['view_key']: dict(lines=box_lines()) for c in [a, b]})
    assigned = dd.assign_dimensions(dims, [a, b], context=ctx, legacy=lambda: pytest.fail('legacy must not prove witnesses'))
    assert dims == original and len(assigned) == 1 and assigned[0]['view_key'] == 'v1'
    for key in ('_id', 'value', 'category', 'source_feature', 'covers_features', '_witness_3d'):
        assert assigned[0][key] == original[0][key]
    assert ctx['dimension_audit'][0]['sheet'] is None


def test_hidden_and_neighbor_contours_cannot_witness_target_feature():
    d, c = linear(), candidate()
    projection = dict(lines=[dict(x, type='hidden') for x in box_lines()]+box_lines(80))
    ctx = context([box(), box(80)], {'v1': projection})
    with pytest.raises(dd.DimensionAssignmentError) as error:
        dd.assign_dimensions([d], [c], context=ctx)
    assert error.value.unresolved[0]['id'] == 'D1'
    assert error.value.unresolved[0]['feature'] == 1
    assert not error.value.assignments


def test_coincident_projection_requires_feature_identity():
    other = box()
    other['loops'][0]['rect'][1:4:2] = [50, 70]
    ctx = context([box(), other], {'v1': dict(lines=box_lines())})
    with pytest.raises(dd.DimensionAssignmentError):
        dd.assign_dimensions([linear()], [candidate()], context=ctx)


def test_short_arc_arrow_stays_on_visible_arc():
    f = dict(type='extrude', plane='XZ', loops=[dict(circle=[20, 20], d=12)], depth=[0, 10], op='cut')
    c = candidate()
    arc = g2.arc([20, 20], 6, 12, 58, 'visible')
    d = dict(_id='D7', type='diameter', value=12, d=12, source_feature=1, covers_features=[1],
             view_key='v1', _witness_3d=dict(feature=f), category='孔径')
    assigned = dd.assign_dimensions([d], [c], context=context([f], {'v1': dict(lines=[arc])}))
    result = dd.layout_dimensions(view(c, dict(lines=[arc])), assigned, style={})
    assert not result['unresolved']
    arrows = [m for m in result['dimensions'][0]['marks'].items if m['kind'] == 'arrow']
    assert arrows and all(dd._distance(arc, m['tip']) < dd.TOL for m in arrows)


def test_diameter_rejects_wrong_radius_and_hidden_circle():
    f = dict(type='extrude', plane='XZ', loops=[dict(circle=[20, 20], d=12)], depth=[0, 10])
    d = dict(_id='D1', type='diameter', value=12, source_feature=1, covers_features=[1],
             view_key='v1', _witness_3d=dict(feature=f), category='孔径')
    lines = [g2.arc([20, 20], 5, 0, 360, 'visible'), g2.arc([20, 20], 6, 0, 360, 'hidden')]
    with pytest.raises(dd.DimensionAssignmentError):
        dd.assign_dimensions([d], [candidate()], context=context([f], {'v1': dict(lines=lines)}))


def test_depth_requires_longitudinal_section_and_real_termination():
    f = dict(type='hole', plane='XY', at=[20, 10], d=10, depth=20)
    d = dict(_id='D2', type='leader', text=['深20'], value=20, source_feature=1, covers_features=[1],
             view_key='v1', _witness_3d=dict(feature=f), category='孔深')
    lines = [g2.line([15, -20], [15, 0], 'visible'), g2.line([25, -20], [25, 0], 'visible'),
             g2.line([15, -20], [25, -20], 'visible'), g2.line([15, 0], [25, 0], 'visible')]
    ctx = context([f], {'v1': dict(lines=lines)})
    with pytest.raises(dd.DimensionAssignmentError):
        dd.assign_dimensions([d], [candidate()], context=ctx)
    c = candidate(section=dict(point=[0, 10, 0], mode='full'))
    assigned = dd.assign_dimensions([d], [c], context=ctx)
    proof = assigned[0]['_dimension_witness']
    assert proof['mode'] == 'linear'
    assert np.linalg.norm(np.array(proof['points'][1])-proof['points'][0]) == 20
    ctx['project_candidate'] = lambda c, scale=1.: dict(lines=lines[:2])
    with pytest.raises(dd.DimensionAssignmentError):
        dd.assign_dimensions([d], [c], context=ctx)


def test_finish_needs_final_edge_not_old_selection_point():
    f = dict(type='chamfer', edges=[[0, 0, 0]], distance=1)
    d = dict(_id='D3', type='leader', text='C1', value=1, view_key='v1', source_feature=1,
             covers_features=[1], category='45度等距倒角', _witness_3d=dict(feature=f))
    edge = g2.line([0, 1], [1, 0], 'visible')
    c, ctx = candidate(), context([f], {'v1': dict(lines=[edge])})
    with pytest.raises(dd.DimensionAssignmentError):
        dd.assign_dimensions([d], [c], context=ctx)
    c['witness_elements'] = [dict(part='1', feature=1, kind='final_edge', curve=edge,
                                  parameters=['distance'], provenance='final chamfer face boundary')]
    assigned = dd.assign_dimensions([d], [c], context=ctx)
    assert assigned[0]['_dimension_witness']['elements'][0]['kind'] == 'final_edge'


def test_diameter_between_real_section_generators_and_reject_offset_chord():
    f = dict(type='hole', plane='XY', at=[20, 10], d=10, depth=20)
    d = dict(_id='D4', type='leader', text=['Φ10'], value=10, source_feature=1, covers_features=[1],
             view_key='v1', _witness_3d=dict(feature=f), category='孔径')
    lines = [g2.line([15, -20], [15, 0], 'visible'), g2.line([25, -20], [25, 0], 'visible')]
    c = candidate(section=dict(point=[0, 10, 0], mode='full'))
    assigned = dd.assign_dimensions([d], [c], context=context([f], {'v1': dict(lines=lines)}))
    result = dd.layout_dimensions(view(c, dict(lines=lines)), assigned, style={})
    assert not result['unresolved']
    p, q = map(np.array, result['dimensions'][0]['_dimension_witness']['points'])
    assert np.linalg.norm(p-q) == pytest.approx(10)
    assert '母线' in assigned[0]['_dimension_witness']['derivation']
    c['section']['point'] = [0, 11, 0]
    with pytest.raises(dd.DimensionAssignmentError):
        dd.assign_dimensions([d], [c], context=context([f], {'v1': dict(lines=lines)}))


@pytest.mark.parametrize('scale', [.5, 1, 2])
def test_paper_gaps_overruns_font_and_complete_bbox(scale):
    c, projection = candidate(), dict(lines=box_lines())
    assigned = dd.assign_dimensions([linear()], [c], context=context([box()], {'v1': projection}))
    result = dd.layout_dimensions(view(c, projection, scale), assigned, style=dict(DIM_H=6.5, EXT_GAP=1.5, EXT_OVER=2.5))
    assert not result['unresolved']
    marks = result['dimensions'][0]['marks']
    assert result['bbox'] == marks_bounds(marks.to_view(scale), scale) == marks.box
    text = next(m for m in marks.items if m['kind'] == 'text')
    assert text['height'] == 8 and 'D1' in text['text']
    extensions = [m['curve'] for m in marks.items if m.get('role') == 'dimension-extension']
    line = next(m['curve'] for m in marks.items if m.get('role') == 'dimension-line')
    for ext in extensions:
        start, end = np.array(ext['from']), np.array(ext['to'])
        witnesses = [np.array(p)*scale for p in assigned[0]['_dimension_witness']['points']]
        assert min(np.linalg.norm(start-p) for p in witnesses) == pytest.approx(1.5)
        assert abs(end[1]-line['from'][1]) == pytest.approx(2.5)


def test_stale_projection_fails_instead_of_cross_marker():
    c, projection = candidate(), dict(lines=box_lines())
    assigned = dd.assign_dimensions([linear()], [c], context=context([box()], {'v1': projection}))
    result = dd.layout_dimensions(view(c, dict(lines=box_lines(80))), assigned, style={})
    assert result['unresolved'][0]['id'] == 'D1' and not result['dimensions'] and result['bbox'] is None


def test_long_extension_through_view_is_rejected():
    c, projection = candidate(), dict(lines=box_lines(width=200))
    d = linear(value=100, end=[100, 20, 30])
    # 用真实端点的人工证明测试布局本身，内点不能穿过上下轮廓引出。
    d['_dimension_witness'] = dict(view_key='v1', part='1', feature=1, mode='linear',
        points=[[40, 15], [140, 15]], direction=[1, 0], elements=[])
    result = dd.layout_dimensions(view(c, projection), [d], style={})
    assert result['unresolved'] and not result['dimensions']


def test_shared_coordinate_audit_keeps_one_to_many_and_original_witness():
    d, c = linear(), candidate()
    d['covers_features'] = [1, 2]
    original = copy.deepcopy(d['_witness_3d'])
    assigned = dd.assign_dimensions([d], [c], context=context([box()], {'v1': dict(lines=box_lines())}))
    assert assigned[0]['_dimension_audit']['covers_features'] == [1, 2]
    assert assigned[0]['_witness_3d'] == original


def test_duplicate_d_and_missing_proof_are_errors():
    with pytest.raises(ValueError, match='唯一'):
        dd.assign_dimensions([linear(), linear()], [], context={})
    result = dd.layout_dimensions(view(candidate(), dict(lines=box_lines())), [linear()], style={})
    assert result['unresolved'] and not result['dimensions']


def test_incomplete_candidate_has_concrete_failure_not_type_error():
    c = candidate()
    c.pop('u')
    with pytest.raises(dd.DimensionAssignmentError) as error:
        dd.assign_dimensions([linear()], [c], context=context([box()], {'v1': dict(lines=box_lines())}))
    assert error.value.unresolved[0]['id'] == 'D1'
    assert 'u' in error.value.unresolved[0]['reason']


def test_omitted_internal_feature_cannot_be_assigned_to_overview():
    c = candidate(omitted_features=[1])
    with pytest.raises(dd.DimensionAssignmentError) as error:
        dd.assign_dimensions([linear()], [c], context=context([box()], {'v1': dict(lines=box_lines())}))
    assert '内部特征' in error.value.unresolved[0]['reason']


def test_explicit_local_expression_overrides_inherited_overview_omission():
    # A 的局部端视和 B 的新剖视会继承来源总览的 omitted_features。
    # 当前视图自己的明确表达与真实轮廓优先，仍需通过元素身份校验。
    c = candidate(omitted_features=[1], expresses=[dict(part='1', feature=1, parameters=['position.X'])])
    assigned = dd.assign_dimensions([linear()], [c], context=context([box()], {'v1': dict(lines=box_lines())}))
    assert assigned[0]['_id'] == 'D1'


def test_small_dimension_inside_large_dimension_tracks():
    c, projection = candidate(), dict(lines=box_lines(width=100))
    el = dict(part='1', feature=1, kind='contour', curve=projection['lines'][0], provenance='test real bottom edge')
    small, large = linear(value=20, ident='D1'), linear(value=100, ident='D2')
    for d, ends in [(small, [[20, 0], [40, 0]]), (large, [[0, 0], [100, 0]])]:
        d['_dimension_witness'] = dict(view_key='v1', part='1', feature=1, mode='linear',
                                        points=ends, direction=[1, 0], elements=[el], parameters=['position.X'], derivation='test datum')
    result = dd.layout_dimensions(view(c, projection), [large, small], style={})
    assert not result['unresolved']
    a, b = result['dimensions']
    assert a['id'] == 'D1' and b['id'] == 'D2'
    first, second = a['marks']._dimension_track, b['marks']._dimension_track
    assert np.allclose(first['normal'], second['normal'])
    assert second['pos'] >= first['pos']+12


def test_axis_tag_without_recognizable_contour_does_not_prove_witness():
    c = candidate(witness_elements=[dict(part='1', feature=1, kind='axis', parameters=['position.X'],
                 curve=g2.line([0, 0], [40, 0], 'center'), provenance='unsupported claimed axis')])
    with pytest.raises(dd.DimensionAssignmentError):
        dd.assign_dimensions([linear()], [c], context=context([box()], {'v1': dict(lines=box_lines(80))}))


def test_authoritative_identity_list_does_not_fall_back_to_anonymous_lines():
    ctx = context([box()], {'v1': dict(lines=box_lines(), witness_elements=[])})
    with pytest.raises(dd.DimensionAssignmentError):
        dd.assign_dimensions([linear()], [candidate()], context=ctx)


def test_annotation_lines_never_run_through_an_existing_label():
    c, projection = candidate(), dict(lines=box_lines())
    assigned = dd.assign_dimensions([linear()], [c], context=context([box()], {'v1': projection}))
    v = view(c, projection)
    v.marks.text('已有图名', [20, -14], h=8)
    obstacle = dd.text_box('已有图名', [20, -14], 8)
    result = dd.layout_dimensions(v, assigned, style={})
    for d in result['dimensions']:
        assert all(not dd._curve_hits_box(m['curve'], obstacle) for m in d['marks'].items if m['kind'] == 'curve')


def test_dimension_line_cannot_cross_a_neighbor_hole_even_when_end_rays_are_clear():
    # 08 母线尺寸的实见失败：两个端点的界线绕开邻孔，尺寸线却横穿邻孔。
    first = g2.line([15, 8], [15, 0], 'visible')
    second = g2.line([25, 8], [25, 0], 'visible')
    neighbor = g2.arc([20, 20], 5, 0, 360, 'visible')
    projection = dict(lines=[first, second, neighbor])
    f = dict(type='hole', plane='XY', at=[20, 10], d=10, depth=8)
    c = candidate(section=dict(point=[0, 10, 0], mode='full'))
    d = linear(value=10)
    elements = [dict(part='1', feature=1, kind='contour', curve=curve, provenance='true generators') for curve in (first, second)]
    d['_dimension_witness'] = dict(view_key='v1', part='1', feature=1, mode='linear', points=[[15, 8], [25, 8]],
                                    direction=[1, 0], elements=elements, parameters=['d'], derivation='true diameter')
    result = dd.layout_dimensions(view(c, projection), [d], style={})
    for record in result['dimensions']:
        assert all(not dd._curves_cross(mark['curve'], neighbor) for mark in record['marks'].items if mark['kind'] == 'curve')


def test_oblique_axis_requires_actual_centerline_and_two_sides_of_ellipse():
    f = dict(type='extrude',plane='XY',loops=[dict(circle=[0,0],d=10)],depth=[0,8])
    c = candidate(u=[1,0,0], v=[0,2**-.5,2**-.5],direction=[0,-2**-.5,2**-.5])
    angle = np.linspace(0,2*np.pi,41)
    rim = dict(geom='polyline',points=np.c_[5*np.cos(angle),5*2**-.5*np.sin(angle)].tolist(),type='visible')
    center = g2.line([0,-4],[0,4],'center')
    def index(curve, drawn):
        tags = [dict(part='1',feature=1,kind=k,curve=x,provenance='actual visible rim')
                for k,x in [('axis',center),('contour',curve)]]
        return dd._ElementIndex(c,dict(lines=[curve]+drawn,witness_elements=tags),{1:f},'1')
    assert any(x['kind']=='axis' for x in index(rim,[center]).get(1))
    assert not any(x['kind']=='axis' for x in index(rim,[]).get(1))
    assert not any(x['kind']=='axis' for x in index(dict(rim,points=rim['points'][:7]),[center]).get(1))


def test_pitch_circle_uses_every_original_bore():
    c = candidate(u=[1,0,0],v=[0,1,0],direction=[0,0,1])
    points = [[12,0],[0,12],[-12,0],[0,-12]]
    features = [dict(type='hole',plane='XY',at=p,d=4,depth=6) for p in points]
    lines = [g2.arc(p,2,0,360,'visible') for p in points]
    d = dict(_id='D4',type='leader',category='分布圆直径',text='分布圆Φ24',value=24,source_feature=1,
             covers_features=[1,2,3,4],_witness_3d=dict(feature=features[0]),view_key='v1')
    ctx = context(features,{'v1':dict(lines=lines)})
    assigned = dd.assign_dimensions([d],[c],context=ctx)
    proof = assigned[0]['_dimension_witness']
    assert proof['pitch_circle']['r']==12 and len(proof['pattern_elements'])==4
    assert dd.layout_dimensions(view(c,dict(lines=lines[:-1])),assigned,style={})['unresolved']


def test_assembly_needs_both_feature_identities_and_matching_planes():
    c = candidate(part=None,parts=['1','2'],frame='assembly')
    lines = [g2.line([0,0],[10,0],'visible'),g2.line([10,0],[20,0],'visible')]
    tags, planes = [], []
    for i,line in enumerate(lines,1):
        p = [10*(i-1),0,0]
        planes.append(dict(part=str(i),feature=1,kind='plane',selector='end',point=p,direction=[0,0,1]))
        tags.append(dict(part=str(i),feature=1,kind='contour',curve=line,coordinate_system='assembly',
            provenance='verified final edge',support_3d=[dict(kind='end_plane',point=p,normal=[0,0,1])]))
    d = dict(_id='D1',type='leader',category='装配贴合及定向关系',text='端面贴合',value=0,source_part='1',
             source_feature=1,covers_features=[1],_witness_3d=dict(kind='assembly_relation',coordinate_system='assembly',
             relations=[dict(kind='contact',elements=planes)]))
    def check(items):
        return dd.assign_dimensions([d],[c],context=context([],{c['view_key']:dict(lines=lines,witness_elements=items)}))
    assert len(check(tags)[0]['_dimension_audit']['feature_relations'])==2
    with pytest.raises(dd.DimensionAssignmentError,match='件2'):
        check(tags[:1])
    planes[1]['point'][2]=1.
    with pytest.raises(dd.DimensionAssignmentError,match='三维要素'):
        check(tags)


def test_real_visible_contour_overrides_inherited_omission_and_false_datum_rejected():
    c = candidate(omitted_features=[1])
    lines = box_lines()
    tags = [dict(part='1',feature=1,kind='contour',curve=line,provenance='retained wall') for line in lines]
    ctx = context([box()],{'v1':dict(lines=lines,witness_elements=tags)})
    assert dd.assign_dimensions([linear()],[c],context=ctx)
    with pytest.raises(dd.DimensionAssignmentError):
        dd.assign_dimensions([linear(value=11,end=[11,0,0])],[c],context=ctx)


def test_authorized_process_depth_is_a_mouth_callout_with_public_text():
    c = candidate(u=[1,0,0],v=[0,1,0],direction=[0,0,1])
    f = dict(type='hole',name='空间斜注油孔',plane='XY',at=[0,0],d=8,depth=76)
    d = dict(_id='D68',type='leader',value=76,text='深76',category='孔深',source_feature=1,
             covers_features=[1],view_key='v1',_witness_3d=dict(feature=f))
    g = dict(lines=[g2.arc([0,0],4,0,360,'visible')])
    ctx = dict(context([f],{'v1':g}),problem='13')
    assigned = dd.assign_dimensions([d],[c],context=ctx)
    r = dd.layout_dimensions(view(c,g),assigned,style={})['dimensions'][0]
    assert r['value']==76 and r['text']==assigned[0]['text'] and '钻深76' in r['text']
    assert '箱壳顶面' in r['text'] and not any(m['role']=='dimension-extension' for m in r['marks'].items)
    assert d['text']=='深76'


def test_rounded_axial_endpoint_is_recognized_and_hatch_hole_remains_usable():
    c = g2.line([0,100.],[0,112.202124],'visible')
    assert dd._intersections(c,np.array([0,1]),112.20212378)
    rings = [np.array([[0,0],[40,0],[40,40],[0,40]]),np.array([[10,10],[30,10],[30,30],[10,30]])]
    areas = [([0,0,40,40],[(r,np.roll(r,-1,axis=0)) for r in rings])]
    assert dd._hatch_material(areas,[2,4,6,8]) and not dd._hatch_material(areas,[15,15,25,25])
