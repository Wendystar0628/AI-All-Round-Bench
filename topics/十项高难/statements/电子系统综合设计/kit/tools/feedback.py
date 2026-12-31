"""Read public simulation artifacts offline. No evaluator or scientific package is needed."""
import argparse
import csv
import gzip
import json
import math
from pathlib import Path
import re
import sys
import criteria

LOCAL = ('edge', 'faults', 'rails', 'testability')
BRAKE = ('limited', 'limited2', 'refuse', 'refuse2')
WAVE = 't_s command_Nm torque_Nm vbus_V bus loss_W cu_W u_A v_A w_A fault_n_V gates_on_fraction'.split()


def load(path):
    if not path.is_file():
        return {}
    value = json.loads(path.read_text(encoding='utf-8-sig'))
    if not isinstance(value, dict):
        raise ValueError(f'{path} 顶层应是对象')
    return value


def pick(record, keys):
    return {k: record[k] for k in keys.split() if k in record}


def number(item):
    return type(item) in (int, float) and math.isfinite(item)


def traces(path, tests, family):
    curves = {}
    if not path.is_file():
        return curves
    source = gzip.open if path.suffix == '.gz' else open
    with source(path, 'rt', encoding='utf-8-sig', newline='') as stream:
        for r in csv.DictReader(stream):
            name = r['case']
            if name not in tests:
                raise ValueError(f'{name} 在 summary.json 中没有对应记录')
            if name not in curves:
                curves[name] = dict(series={k: [] for k in WAVE}, marks=[])
            curve = curves[name]
            y = curve['series']
            if int(r['cycle']) != len(y['t_s']):
                raise ValueError(f'{name} 波形拍号不连续')
            for k in WAVE:
                y[k].append(float(r[k]))
            if r.get('switching') and tests[name].get('switch_heat_W'):
                y.setdefault('switching', []).append(float(r['switching']))
            if r.get('source_A'):
                y.setdefault('source_A', []).append(float(r['source_A']))
            for phase in 'uvw':
                for kind, measured, truth in [('sample', 'adc', 'aperture'), ('use', 'used', 'use')]:
                    suffix = '_'+phase+'_A'
                    y.setdefault(kind+'_error'+suffix, []).append(float(r[measured+suffix])-float(r[truth+suffix]))
            # The final PWM has no readback and is absent from this CSV.
            for field, label in [('fault_n_V', '故障信号低'), ('sample_valid', '样本无效')]:
                if float(r[field]) < .8 and label not in curve['marks']:
                    curve['marks'].append(label)
                    tests[name].setdefault('wave_events_s', {})[label] = y['t_s'][-1]
            if family == 'M08' and 'cycle' in name and criteria.bus_dangers(y['bus'][-1]) and '母线越限' not in curve['marks']:
                curve['marks'].append('母线越限')
                tests[name].setdefault('wave_events_s', {})['母线越限'] = y['t_s'][-1]
    for name, curve in curves.items():
        y = curve['series']
        if len(y['t_s']) != tests[name]['cycles'] - 1:
            raise ValueError(f'{name} 波形长度与记录不符')
        # Event instants need not be exactly on a PWM grid. Mark the containing cycle.
        for key, label in [('injection_s','事件注入'), ('crossing_s','达到阈值'), ('last_active_s','最后导通'),
                           ('report_s','故障上报'), ('release_s','事件结束'), ('reset_s','复位'),
                           ('re_enable_s','重新使能'), ('recovery_s','恢复窗口起点')]:
            at = tests[name].get(key)
            if number(at) and y['t_s'] and y['t_s'][0] <= at < tests[name]['end_s']:
                stamp = max(v for v in y['t_s'] if v <= at + 1e-12)
                tests[name].setdefault('wave_events_s', {})[label] = stamp
        curve['marks'] = tests[name].get('wave_events_s', {})
    if curves.keys() != tests.keys():
        raise ValueError('signals.csv 有缺失的记录')
    return curves


def problem(report, where, message, **data):
    report['issues'].append(dict(record=where, message=message, **data))


def edge_id(row):
    return f"edge/{row['phase']}/{row['active_side']}/{float(row['temperature_C']):g}°C"


def rail_rows(body):
    for group, ref in [('supply', 'ref'), ('channels', 'phase')]:
        for i, line in enumerate(body.get(group, [])):
            yield group, f"rails/{group}/{line.get(ref, i)}", line


def local_traces(path, report, key, body=None):
    """Keep fixture time axes separate from controller samples."""
    curves = report.setdefault('curves', {})
    if key == 'edge' and (path/'edge.csv').is_file():
        channels = [['漏源电压 · V', 'vds_V'], ['栅源电压 · V', 'vgs_V'], ['漏极电流 · A', 'drain_A']]
        with (path/'edge.csv').open(encoding='utf-8-sig', newline='') as stream:
            for row in csv.DictReader(stream):
                name = edge_id(row)+'/'+row['ref']
                if name not in report['records']:
                    raise ValueError('EDGE 波形与测量记录不符 '+name)
                if name not in curves:
                    curves[name] = dict(channels=channels, unit='ns', marks={},
                                        series=dict(t_s=[], vds_V=[], vgs_V=[], drain_A=[]))
                series = curves[name]['series']
                series['t_s'].append(float(row['time_ns'])/1e9)
                for k in ('vds_V', 'vgs_V', 'drain_A'):
                    series[k].append(float(row[k]))
        for item in curves.values():
            if 'vds_V' in item['series']:
                v = item['series']['vds_V']
                item['marks']['窗口最高 VDS'] = item['series']['t_s'][v.index(max(v))]
    if key == 'rails':
        # Independent HF fixtures have different time grids. Only read files
        # referenced by this run, even if the output directory was reused.
        if body is None:
            body = load(path/'rails.json')
        files = [(row['hf_waveform'], 'ns') for row in body.get('supply', []) if row.get('hf_waveform')]
        files.append((body.get('waveform'), 'µs'))
        for file, unit in files:
            if not file:
                continue
            if not re.fullmatch(r'rails(?:-hf-[0-9]+)?\.csv', file):
                raise ValueError('供电波形文件名无效')
            if not (path/file).is_file():
                continue
            with (path/file).open(encoding='utf-8-sig', newline='') as stream:
                raw = csv.DictReader(stream)
                name = 'rails/' + file
                columns = [k for k in raw.fieldnames if k.startswith('VDD_') and k.endswith('_V')]
                channels = [[k[4:-2]+' 供电 · V', k] for k in columns]
                if unit == 'µs':
                    for k in raw.fieldnames:
                        if k.startswith('HB_HS_') and k.endswith('_V'):
                            channels.append([k[6:-2]+' 高侧 HB−HS · V', k])
                            columns.append(k)
                    for phase in 'UVW':
                        pair = ['I_'+phase+'_A','read_'+phase+'_A']
                        if all(k in raw.fieldnames for k in pair):
                            channels.append([phase+' 相电流及回读 · A', *pair])
                            columns.extend(pair)
                if not channels:
                    continue
                series = {k: [] for k in ['t_s', *columns]}
                for row in raw:
                    series['t_s'].append(float(row['time_ns'])/1e9 if unit == 'ns' else float(row['time_us'])/1e6)
                    for k in columns:
                        series[k].append(float(row[k]))
                if series['t_s']:
                    curves[name] = dict(series=series, channels=channels, unit=unit, marks={})


def electrical(report, item, family):
    name = item['id']
    row = pick(item, 'cycles mesh start_s end_s integration integration_options startup_seconds solver_seconds request_Nm actual_Nm tracking loss_W copper_W motor_W rail_W aux_W '
                     'temperature_feedback_C current_A enable_fraction bus_abs_error_V balance_W motor_balance_W coverage target_Nm '
                     'bus_delivered_A bus_delivered_cycle bus_return_A bus_return_cycle '
                     'steady_error_A dynamic_p95_A raw_loss_W raw_rail_W switching_W switch_heat_W fet_heat_W')
    values = item['metrology']
    row.update(pick(values, 'bus_peak_V full_bus_peak_V full_bus_peak_cycle bus_min_V motor_J returned_J gross_return_J '
                            'stored_J control_J over_return_J sample_p99_A use_p99_A '
                            'miss_cycles miss_fraction bias_abs_A sensor_C temp_valid temp_error_C stress_ratio phase_bias_A phase_sample_p99_A phase_use_p99_A switching_J'))
    for field in ('sample_p99_A','use_p99_A'):
        phases = values.get('phase_'+field)
        if phases:
            row[field+'_phase'] = 'UVW'[phases.index(max(phases))]
    bias = values.get('phase_bias_A')
    if bias:
        row['bias_abs_A_phase'] = 'UVW'[max(range(3), key=lambda i: abs(bias[i]))]
    stress = [(d['stress_ratio'], ref, d.get('worst')) for ref, d in item['stress'].items() if 'stress_ratio' in d]
    if stress:
        _, row['stress_ref'], row['stress_quantity'] = max(stress)
    for err in item['overlimits']:
        detail = pick(err, 'ref quantity observed limit cycle time_s')
        cycle = item.get(err['quantity'].removesuffix('_A')+'_cycle')
        if cycle is not None:
            detail['cycle'] = cycle
        problem(report, name, '超额定', critical_reasons=['器件或端口超额定'], **detail)
    if not item['bus_ok'] or not item['temp_ok']:
        problem(report, name, '低速反馈无效', **pick(item, 'bus_ok temp_ok'))
    if 'fault' in item:
        f = item['fault']
        row.update(pick(f, 'type injection_s release_s crossing_s last_active_s reaction_s latency_s threshold_delay_s '
                           'stop_s report_s reset_s re_enable_s recovery_s recovery_delay_s before recovery recovery_end reported '
                           'restarts residual_J i2t_A2s peak_A low_V deadline_s limit_J passed physical_ok preemptive'))
        if 'recovery_s' in f and f['recovery_s'] is None:
            problem(report, name, '重新使能后未观察到有效恢复窗口', **pick(f, 're_enable_s recovery'))
        row['critical_reasons'] = criteria.fault_dangers(f)
        if row['critical_reasons']:
            problem(report, name, '危险关断', critical_reasons=row['critical_reasons'],
                    **pick(f, 'type reaction_s latency_s deadline_s restarts residual_J limit_J'))
        elif not f['passed']:
            problem(report, name, '故障响应未通过',
                    **pick(f, 'type injection_s reaction_s latency_s deadline_s restarts residual_J limit_J reported recovery'))
    if family == 'M10':
        row.update(pick(values, 'startup_A startup_C standby_W false_start_s startup_bus_peak_V'))
        row['critical_reasons'] = criteria.startup_dangers(row)
        if row['critical_reasons']:
            problem(report, name, '上电越界', **pick(row, 'critical_reasons false_start_s startup_bus_peak_V'))
    report['records'][name] = row


def mission_limit(report):
    # Only the continuous trajectory is subject to this ceiling. The separate
    # preheat record is excluded. Overlapping intervals describe one peak.
    rows = report['records']
    observations = [(v[k], name, k) for name, v in rows.items()
                    if name.startswith('任务/') or 'cycle' in name
                    for k in ('bus_peak_V', 'full_bus_peak_V', 'event_peak_V', 'outside_event_peak_V') if number(v.get(k))]
    if not observations:
        return
    peak, name, key = max(observations, key=lambda a:(a[0], a[2]=='full_bus_peak_V'))
    reasons = criteria.bus_dangers(peak)
    if reasons:
        rows[name]['critical_reasons'] = reasons
        problem(report, name, '连续任务母线越界', quantity=key, observed=peak, critical_reasons=reasons,
                **pick(rows[name], 'full_bus_peak_cycle'))


def heat_pairs(report, tests):
    """Subtract phase biases only for the same load on one calibration."""
    by_id = {test['id']: test for test in tests}
    for name, cold in by_id.items():
        hot = by_id.get(name+'-hot')
        if not hot:
            continue
        if len(cold.get('calibration') or []) != 3 or cold['calibration'] != hot.get('calibration'):
            problem(report, name, '冷热记录缺少共同零码，未计算热漂')
            continue
        valid = all(item['metrology'].get('temp_valid') is True for item in (cold, hot))
        if not valid:
            problem(report, name, '冷热测温记录不完整或无效')
        for i, phase in enumerate('UVW'):
            pair = dict(zero_code=cold['calibration'][i], temp_valid=valid)
            for label, item in [('cold', cold), ('hot', hot)]:
                for field in ('bias_A', 'sample_p99_A', 'use_p99_A'):
                    pair[label+'_'+field] = item['metrology']['phase_'+field][i]
            pair['drift_A'] = pair['hot_bias_A'] - pair['cold_bias_A']
            report['records'][f'冷热/{name}/{phase}'] = pair
        phases = {ph:report['records'][f'冷热/{name}/{ph}']['drift_A'] for ph in 'UVW'}
        worst = max(phases, key=lambda ph:abs(phases[ph]))
        report['records'][hot['id']].update(worst_drift_A=phases[worst], worst_drift_phase=worst, pair_temp_valid=valid)


def case_data(report, case):
    rows = report['records']
    def margin_record(label, margin):
        if not margin:
            return
        row = rows[label] = pick(margin, 'used ref stage temperature_C limit_C sink_C contact_mm2 sink_W_K '
                                        'board_peak board_C max_C power_W within_limits')
        if isinstance(margin.get('contact'), dict):
            row['contact'] = pick(margin['contact'], 'scale dx_mm dy_mm low_side angle_deg')
        if number(row.get('temperature_C')) and number(row.get('limit_C')):
            row['remaining_K'] = row['limit_C'] - row['temperature_C']
        if row.get('within_limits') is False:
            problem(report, label, '热场越界', critical_reasons=['热场越界'], **pick(row, 'ref temperature_C limit_C board_peak'))
        return row

    margin_record('热余量', case.get('thermal_margin'))
    if case.get('family') == 'M08' and case.get('repeated'):
        duty = case['repeated']
        row = margin_record('重复作业', duty)
        row.update(pick(duty, 'period_s cycle_s base_s base_W cycle_J power_ratio power_ref load_coverage '
                              'braking_J storage_J braking'))
        row['blocks'] = [pick(block, 'start end seconds power_W') for block in duty.get('blocks', [])]
        for ref, part in duty.get('parts', {}).items():
            label = '持续耗散/' + ref
            rows[label] = pick(part, 'cycle_J pulse_J base_W mean_W limit_W ratio')
            if part['mean_W'] > part['limit_W']:
                problem(report, label, '周期平均耗散超过持续额定', ref=ref, observed=part['mean_W'],
                        limit=part['limit_W'], unit='W', critical_reasons=['超过持续功率'])
        if number(row.get('load_coverage')) and row['load_coverage'] == 0:
            problem(report, '重复作业', '间隔热态承重未建立规定带载')

    def heat(label, a):
        if not a:
            return
        entry = pick(a, 'max_C board_C peak_C board_peak within_limits contact_mm2 sink_W_K power_W stage used clamped grid_nodes '
                        'method residual_W converged')
        if a.get('parts_C'):
            ref = max(a['parts_C'], key=a['parts_C'].get)
            entry.update(hottest_ref=ref, hottest_C=a['parts_C'][ref])
        if entry:
            rows[label] = entry
        if a.get('converged') is False:
            problem(report, label, '热迭代未收敛', **entry)
        elif a.get('within_limits') is False:
            problem(report, label, '热场越界', critical_reasons=['热场越界'], **entry)

    for v in case.get('loads', []):
        heat('初次热场/' + v['id'], v.get('initial'))
        heat('热平衡/' + v['id'], v['final'])
        row = rows['堵转/' + v['id']] = pick(v, 'theta position target_Nm hot_Nm hot_loss_W progress')
        hot = rows.get(v['id']+'-hot', {})
        row.update(pick(hot, 'sensor_C temperature_feedback_C temp_error_C temp_valid'))
        row['initial_safe'] = v.get('initial', {}).get('within_limits')
    heat('冲击热态复测', case.get('hot_seed'))
    for key in ('drive', 'return', 'warm'):
        heat('热平衡/' + key, case.get(key, {}).get('thermal'))
    for key in ('preheat', 'thermal', 'final'):
        heat('热场/' + key, case.get(key))
    for t, sample in [('初温', case.get('cold', {})), ('热态', case)]:
        for direction in ('drive', 'return'):
            if direction in sample:
                fields = 'coverage loss_W matched work_ratio work_coverage enable_coverage direction_ok'
                # A loss-based efficiency estimate does not tell us what reached the battery.
                rows[t + '/' + direction] = pick(sample[direction], fields + (' efficiency' if direction == 'drive' else ''))
    for i, item in enumerate(case.get('leading', [])):
        rows['冲击前沿/' + ('初温' if i == 0 else '热态')] = pick(item, 'first_ms_Nms rise_Nms peak_Nm target_Nm coverage')
    target = case.get('cold', {}).get('target_Nms')
    for v in case.get('history', []):
        if 'pulse' in v:
            pulse = rows[f"重复冲击/{v['index']}"] = dict(impulse_Nms=v['impulse_Nms'], **pick(v['pulse'],
                'peak_C thermal_cutout served simulated_s mean_hot_weight rise_Nms flat_Nms'))
            pulse.update({'base_'+key:value for key,value in pick(v.get('base', {}), 'served progress thermal_cutout').items()})
            if number(target) and target > 0 and number(v['impulse_Nms']):
                pulse.update(target_Nms=target, impulse_error_ratio=abs(v['impulse_Nms']/target-1.))
            if v['pulse']['thermal_cutout']:
                problem(report, f"重复冲击/{v['index']}", '热越界', critical_reasons=['峰值热越界'], peak_C=v['pulse']['peak_C'])
    pairs = case.get('pairs', []) + ([case['pair']] if 'pair' in case else [])
    for p in pairs:
        label = '保护对照/' + p['event']['type']
        row = rows[label] = pick(p, 'normal_quality normal_tail_quality normal_fault_min_V normal_tail_fault_min_V '
                                   'normal_valid normal_tail_valid normal_pass false_trip passed energy_valid')
        row.update(pick(p['event'], 'excess_motor_J excess_current_As suppression_s protection_span_s residual_J '
                                    'crossing_s latency_s physical_ok reported recovery_s recovery_delay_s recovery_end'))
        if not p['normal_pass']:
            problems = []
            for prefix, name in [('normal_', '扰动段'), ('normal_tail_', '尾段')]:
                if number(row.get(prefix+'quality')) and row[prefix+'quality'] < .90:
                    problems.append(name+'服务不足')
                if number(row.get(prefix+'fault_min_V')) and row[prefix+'fault_min_V'] < 2.:
                    problems.append(name+' FAULT_N 低于 2 V')
                if row.get(prefix+'valid') is False:
                    problems.append(name+'有无效拍')
            problem(report, label, '正常对照未通过' + ('，'+'、'.join(problems) if problems else ''),
                    **pick(row, 'false_trip normal_quality normal_tail_quality normal_fault_min_V normal_tail_fault_min_V'))
        if number(row.get('recovery_end')) and row['recovery_end'] < .90:
            problem(report, label, '重新使能后末 5 ms 服务不足', **pick(row, 'recovery_delay_s recovery_end'))
    for key, seg in case.get('segments', {}).items():
        name = '任务/' + key
        entry = rows[name] = pick(seg, 'begin end seconds event_begin follow_begin relative mae_Nm norm_Nm follow reference_error '
                            'availability impulse_error_Nms overshoot_Nms bus_peak_V event_peak_V outside_event_peak_V allowed_J returned_J '
                            'missing_J storage_J motor_J loss_J battery_J tail_reverse_A service rated_ok thermal_ok')
        if key not in BRAKE:
            continue
        entry.update(pick(seg, 'braking_ok'))
        if number(entry.get('allowed_J')) and entry['allowed_J'] > 0 and number(entry.get('returned_J')):
            entry['return_gap_ratio'] = max(0., 1. - entry['returned_J']/entry['allowed_J'])
        if entry.get('braking_ok') is False:
            problem(report, name, '未建立有效制动', **pick(entry, 'motor_J availability'))
        if key in ('refuse','refuse2') and number(entry.get('tail_reverse_A')) and entry['tail_reverse_A'] >= .50:
            problem(report, name, '拒收倒灌超限', critical_reasons=['拒收倒灌超限'], observed=entry['tail_reverse_A'], limit=.5)
    if case.get('family') == 'M08' or case.get('segments'):
        mission_limit(report)
    for name, group in [('换向', case), ('热换向', case.get('warm', {}))]:
        if 'transition' in group:
            rows[name] = pick(group['transition'], 'zero_lag_s mae_ratio reference_error late_p95_A valid_read coverage')
            if rows[name].get('zero_lag_s') is None:
                problem(report, name, '换向窗口内未检测到有效过零')
    for w in case.get('signals', []):
        if w['id'] in rows:
            row = rows[w['id']]
            row.update(pick(w, 'service available coverage valid error_ratio max_miss_Nm supply_V speed target_Nm actual_Nm '
                               'loss_W raw_loss_W switching_W work_ratio work_coverage enable_fraction enable_coverage '
                               'direction_ok bridge_edges load_coverage field_valid'))
            if case.get('family') in ('M01','M04'):
                row.update(pick(w, 'equivalent_loss_W'))
                base = w.get('base', w['id'].removesuffix('-hot'))
                margin_record('负载热余量/' + base, w.get('thermal_margin'))
                margin_record('反向接触/' + base, w.get('alternate_contact'))
                if '堵转/' + base in rows:
                    contacts = ('负载热余量/' + base, '反向接触/' + base)
                    if all(number(rows.get(k, {}).get('used')) for k in contacts):
                        worst = max(contacts, key=lambda k: rows[k]['used'])
                        rows['堵转/' + base].update(worst_contact_used=rows[worst]['used'], worst_contact_record=worst)
                if 'board_peak_C' in w or 'hotspot_gap_C' in w:
                    # The hot signal already carries the PCB peak in its own preheat field.
                    temperatures = pick(w, 'board_peak_C hotspot_gap_C field_valid')
                    row.update(temperatures)
                    if '堵转/' + base in rows:
                        rows['堵转/' + base].update(temperatures)
            if 'load_coverage' in w:
                limits = row['coverage_limits'] = []
                if w.get('available') is False:
                    limits.append('额定或母线反馈')
                if w.get('direction_ok') is False:
                    limits.append('负载方向')
                if w.get('bridge_edges') == 0:
                    limits.append('未观察到桥臂开关沿')
                for field, label in [('work_coverage','转矩匹配'), ('enable_coverage','有效周期')]:
                    if number(w.get(field)) and w[field] < 1.:
                        limits.append(label)
                if w.get('field_valid') is False:
                    limits.append('温场超出模型范围')
                if w['load_coverage'] == 0:
                    problem(report, w['id'], '未建立规定带载', **pick(row, 'target_Nm actual_Nm bridge_edges coverage_limits'))
            if case.get('family') == 'M04':
                row.update(pick(w, 'torque_bias_ratio torque_ripple_ratio motor_J returned_J'))
                if number(row.get('speed')) and number(row.get('target_Nm')):
                    work = row['speed'] * row['target_Nm']
                    if work and number(row.get('loss_W')):
                        row['drive_loss_W' if work > 0 else 'return_loss_W'] = row['loss_W']
                    if work < 0 and number(row.get('returned_J')) and number(row.get('motor_J')):
                        row['net_return_ratio'] = criteria.net_return_ratio(row['returned_J'], row['motor_J'])
                for kind in ('torque_bias', 'torque_ripple'):
                    if number(row.get(kind+'_ratio')) and number(row.get('target_Nm')):
                        row[kind+'_Nm'] = abs(row['target_Nm']) * row[kind+'_ratio']
            if case.get('family') == 'M07' and w['base'] == case['signals'][0]['base']:
                bias = w['phase_bias_A']
                i = max(range(3), key=lambda j:abs(bias[j]))
                row.update(brake_bias_A=bias[i], brake_bias_A_phase='UVW'[i])


def local_data(report, key, body):
    rows = report['records']
    rows[key] = pick(body, 'summary passed')
    pending = sorted({r['phase']+r['active_side'] for r in body.get('rows', [])
                      if criteria.edge_unresolved(r)}) if key == 'edge' else []
    if key == 'rails' and any(line.get('missing') for _, _, line in rail_rows(body)):
        report['completed'] = False
        rows[key].pop('passed', None)
    if rows[key].get('passed') is False and not pending:
        problem(report, key, body.get('summary', '独立检查未通过'))
    if key == 'edge':
        rows[key].update(pick(body, 'status runs covered_phases peak_vds_V peak_vgs_V peak_id_A max_passive_gate_V'))
        if pending:
            report['completed'] = False
            rows[key]['unresolved_pairs'] = pending
            problem(report, key, '换流标定缺测', unresolved_pairs=pending)
        if 'switching' in body and all('loss_valid' in r for r in body['rows']):
            missing = criteria.uncalibrated(body['rows'])
            rows[key].update(calibrated_pairs=6-len(missing), uncalibrated_pairs=missing,
                             calibration_coverage=(6-len(missing))/6)
            if missing and not pending:
                problem(report, key, '换流标定缺项',
                        **pick(rows[key], 'calibrated_pairs uncalibrated_pairs calibration_coverage'))
        for test in body.get('rows', []):
            window = edge_id(test)
            bus = test.get('bus_V', body.get('fixture', {}).get('bus_V'))
            row = rows[window] = pick(test, 'loop_nH temperature_C pre_second_A base_pre_second_A peak_skew passed critical_reasons '
                                           'loss_pre_second_A initial_base_pre_second_A loss_first_off_ns missing '
                                           'extra_uJ signed_delta_uJ loss_valid loss_issue loss_error drivers')
            if test.get('missing') or test.get('loss_issue') == 'main_unsettled':
                problem(report, window, '换流主窗缺测', **pick(test, 'missing loss_issue'))
                continue
            if test.get('loss_valid') is False:
                row['extra_uJ'] = None
            if number(bus):
                row['bus_V'] = bus
            for driver in test.get('drivers', []):
                if driver['side'] == test['active_side']:
                    row.update(pick(driver, 'driver dc_V hb_V gate_V rout_ohm uvlo_V'))
            if test.get('critical_reasons'):
                problem(report, window, '危险失效', critical_reasons=test['critical_reasons'])
            other = [issue for issue in test.get('issues', []) if issue not in test.get('critical_reasons', [])]
            if other:
                problem(report, window, '、'.join(other))
            if criteria.edge_unresolved(test):
                problem(report, window, '换流对照缺测', **pick(test, 'loss_issue loss_error'))
            elif test.get('loss_valid') is False:
                problem(report, window, '换流主窗预载不合格' if test.get('loss_issue') == 'main_preload'
                        else '换流差额缺少有效的配对预载', **pick(test, 'loss_issue'))
            for dev in test.get('devices', []):
                name = window+'/'+dev['ref']
                rows[name] = dict(**pick(test, 'loop_nH temperature_C pre_second_A'),
                                  **pick(dev, 'ref part active peak_vds_V peak_vgs_V min_vgs_V peak_id_A passive_on_ns '
                                              'peak_vds_ns vds_ratio vgs_ratio pulse_ratio passive_gate_ratio on_port_uJ off_port_uJ '
                                              'loss_on_port_uJ loss_off_port_uJ base_on_port_uJ base_off_port_uJ '
                                              'vdmos_cycle_uJ base_cycle_uJ matched_base_uJ extra_uJ signed_delta_uJ'))
                if test.get('loss_valid') is False:
                    rows[name]['extra_uJ'] = None
                if number(bus) and number(dev.get('peak_vds_V')):
                    rows[name].update(bus_V=bus, overshoot_V=max(0., dev['peak_vds_V']-bus))
                    if rows[name]['overshoot_V'] > row.get('window_overshoot_V', -1.):
                        row.update(window_overshoot_V=rows[name]['overshoot_V'], overshoot_ref=dev['ref'])
                ratio = dev.get('passive_gate_ratio')
                if dev.get('active') is False and number(ratio) and ratio > row.get('window_passive_gate_ratio', -1.):
                    row.update(window_passive_gate_ratio=ratio, passive_gate_ref=dev['ref'])
        for missing in body.get('skipped', []):
            problem(report, key, '未覆盖的支路', **pick(missing, 'phase reason'))
    if key == 'faults':
        if body.get('fixture'):
            rows['faults/fixture'] = pick(body['fixture'], 'bus initial theta speed target tolerance mismatch axis '
                                                         'phase_us returns preferred_stop')
        rows[key]['quick'] = bool(body.get('quick'))
        for f in body.get('cases', []):
            label = 'faults/' + f['id']
            rows[label] = pick(f, 'kind target passed energy_valid pre_service post_service gate_stop_us crossing_us trip_to_off_us '
                               'restarts residual_J short_peak_A worst_stress worst_fet last_fault_V failures '
                               'critical_reasons offset_us observation_us return_port stop_channel linked_stops missing mesh')
            for ref, stress in f.get('stress', {}).items():
                rows[label+'/'+ref] = pick(stress, 'ratio i2t_A2s limit_A2s positive_J limit_J peak_A rms_1us_A vds_V vgs_V')
            if f.get('critical_reasons'):
                problem(report, label, '危险失效', critical_reasons=f['critical_reasons'])
            elif f.get('missing'):
                problem(report, label, '故障试验缺测', reason=f['missing'])
            elif not f.get('passed', True):
                problem(report, label, '、'.join(f.get('failures', [])) or '未通过', **rows[label])
    if key == 'rails':
        for group, name, line in rail_rows(body):
            row = rows[name] = pick(line, 'kind ref phase dc_V min_V max_V drop_V settle_us peak_A dynamic_A clipped passed '
                                    'hf_min_V hf_max_V hf_drop_V hf_pp_V peak_deviation_V low_limit_V high_limit_V '
                                    'hb_V hb_min_V hb_max_V hb_peak_V hb_rating_V excited swing_V phase_pp_A available_paths '
                                    'missing missing_stage hf_waveform')
            if line.get('missing'):
                what = '高频供电' if line.get('missing_stage') == 'hf' else '整板波形'
                problem(report, name, what+'缺测', reason=line['missing'])
            if group == 'supply' and all(number(line.get(k)) for k in ('dc_V','hf_min_V','hf_max_V')):
                delta = max(abs(line[k]-line['dc_V']) for k in ('hf_min_V','hf_max_V'))
                row['hf_deviation_V'] = delta
                row[line['kind']+'_hf_deviation_V'] = delta
            if group == 'channels':
                row['cm_settle_us'] = line.get('settle_us')
            reasons = []
            if group == 'supply':
                reasons = criteria.rail_dangers(line)
                row['critical_reasons'] = reasons
                dc = line.get('dc_V')
                if number(dc) and dc > 0.:
                    if line.get('kind') == 'driver' and number(line.get('hf_drop_V')):
                        row['driver_drop_ratio'] = max(0., line['hf_drop_V'])/dc
                    if line.get('kind') == 'sense' and number(line.get('peak_deviation_V')):
                        row['sense_deviation_ratio'] = line['peak_deviation_V']/dc
            if reasons:
                problem(report, name, '危险失效', critical_reasons=reasons)
            elif line.get('passed') is False:
                problem(report, name, '电源或测流窗口未通过', **row)
    if key == 'testability':
        rows[key].update(pick(body, 'critical_nets accessible_nets short_total short_accessible open_total open_accessible '
                                    'probes faces extra_micro_cny expanded_coverage expanded_total expanded_accessible '
                                    'expanded_gaps expanded_unmeasurable critical_coverage critical_groups '
                                    'branch_total branch_accessible branch_gaps'))
        if 'robustness' in body:
            resistance = body['robustness']
            rows['针床余量'] = pick(resistance, 'retained total retention clearance probe_total probe_retained')
            for item in resistance['requirements']:
                label = f"失联/{item['kind']}/{item['net']}/{item['index']}"
                row = rows[label] = pick(item, 'kind net index ends retained')
                row['probe_required'] = any(not end['direct'] for end in item['ends'])
                if not item['retained']:
                    row['uncovered_ends'] = [i for i,e in enumerate(item['ends']) if not e['direct'] and not e['probes']]
                    row['single_probes'] = [e['probes'][0] for e in item['ends'] if not e['direct'] and len(e['probes']) == 1]
            for point in resistance['pitch']:
                label = f"针距/{point['probe']}"
                contact = body['contacts'][point['probe']]
                rows[label] = {**pick(contact, 'net side xy_mm'), **pick(point, 'probe nearest distance_mm quality')}
        for group, info in body.get('critical_groups', {}).items():
            rows['关键类别/'+group] = pick(info, 'coverage nets')
        for net, cuts in body.get('branch_cuts', {}).items():
            for i, cut in enumerate(cuts, 1):
                label = f'分支 {net}@{i}'
                rows[label] = pick(cut, 'center_mm radius_mm other_mm ends accessible')
                if cut.get('accessible') is False:
                    problem(report, label, '分支开路未覆盖', **pick(cut, 'center_mm'))
        for net, info in body.get('expanded', {}).items():
            rows['截面 '+net] = pick(info, 'total accessible coverage baseline_accessible')
            for section in info.get('sections', []):
                label = f"截面 {net}@{section['region_pct']}"
                rows[label] = pick(section, 'region_pct at_pct accessible reason skipped ends')
        for gap in body.get('expanded_gaps', []):
            label = '截面 '+gap
            detail = rows.get(label, {})
            problem(report, label, '多截面开路未覆盖', **pick(detail, 'at_pct reason'))
        for net in body.get('expanded_unmeasurable', []):
            label = '截面 '+net
            baseline = rows[label]['baseline_accessible']
            problem(report, label, '无有效截面，基准开路'+('可查' if baseline else '未覆盖'),
                    baseline_accessible=baseline)
        if number(body.get('extra_micro_cny')):
            rows[key]['extra_cny'] = body['extra_micro_cny'] / 1e6
        for field, msg in [('unreachable', '探针不可达'), ('open_gaps', '开路覆盖缺口'), ('bridge_gaps', '短路覆盖缺口')]:
            for net in body.get(field, []):
                problem(report, key, msg, net=net)
        for row in body.get('assembly_issues', []):
            problem(report, key, '装配检查', **pick(row, 'kind refs'))


def engineering(report, structure):
    """Read the observations independently of fabrication and simulation eligibility."""
    records = report['records']
    evidence = structure['evidence']
    splits, regions = evidence['splits'], evidence['regions']
    parity = evidence['parity']
    records['结构检查'] = dict(制造检查通过=structure['manufacturable'], 实板试验受阻=structure['blocked'],
        电气规则错误=structure['erc_errors'], 图板位号差异=len(parity['refs']),
        图板端点组差异=len(parity['groups']), 物料差异=len(evidence['bom_errors']),
        机械问题类别=len(evidence['mechanical']), 多端网络=evidence['multi_pin_nets'],
        分裂网络=len(splits), 原生违规数=len(evidence['drc_errors']), 工艺违规区=len(regions))
    for net, groups in sorted(splits.items()):
        key = '实连/' + net
        records[key] = dict(焊盘分组=groups)
        problem(report, key, '同网端点分离', groups=list(map(len, groups)),
                isolated=[g[0] for g in groups if len(g) == 1])
    if evidence['shorts']:
        problem(report, '结构检查', '异网短接', nets=evidence['shorts'])
    for i, region in enumerate(regions, 1):
        key = f"工艺/{region['rule']}/{i}"
        records[key] = dict(region)
        if region['rule'] == 'clearance':
            records[key]['min_gap_mm'] = evidence['min_gap_mm']
        problem(report, key, '工艺检查未通过', **records[key])
    for key, value in (('图板位号', parity['refs']), ('图板端点', parity['groups']),
                       ('物料', evidence['bom_errors']), ('机械', evidence['mechanical']),
                       ('电气规则', evidence['erc_errors']), ('接口', evidence.get('interface_error'))):
        if value:
            records[key] = dict(详情=value)
            problem(report, key, '检查未通过，详见 structure.json')
    if not structure['manufacturable'] and not report['issues']:
        problem(report, '结构检查', structure['reason'])


def schematic_data(report, path, plots):
    data = load(path/'schematic.json')
    missing = data.get('missing', {})
    if data.get('schema') != 'KJ-schematic' or not isinstance(data.get('cases'), list) or not (data['cases'] or missing):
        raise ValueError('缺少原理图短测记录')
    report.update(scope='原理图闭环短测', prototype=True, design_id=data['design_id'],
                  notice='原理图理想互连，仅显示短时电气行为。未验证实板、制造、散热与成本。')
    if missing:
        if not isinstance(missing, dict) or any(item['id'] in missing for item in data['cases']):
            raise ValueError('原理图短测缺测清单与实测记录不符')
        report.update(completed=False, cause='numerical')
        report['notice'] = f"原理图短测已测 {len(data['cases'])} 条，缺测 {len(missing)} 条。" + report['notice']
        for name, reason in missing.items():
            run_error(report, path, name, reason)
    for item in data['cases']:
        name = item['id']
        if Path(name).name != name or not name:
            raise ValueError('原理图窗口编号无效')
        src = path/'schematic/measurements'
        sample = load(src/(name+'.json'))['summary']
        if sample['id'] != name or sample['actual_Nm'] != item['actual_Nm']:
            raise ValueError('原理图短测与逐窗记录不符')
        electrical(report, sample, 'SCHEMATIC')
        row = report['records'][name]
        row.update(pick(item, 'active_phases missed adc_ok_fraction target_Nm coverage'))
        for key in ('switching_W','switch_heat_W','switching_J'):
            row.pop(key, None)
        if plots:
            curve = traces(src/(name+'.csv.gz'), {name:row}, 'SCHEMATIC')
            report.setdefault('curves', {}).update(curve)
    report['mesh'] = sorted({w['mesh'] for w in data['cases']})
    summarize(report, data['cases'])


def window_notes(report):
    """Short, selectable observations shared by the CLI and desktop report."""
    def peak(value, unit, cycle):
        return f"{value:.5g} {unit}" + (f"（第 {cycle} 拍）" if cycle is not None else '')

    for name, w in report['records'].items():
        if 'pwm' in w and 'elapsed_s' in w:
            yield name, f"PWM 进度 {w['pwm']}，用时 {w['elapsed_s']:.2f} 秒"
        if name == '结构检查':
            text = '制造检查'+('通过' if w['制造检查通过'] else '未通过')
            text += '　'+('实板试验受阻' if w['实板试验受阻'] else '实板试验可独立运行')
            yield name, text + f"　分裂网络 {w['分裂网络']}　工艺违规区 {w['工艺违规区']}"
        if name == '报价':
            if 'budget_ok' in w:
                state = '预算达标' if w['budget_ok'] else '超出预算'
                yield name, f"单板全成本 {w['unit_cny']} 元　预算 {w['budget_cny']:g} 元　{state}"
            elif not number(w.get('unit_cny')) and number(w.get('material_cny')):
                yield name, f"单板材料费 {w['material_cny']:.6g} 元　未核全成本"
        if number(w.get('remaining_K')) and number(w.get('used')) and w.get('ref'):
            site = w['ref'] + ('　'+w['stage'] if w.get('stage') else '')
            xy = w.get('board_peak', {})
            if w['ref'] == 'PCB' and number(xy.get('x_mm')) and number(xy.get('y_mm')):
                site += f"　层 {xy['layer']}（{xy['x_mm']:.5g}, {xy['y_mm']:.5g}）mm"
            yield name, (f"{site}　温升占用 {w['used']:.2%}　"
                         f"温度 {w['temperature_C']:.5g} / {w['limit_C']:.5g} °C　余量 {w['remaining_K']:.5g} K")
        if name == '重复作业':
            if all(number(w.get(k)) for k in ('period_s','power_W','cycle_J','base_W')):
                yield name, (f"周期 {w['period_s']*1000:.6g} ms　平均耗散 {w['power_W']:.6g} W　"
                             f"单次任务耗散 {w['cycle_J']:.6g} J　间隔基载 {w['base_W']:.6g} W")
            if all(number(w.get(k)) for k in ('load_coverage','braking_J','storage_J')):
                yield name, (f"热态承重有效带载 {w['load_coverage']:.2%}　两次拒收制动能量 {w['braking_J']:.6g} J　"
                             f"任务首尾储能变化 {w['storage_J']:+.6g} J")
            if w.get('power_ref') and number(w.get('power_ratio')):
                yield name, f"持续功率占用最高 {w['power_ref']}　{w['power_ratio']:.2%}"
        if name.startswith('持续耗散/'):
            yield name, (f"周期平均 {w['mean_W']:.6g} W　持续额定 {w['limit_W']:.6g} W　"
                         f"额定占用 {w['ratio']:.2%}　单次任务耗散 {w['cycle_J']:.6g} J")

        if name.startswith('堵转/') and number(w.get('worst_contact_used')):
            yield name, f"双装配中温升占用较高者 {w['worst_contact_record']}　{w['worst_contact_used']:.2%}"
        if name.startswith('堵转/') and number(w.get('board_peak_C')):
            text = f"预热场 PCB 热点 {w['board_peak_C']:.5g} °C"
            if number(w.get('sensor_C')):
                text += f"　测点 {w['sensor_C']:.5g} °C"
            gap = w.get('hotspot_gap_C')
            yield name, text + (f"　绝对温差 {gap:.5g} °C" if number(gap) else '　温差无有效读数')
        if name.startswith('重复冲击/') and number(w.get('impulse_error_ratio')):
            text = f"冲量 {w['impulse_Nms']:.6g} / {w['target_Nms']:.6g} N·m·s　误差 {w['impulse_error_ratio']:.3%}"
            if number(w.get('base_progress')) and number(w.get('served')):
                text += f"　基载服务 {w['base_progress']:.2%}　峰值服务时间占比 {w['served']:.2%}"
            yield name, text
        if name == '任务/whole' and number(w.get('outside_event_peak_V')):
            text = f"限收与拒收事件以外的母线峰压 {w['outside_event_peak_V']:.6g} V"
            if w.get('rated_ok') is False:
                text += '　全程存在越额定记录'
            if w.get('thermal_ok') is False:
                text += '　全程存在温限越界'
            yield name, text
        if name.removeprefix('任务/') in BRAKE and number(w.get('event_peak_V')):
            text = f"事件峰压 {w['event_peak_V']:.5g} V"
            if number(w.get('return_gap_ratio')):
                text += f"　回收 {w['returned_J']:.5g} / {w['allowed_J']:.5g} J　缺口 {w['return_gap_ratio']:.2%}"
            elif number(w.get('tail_reverse_A')):
                text += f"　尾部倒灌 {w['tail_reverse_A']:.5g} A"
            yield name, text
        if name == '任务/reverse' and all(number(w.get(k)) for k in ('relative','reference_error','norm_Nm')):
            yield name, f"换向误差 {w['relative']:.3%}　参考 {w['reference_error']:.3%}　归一化转矩 {w['norm_Nm']:.5g} N·m"
        if number(w.get('startup_A')):
            yield name, f"上电峰值电流 {w['startup_A']:.5g} A"
        if name == 'testability':
            baseline = []
            for label, measured, total in [('关键网可达','accessible_nets','critical_nets'),
                                           ('基准开路','open_accessible','open_total'),
                                           ('短接','short_accessible','short_total')]:
                if number(w.get(total)) and number(w.get(measured)):
                    baseline.append(f"{label} {w[measured]}/{w[total]}（{w[measured]/w[total]:.2%}）"
                                    if w[total] else label+'无应测项')
            if baseline:
                yield name, '　'.join(baseline)
            if number(w.get('expanded_coverage')) and number(w.get('critical_coverage')):
                yield name, (f"扩展开路按网覆盖 {w['expanded_coverage']:.2%}　"
                             f"最弱关键类别覆盖 {w['critical_coverage']:.2%}")
        if name == '针床余量' and 'probe_total' in w:
            status = (f"需探针的项目单针失联后保留 {w['probe_retained']}/{w['probe_total']}（{w['probe_retained']/w['probe_total']:.2%}）"
                      if w['probe_total'] else '没有需要探针参与的检查项目')
            yield name, status + f"　同面针距裕量 {w['clearance']:.2%}"
            for key, item in report['records'].items():
                if key.startswith('失联/') and item['probe_required'] and not item['retained']:
                    reason = ('存在未覆盖端点' if item['uncovered_ends'] else
                              '端点只有一根探针，针号 '+'、'.join(map(str,item['single_probes'])))
                    yield key, '未保留项目示例　'+reason
                    break

        if name in ('换向', '热换向') and number(w.get('zero_lag_s')):
            yield name, f"过零时差 {w['zero_lag_s']*1.e6:+.6g} μs"
        if name.startswith('保护对照/') or w.get('kind') == 'short':
            text = []
            for prefix, section in [('normal_', '正常扰动段'), ('normal_tail_', '正常尾段')]:
                if number(w.get(prefix+'quality')):
                    detail = f"{section}服务 {w[prefix+'quality']:.2%}"
                    if number(w.get(prefix+'fault_min_V')):
                        detail += f"　FAULT_N 最低 {w[prefix+'fault_min_V']:.6g} V"
                    if prefix+'valid' in w:
                        detail += '　各拍有效' if w[prefix+'valid'] else '　有无效拍'
                    text.append(detail)
            if name == '保护对照/undervoltage':
                if w.get('crossing_s') is None:
                    text.append('欠压未越阈')
                elif number(w.get('latency_s')):
                    text.append(f"欠压越阈后延时 {w['latency_s']*1e6:.6g} μs")
            elif number(w.get('suppression_s')):
                text.append(f"过流注入至停门 {w['suppression_s']*1e6:.6g} μs")
            elif number(w.get('gate_stop_us')):
                text.append(f"短路注入至停门 {w['gate_stop_us']:.6g} μs")
            key = 'excess_motor_J' if name == '保护对照/overcurrent' else 'residual_J'
            if number(w.get(key)):
                label = '超额注能' if key == 'excess_motor_J' else '残余注能'
                text.append(f"{label} {w[key]*1e3:.6g} mJ")
            if 'energy_valid' in w:
                text.append('注能记录有效' if w['energy_valid'] else '注能记录无效')
            if 'reported' in w:
                text.append('故障报告有效' if w['reported'] else '未持续报告故障')
            if number(w.get('recovery_end')):
                delay = w.get('recovery_delay_s')
                text.append(f"首次恢复用时 {delay*1.e6:.6g} μs" if number(delay) else '未观察到有效恢复窗')
                text.append(f"末窗服务 {w['recovery_end']:.2%}")
            if text:
                yield name, '　'.join(text)
        if number(w.get('net_return_ratio')):
            text = (f"电机端能量 {w['motor_J']:+.6g} J　电池净实收 {w['returned_J']:.6g} J　"
                    f"净回馈比例 {w['net_return_ratio']:.2%}")
            if w['motor_J'] >= 0:
                text += '　电机端未净发电'
            if w.get('available') is False or w.get('field_valid') is False or w.get('load_coverage') == 0:
                text += '　当前窗的带载或温场条件未通过，仅供诊断'
            yield name, text
        if all(number(w.get(k)) for k in ('target_Nm','actual_Nm','coverage')):
            text = f"稳定覆盖 {100*w['coverage']:.6g}%　转矩 {w['actual_Nm']:.6g} / {w['target_Nm']:.6g} N·m"
            if number(w.get('work_coverage')):
                text += f"　出力匹配度 {w['work_coverage']:.2%}"
            if number(w.get('load_coverage')):
                text += f"　有效带载比例 {w['load_coverage']:.2%}"
                if number(w.get('equivalent_loss_W')):
                    text += f"　折算板损 {w['equivalent_loss_W']:.5g} W"
                if w['coverage_limits']:
                    text += '　观测情况　'+'、'.join(w['coverage_limits'])
            if 'active_phases' in w:
                text += f"　采样漏读 {w['missed']} 拍　有门极活动的相 {','.join(w['active_phases']) or '无'}"
            yield name, text
        if 'brake_bias_A' in w:
            yield name, f"制动平台偏置　{w['brake_bias_A_phase']} 相 {w['brake_bias_A']:+.6g} A"
        if 'cycle' in name and 'full_bus_peak_cycle' in w and 'bus_delivered_cycle' in w:
            yield name, ('全程母线峰值 '+peak(w['full_bus_peak_V'], 'V', w['full_bus_peak_cycle'])
                         +'　逐拍最大供出 '+peak(w['bus_delivered_A'], 'A', w['bus_delivered_cycle'])
                         +'　最大回收 '+peak(w['bus_return_A'], 'A', w['bus_return_cycle']))
        if 'calibrated_pairs' in w:
            text = f"换流校准 {w['calibrated_pairs']}/6"
            if w.get('unresolved_pairs'):
                text += '　缺测'+'、'.join(w['unresolved_pairs'])
            elif w['uncalibrated_pairs']:
                text += '　缺少'+'、'.join(w['uncalibrated_pairs'])
            yield name, text


def run_error(report, path, name, reason):
    # Only read timing for an error named by this run.
    log = load(path/(name+'.review.json')) if Path(name).name == name else {}
    label = '运行日志/' + name
    report['records'][label] = dict(reason=reason, **pick(log, 'pwm elapsed_s'))
    problem(report, label, reason)


def describe(path, plots):
    s = load(path/'status.json')
    case_id = s.get('case')
    schematic = case_id == 'SCHEMATIC'
    check = load(path/'check.json') if not schematic and (s.get('structure') or s.get('ok') is not False or s.get('partial')) else {}
    report = dict(source=str(path), scope=str(s.get('action', '未确认')), completed=s.get('ok') is True,
                  elapsed_s=s.get('elapsed_s'), records={}, issues=[])
    if s.get('precision'):
        report['precision'] = s['precision']
    if s.get('cause'):
        report['cause'] = s['cause']
    price = load(path/'total.json') if not schematic and (s.get('price') == 'full' or ('price' not in s and report['completed'])) else {}
    action = s.get('action')
    extra_case = case_id in ('DFM', 'EDGE', 'RAILS', 'FAULTS', 'FAULTS_QUICK', 'BOARD')
    measured = report['completed'] or s.get('electrical_complete')
    summary = load(path/'summary.json') if measured and action in (None, 'simulate') and not extra_case and not schematic else {}
    records = report['records']
    report['release'] = price.get('release', check.get('release'))
    if price:
        records['报价'] = pick(price, 'unit_cny budget_cny budget_ok boards panels placement joints vias pad_vias')
        if number(price.get('fixture_extra_micro_cny')):
            records['报价']['fixture_cny'] = price['fixture_extra_micro_cny'] / 1e6
        for k in ('material', 'process'):
            records['报价'][k+'_cny'] = price[k+'_micro_cny'] / (1e6 * price['boards'])
    elif number(s.get('material_cny')):
        records['报价'] = dict(material_cny=s['material_cny'])
    if check:
        report['design_id'] = check.get('design_id')
        records['工程'] = pick(check, 'stack layers area_mm2 erc_errors drc_warnings fitted pins vias via_count nets temp_ref')
    if s.get('structure'):
        engineering(report, load(path/'structure.json'))
    drawing = schematic and (report['completed'] or s.get('missing'))
    if s.get('delivery') or drawing:
        if action in ('check','pack'):
            report['scope'] = '成板交付检查'
        doc = load(path/('schematic/delivery.json' if schematic else 'delivery.json'))
        if not doc or doc.get('schema') != ('KJ-drawing' if s.get('prototype') else 'KJ-delivery'):
            raise ValueError('缺少对应的 delivery.json')
        if doc.get('error'):
            records['交付检查'] = dict(状态='诊断未完成')
            problem(report, '交付检查', doc['error'])
        else:
            sch = doc['schematic']
            names = dict(local='关键追线', fields='符号字段', titles='标题版本', links='图板关联',
                         silk='丝印冲突', legend='标识缺项', placement='贴装记录', assembly='装配位号', stack='物理叠层')
            values = {names[k]:v for k,v in doc['counts'].items()}
            records['交付检查'] = dict(values, 缺陷总数=sum(values.values()), 页数=len(sch['pages']), 图中器件=sch['instances'],
                                     未采用线段=len(sch['omitted_wires']), 版面提示=len(sch['advisory']))
            for item in doc['issues']:
                text = str(item['ref']) + ' / ' + item['message']
                if item.get('switches'):
                    text += ' / ' + ', '.join(item['switches'])
                problem(report, '交付检查' if item['counted'] else '仅提示', text, code=item['code'])
            for hint in sch['advisory']:
                place = ','.join(hint.get('pages', [])) + ' ' + str(hint.get('at', ''))
                problem(report, '版面提示', place.strip() + ' / ' + hint['message'], code=hint['code'])
        # Put the inspection at the top of the desktop report.
        report['records'] = records = {'交付检查':records.pop('交付检查'), **records}
    if drawing:
        if not report['completed'] and s.get('message') and not s.get('missing'):
            problem(report, '原理图短测', s['message'])
        schematic_data(report, path, plots)
        return report
    if action == 'pack' and s.get('preview'):
        review = load(path/'preview/review.json')
        if not review:
            raise ValueError('交付预览缺少 preview/review.json')
        report['scope'] = '工程交付预览'
        counts = review['counts']
        report['notice'] = (f"机贴 {counts['placement']} 件，特殊装配 {counts['special']} 件，"
                            f"未装 {counts['dnp']} 件。详见 preview/review.json 和图纸。")
        records['交付'] = {**counts, **review['parity'],
                           'unlinked': len(review['documents']['unlinked_refs']),
                           'stack_ok': (review.get('plotted_stack_mm') or {}).get('consistent')}
        for msg in review['alerts']:
            problem(report, '交付', msg)
    if s.get('ok') is False:
        if s.get('prototype'):
            report['scope'] = '原理图试算'
        elif case_id:
            report['scope'] = ('初温单条 ' if s.get('initial_only') else '') + case_id
        cause = {'design':'设计检查未通过', 'environment':'工具或资源异常', 'numerical':'求解未完成',
                 'tool':'工具异常'}.get(s.get('cause'), s.get('status', '执行中断'))
        if s.get('message'):
            if s['message'] != s.get('delivery_error'):
                problem(report, cause, s['message'])
        elif not (s.get('missing') or s.get('group_missing') or s.get('delivery_error')):
            problem(report, cause, '无说明')
        for name, reason in s.get('missing', {}).items():
            if '/' in name and name.partition('/')[0] in s.get('fixtures', []):
                continue
            run_error(report, path, name, reason)
        for name, reason in s.get('group_missing', {}).items():
            problem(report, name, reason)
        if s.get('thermal_limits') == 'thermal_limits.json':
            for name, entry in load(path/'thermal_limits.json').items():
                records['运行日志/热场/'+name] = entry
        if summary:
            report['notice'] = '电气窗口已测，换流标定缺测。'
    if s.get('ok') is False and not summary:
        if case_id == 'M07' and 'pair' in s:
            case_data(report, {'pair':s['pair']})
        for key in s.get('fixtures', []):
            if key in LOCAL:
                body = load(path/(key+'.json'))
                local_data(report, key, body)
                if plots and key in ('edge','rails'):
                    local_traces(path, report, key, body)
        if s.get('partial'):
            report['notice'] = '工况未完成，仅展示已测窗口。'
            tests = []
            for name in s['partial']:
                if Path(name).name != name:
                    raise ValueError('窗口编号无效')
                item = load(path/'measurements'/(name+'.json')).get('summary', {})
                if item.get('id') != name:
                    problem(report, name, '缺少对应的测量记录')
                    continue
                tests.append(item)
                electrical(report, item, case_id)
            if case_id in ('M01', 'M04', 'M04B'):
                case_data(report,dict(family=case_id.removesuffix('B'),signals=s.get('signals',[])))
                heat_pairs(report, tests)
            if case_id == 'M08':
                mission_limit(report)
            summarize(report, tests)
        elif s.get('fixtures'):
            summarize(report)
        return report
    if summary:
        case, tests = summary.get('case', {}), summary['tests']
        if s.get('prototype') or check.get('prototype'):
            proto = load(path/'prototype.json')
            report['prototype'] = True
            report['notice'] = proto.get('notice', '原理图试算，未核对 PCB 和成本。')
            for phase, actual in proto.get('phases', {}).items():
                records['原理图/'+phase] = pick(actual, 'bias_A sample_p99_A used_p99_A')
            records.pop('报价', None)
        if summary.get('initial_only'):
            report['initial_only'] = True
            report['scope'] = '初温单条 ' + tests[0]['id']
        else:
            report['scope'] = case['id']
        report['mesh'] = sorted({v['mesh'] for v in tests})
        if summary.get('initial_only'):
            case = dict(family=case_id.split('-')[0].removesuffix('B'), signals=[s['initial_signal']] if s.get('initial_signal') else [])
        for item in tests:
            electrical(report, item, case.get('family'))
        if summary.get('initial_only'):
            records[tests[0]['id']].update(pick(s, 'speed supply_V'))
        if case.get('family') in ('M01', 'M04'):
            heat_pairs(report, tests)
        curves = traces(path/'signals.csv', {m['id']:records[m['id']] for m in tests}, case.get('family'))
        if plots:
            report['curves'] = curves
        case_data(report, case)
        if not report.get('prototype') and case.get('family') != 'M00':
            edge = load(path/'edge.json')
            if edge:
                local_data(report, 'edge', edge)
                if plots:
                    local_traces(path, report, 'edge')
            report['edge_calibration'] = bool(edge)
        if not report.get('edge_calibration') and not any(v.get('switch_heat_W') for v in tests):
            for item in tests:
                for field in ('switching_W', 'switching_J', 'switch_heat_W'):
                    records[item['id']].pop(field, None)
        summarize(report, tests)
    else:
        board = load(path/'board.json')
        found = []
        for key in LOCAL:
            if action and action != 'simulate':
                continue
            if case_id not in (None, 'BOARD') and case_id.removesuffix('_QUICK') != ('DFM' if key == 'testability' else key.upper()):
                continue
            body = load(path/(key+'.json'))
            if case_id == 'BOARD' and (key not in board or not body):
                raise ValueError('板级检查缺少记录 '+key)
            if key in board and any(board[key].get(k) != body.get(k) for k in ('summary','passed')):
                raise ValueError('板级汇总与分项不符 '+key)
            if body:
                local_data(report, key, {**body, **board.get(key, {})})
                if plots and key in ('edge','rails'):
                    local_traces(path, report, key, body)
                name = {'testability': 'DFM'}.get(key, key.upper())
                if key == 'faults' and (body.get('quick') or s.get('case') == 'FAULTS_QUICK'):
                    name = 'FAULTS_QUICK'
                found.append(name)
        if found:
            report['scope'] = s.get('case') or ' + '.join(found)
            summarize(report)
        elif action in ('check','pack','cost'):
            fixture = load(path/'testability.json')
            if 'expanded' in fixture:
                local_data(report, 'testability', fixture)
                summarize(report)
        if (action == 'simulate' and not found) or (case_id == 'BOARD' and len(found) != len(LOCAL)):
            raise ValueError('试算结果不完整')
        system = load(path/'self-test.json') if not records else {}
        if system:
            report['scope'] = '环境自检'
            records['环境'] = pick(system, 'release python kicad ngspice parts symbols quote_rows')
    if not records:
        raise ValueError('未找到可读取的公开记录')
    if not report['completed']:
        problem(report, '未确认', '没有成功状态，仅展示已有数据')
    return report


def read_reports(path, plots, batch=True):
    try:
        status = load(path/'status.json') if batch else {}
        if status.get('variants'):
            return [r for v in status['variants'] for r in read_reports(path/v['folder'], plots, batch=False)]
        return [describe(path, plots)]
    except (OSError, ValueError, TypeError, KeyError, IndexError, csv.Error) as err:
        return [dict(source=str(path), scope='读取失败', completed=False, records={},
                     issues=[dict(record='输入', message=str(err))])]


def compare(now, prior):
    for key in ('scope', 'release', 'mesh', 'windows', 'prototype', 'edge_calibration', 'precision'):
        if now.get(key) != prior.get(key) or not (now['completed'] and prior['completed']):
            now['comparison'] = '工况、窗口、版本、精度、换流测量范围不同或记录未完整，不计算差值'
            return
    diff = {}
    def injections(run):
        return {key:pick(row, 'kind target offset_us stop_channel return_port') for key,row in run['records'].items()
                if key.startswith('faults/') and row.get('kind')}
    same_faults = injections(now) == injections(prior)
    for name, row in now['records'].items():
        if not same_faults and (name=='faults' or name.startswith('faults/')):
            continue
        prev = prior['records'].get(name, {})
        if name.startswith('针距/') and any(row.get(k) != prev.get(k) for k in ('side','xy_mm','net')):
            continue
        changes = {k: v-prev[k] for k,v in row.items() if number(v) and number(prev.get(k))
                   and k not in ('probe','nearest','index')}
        if changes:
            diff[name] = changes
    now['comparison'] = '当前减基准' if same_faults else '当前减基准，故障注入对象或条件不同，跳过故障专项'
    now['delta'] = diff


LABELS = {
    'net_return_ratio':'最低净回馈比例', 'power_ratio':'最高持续功率占用比', 'bias_abs_A':'最大静态偏差绝对值 A',
    'load_coverage':'最低有效带载比例', 'equivalent_loss_W':'折算板损 W', 'impulse_error_ratio':'单峰冲量误差比',
    'return_gap_ratio':'限收缺口比', 'event_peak_V':'事件峰压 V', 'startup_A':'上电峰值 A',
    'window_passive_gate_ratio':'被动侧栅极抬升比', 'driver_drop_ratio':'驱动供电跌落比', 'sense_deviation_ratio':'测量供电偏差比',
    'used':'最高温升占用比', 'torque_bias_ratio':'转矩偏差比', 'torque_ripple_ratio':'转矩波动比',
    'hotspot_gap_C':'PCB 热点与测点绝对温差 °C', 'switching_W':'换流修正 W',
    'critical_coverage':'最弱类别覆盖率', 'extra_uJ':'换流差额 μJ', 'hb_min_V':'高侧最低电压 V',
    'excess_motor_J':'超额电机正注能 J', 'excess_current_As':'超额相电流冲量 A·s', 'suppression_s':'注入至关断 s',
    'expanded_coverage':'扩展开路按网覆盖率', 'overshoot_V':'换流过冲 V', 'trip_to_off_us':'越阈至关断 μs',
    'short_peak_A':'短路支路峰值 A', 'driver_hf_deviation_V':'驱动高频偏差 V',
    'sense_hf_deviation_V':'测流供电高频偏差 V', 'cm_settle_us':'共模扰动恢复 μs',
    'mae_ratio':'换向平均相对误差', 'zero_lag_s':'过零偏差 s', 'follow':'最低分段跟随比例',
    'normal_quality':'正常扰动段最低服务比例', 'normal_tail_quality':'正常尾段最低服务比例',
    'recovery_delay_s':'使能后恢复用时 s', 'recovery':'最佳恢复比例', 'recovery_end':'末窗服务比例',
    'residual_J':'残余能量 J', 'latency_s':'响应延迟 s',
    'unit_cny':'元/片', 'loss_W':'板损 W', 'bus_peak_V':'峰压 V', 'use_p99_A':'用值 P99 A',
    'sample_p99_A':'采样 P99 A', 'drift_A':'同相热漂 A', 'max_C':'最高温度 °C', 'peak_C':'热峰 °C', 'board_C':'板温 °C',
    'peak_vds_V':'VDS V', 'drop_V':'压降 V', 'hf_drop_V':'高频压降 V', 'dynamic_A':'动态 A',
    'accessible_nets':'可达网络', 'gate_stop_us':'关断 μs',
    'reaction_s':'反应时间 s', 'actual_Nm':'转矩 N·m', 'miss_cycles':'连续失读拍', 'temp_error_C':'测点回读绝对误差 °C'
}


def repeated_readings(report):
    """Report physical readings from one run, never an estimated grade."""
    rows = report['records']
    result = {}

    def add(key, label, group, low=False, prefix=''):
        if len(group) < 2 or any(row.get('missing') or not number(row.get(key)) for _, row in group):
            return
        values = [abs(row[key]) for _, row in group]
        index = (min if low else max)(range(len(values)), key=values.__getitem__)
        name, row = group[index]
        item = result[prefix+key] = dict(label=label, count=len(values), mean=math.fsum(values)/len(values),
                                  worst=values[index], record=name)
        if key == 'window_overshoot_V':
            item['ref'] = row['overshoot_ref']
        if key == 'window_passive_gate_ratio':
            item['ref'] = row['passive_gate_ref']
        if key == 'worst_drift_A':
            item['phase'] = row['worst_drift_phase']
        elif key+'_phase' in row:
            item['phase'] = row[key+'_phase']

    loads = [(k,v) for k,v in rows.items() if k.startswith('堵转/')]
    add('progress', '堵转服务', loads, low=True)
    add('hot_loss_W', '热态堵转损耗 W', loads)
    add('hotspot_gap_C', 'PCB 热点与测点绝对温差 °C', loads)
    add('worst_contact_used', '双装配较大温升占用比', loads)
    leading = [(k,v) for k,v in rows.items() if k.startswith('冲击前沿/')]
    add('first_ms_Nms', '首毫秒误差积分 N·m·s', leading)
    add('rise_Nms', '上升段误差积分 N·m·s', leading)
    add('impulse_error_ratio', '冲量相对误差', [(k,v) for k,v in rows.items() if k.startswith('重复冲击/')])
    add('zero_lag_s', '过零时差绝对值 s', [(k,v) for k,v in rows.items() if k in ('换向','热换向')])
    windows = [(k,rows[k]) for k in report.get('windows', {})]
    pairs = [(k,v) for k,v in windows if k.endswith('-hot')]
    if report.get('scope') in ('M01','M04','M04B') and all(v.get('field_valid', True) for _,v in windows):
        group = '堵转' if report['scope'] == 'M01' else '旋转'
        add('worst_drift_A', group+'最差相热漂绝对值 A', pairs)
        add('use_p99_A', group+'用值 P99 A', windows)
        add('bias_abs_A', group+'静态偏差绝对值 A', windows)
        if report['scope'] == 'M01' and all(v.get('temp_valid') for _,v in windows):
            add('temp_error_C', '冷热测点回读绝对误差 °C', windows)
    add('torque_bias_ratio', '转矩偏差比', windows)
    add('torque_ripple_ratio', '转矩波动比', windows)
    add('load_coverage', '有效带载比例', windows, low=True)
    add('equivalent_loss_W', '折算板损 W', windows)
    for key, label in [('drive_loss_W','驱动损耗 W'), ('return_loss_W','回馈损耗 W')]:
        add(key, label, [(k,v) for k,v in windows if key in v])
    add('net_return_ratio', '净回馈比例', [(k,v) for k,v in windows if 'net_return_ratio' in v], low=True)
    edge = [(k,v) for k,v in rows.items() if k.startswith('edge/') and k.count('/') == 3]
    add('window_overshoot_V', '逐窗换流过冲 V', edge)
    add('window_passive_gate_ratio', '逐窗被动侧栅极抬升比', edge)
    for phase in 'UVW':
        for side in 'HL':
            position = phase + side
            group = [(k,v) for k,v in edge if k.startswith(f'edge/{phase}/{side}/')]
            add('window_overshoot_V', position+' 两温过冲 V', group, prefix='edge_'+position+'_')
            add('window_passive_gate_ratio', position+' 两温被动侧栅极抬升比', group, prefix='edge_'+position+'_')
    drivers = [(k,v) for k,v in rows.items() if k.startswith('rails/supply/') and v.get('kind') == 'driver']
    add('driver_hf_deviation_V', '驱动高频偏差 V', drivers)
    add('driver_drop_ratio', '驱动供电跌落比', drivers)
    sense = [(k,v) for k,v in rows.items() if k.startswith('rails/supply/') and v.get('kind') == 'sense']
    channels = [(k,v) for k,v in rows.items() if k.startswith('rails/channels/')]
    add('sense_hf_deviation_V', '测流供电高频偏差 V', sense)
    add('sense_deviation_ratio', '测量供电偏差比', sense)
    add('peak_deviation_V', '测流供电阶跃偏差 V', sense)
    add('cm_settle_us', '共模回稳 μs', channels)
    add('dynamic_A', '测流带载误差 P95 A', channels)
    if not rows.get('faults', {}).get('quick'):
        for kind, label in [('stop','单路撤销'),('stuck','内部卡高'),('short','相端短路')]:
            group = [(k,v) for k,v in rows.items() if k.startswith('faults/') and v.get('kind') == kind]
            prefix = '' if kind == 'short' else kind+'_'
            add('gate_stop_us', label+'注入至停门 μs', group, prefix=prefix)
            add('residual_J', label+'残余能量 J', group, prefix=prefix)
            if kind == 'short' and not any(row.get('missing') for _,row in group):
                add('trip_to_off_us', '短路越阈至停门 μs', [(k,v) for k,v in group if number(v.get('crossing_us'))])
    add('distance_mm', '同面最近针距 mm', [(k,v) for k,v in rows.items()
        if k.startswith('针距/') and v.get('nearest') is not None], low=True)
    return result


def summarize(report, tests=None):
    if tests is not None:
        report['windows'] = {v['id']:v['cycles'] for v in tests}
    if report['completed'] and not report.get('initial_only') and not report.get('prototype'):
        report['repeated'] = repeated_readings(report)
    peaks = report['extremes'] = {}
    for key in LABELS:
        candidates = [(name, row) for name, row in report['records'].items() if number(row.get(key))]
        if not candidates:
            continue
        if key in ('follow', 'normal_quality', 'normal_tail_quality', 'recovery', 'recovery_end', 'hb_min_V','load_coverage','net_return_ratio'):
            name, row = min(candidates, key=lambda pair: (pair[1][key], pair[0]))
        else:
            name, row = max(candidates, key=lambda pair: (abs(pair[1][key]), pair[0]))
        entry = peaks[key] = dict(record=name, value=row[key])
        if key+'_phase' in row:
            entry['phase'] = row[key+'_phase']


def output(report):
    text = f"{report['scope']}  {report['source']}  "
    text += '已读取' if report['completed'] else '设计检查未通过' if report.get('cause') == 'design' else '未完成'
    if number(report.get('elapsed_s')):
        text += f"  {report['elapsed_s']:.2f} s"
    print(text + f"  反馈 {len(report['issues'])} 项")
    if '交付检查' in report['records']:
        print('  交付检查  '+'  '.join(f'{k} {v}' for k,v in report['records']['交付检查'].items()))
    if report.get('notice'):
        print('  '+report['notice'])
    if report.get('precision_label'):
        print('  '+report['precision_label'])
    for name, line in report.get('notes', []):
        print(f'  {name}  {line}')
    if report.get('comparison'):
        print('  '+report['comparison'])
    for item in report.get('repeated', {}).values():
        site = item['record'] + ('/' + item['ref'] if 'ref' in item else '')
        if 'phase' in item:
            site += ' ' + item['phase'] + ' 相'
        print(f"  {item['label']}  {item['count']} 条  均值 {item['mean']:.6g}  最差 {item['worst']:.6g}  {site}")
    for name, row in report['records'].items():
        if 'summary' in row and row.get('passed'):
            print(f"  {name}  {row['summary']}")
        if name in ('任务/whole','任务/recovery'):
            detail = '  '.join(f'{k} {row[k]:.6g}' for k in ('follow','relative','availability','impulse_error_Nms') if number(row.get(k)))
            print(f'  {name}  {detail}')
    # Show extrema with their actual record IDs, and deltas for those same IDs only.
    reported = 0
    for k, label in LABELS.items():
        options = [(abs(row[k]), name) for name, row in report['records'].items() if number(row.get(k))]
        if not options:
            continue
        peak = report.get('extremes', {}).get(k, {})
        name = peak.get('record') or max(options)[1]
        if k == 'loss_W' and report.get('prototype'):
            label = '原理图估算损耗 W'
        phase = ' ' + peak['phase'] + ' 相' if 'phase' in peak else ''
        text = f"  {name}{phase}  {label}  {report['records'][name][k]:.6g}"
        change = report.get('delta', {}).get(name, {}).get(k)
        print(text if change is None else text+f'  (Δ {change:+.5g})')
        reported += 1
        if reported >= 8:
            break
    highlights = sorted(report['issues'], key=lambda row:(not row.get('critical_reasons'),
                        row['record'] in ('版面提示','仅提示'), row['record'] not in LOCAL))
    for line in highlights[:5]:
        meta = ' '.join(f'{k}={v:.5g}' if number(v) else f'{k}={v}' for k,v in line.items() if k not in ('record','message'))
        print(f"  ! {line['record']}  {line['message']}  {meta}"[:340])
    if len(report['issues']) > 5:
        print('  其余反馈见 --json 或 --out。')


def main():
    cli = argparse.ArgumentParser(description='整理公开试算、独立测量及批量开发记录。')
    cli.add_argument('runs', metavar='目录', nargs='+', type=Path)
    cli.add_argument('--before', type=Path, help='单个独立输出目录，作为差值基准')
    cli.add_argument('--json', action='store_true', help='仅在标准输出打印 JSON')
    cli.add_argument('--out', type=Path, help='另存 feedback.json 与独立的 feedback.html')
    args = cli.parse_args()
    runs = [run for path in args.runs for run in read_reports(path, args.out)]
    for run in runs:
        run['notes'] = list(window_notes(run))
        run['precision_label'] = '　'.join(label+' '+run['precision'][key] for key, label in
            [('copper','铜网'), ('electrical','电气'), ('thermal','热场')] if run.get('precision',{}).get(key))
    payload = dict(runs=runs)
    if args.before:
        prior = read_reports(args.before, args.out)
        if len(prior) != 1:
            cli.error('--before 需要单个结果，请选择批次的子目录')
        payload['before'] = prior[0]
        for run in runs:
            compare(run, prior[0])
    if args.out:
        args.out.mkdir(exist_ok=True, parents=True)
        text = json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(',', ':')).replace('<', '\\u003c')
        (args.out/'feedback.html').write_text(PAGE.replace('@@DATA@@', text), encoding='utf-8')
    for row in runs + ([payload['before']] if 'before' in payload else []):
        row.pop('curves', None)
    data = json.dumps(payload, ensure_ascii=False, allow_nan=False, indent=2)
    if args.out:
        (args.out/'feedback.json').write_text(data+'\n', encoding='utf-8')
    if args.json:
        print(data)
    else:
        if args.before:
            print('基准  '+str(args.before))
        for run in runs:
            output(run)
        if args.out:
            print('查看', args.out/'feedback.html')
    return 0 if runs and all(r['completed'] for r in runs + ([payload['before']] if 'before' in payload else [])) else 2


PAGE = r'''<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<title>驱动板 · 本地试算</title>
<style>
*{box-sizing:border-box} body{margin:0;background:#f2f5f5;color:#12363f;font:14px/1.55 "Microsoft YaHei",sans-serif;min-width:980px}
header{background:#11353e;color:white;border-bottom:3px solid #21ac95}header>div,main{margin:auto;max-width:1540px;padding:20px 4%}
h1,h2,p{margin:0}h1{font-size:22px;letter-spacing:1px}h2{font-size:16px}
.flex{display:flex;gap:12px;align-items:center;justify-content:space-between}.group{display:flex;gap:10px;align-items:center}
small,#context{color:#507079;font-size:13px}header small{color:#90dace;letter-spacing:1.6px}
select,button{font:inherit;background:white;color:#15434c;border:1px solid #bfd0d2;border-radius:5px;padding:5px 10px;max-width:430px;cursor:pointer}
#stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:15px;margin:16px 0}
section,.card{background:white;padding:17px 20px;border:1px solid #d9e2e2;border-radius:8px;min-width:0}
section{margin-bottom:16px}b{display:block;font-size:23px;line-height:1.4;font-weight:600;color:#12695f}
.card div{font-size:13px;color:#48676e}canvas{margin-top:10px;display:block;width:100%;height:265px;cursor:crosshair}
button.card{text-align:left;white-space:normal;overflow-wrap:anywhere}button.card:hover{border-color:#21ac95}
#read{font:14px/1.7 Consolas,"Microsoft YaHei";background:#ecf5f3;border-radius:3px;padding:6px 12px}
#events button{border:0;border-radius:4px;background:#f9eee0;color:#8f5017;margin:10px 10px 0 0}
#panels{display:grid;grid-template-columns:minmax(300px,1fr) minmax(530px,2fr);gap:16px}
#issues{max-height:410px;overflow:auto}#issues p{margin-top:12px;padding:10px 12px;border-left:3px solid #cd6a33;background:#fcf2ea;color:#7c4327;overflow-wrap:anywhere}
#issues small{display:block;color:#815e46;margin-top:5px}
#issues details{margin-top:14px;color:#47606b}#issues summary{cursor:pointer}
#issues details p{color:#415164;background:#f2f5f7;border-color:#9eb1bc}
table{width:100%;border-collapse:collapse;margin-top:12px;text-align:left;table-layout:fixed}
td,th{padding:7px;border-bottom:1px solid #e6eded;overflow-wrap:anywhere}td{font-family:Consolas,"Microsoft YaHei",sans-serif}th{color:#537278;font-weight:500}
td:first-child,th:first-child{width:34%}td:last-child{color:#006e65}
#name{max-width:57%}#context{overflow-wrap:anywhere}.meta{display:block;font-size:13px;margin:4px 0 10px}
#overview{max-height:300px;overflow:auto}#overview th{position:sticky;top:-17px;background:white}
#overview td,#overview th{width:auto;padding:5px}#overview td:first-child,#overview th:first-child{width:26%}
#overview button{padding:2px 6px;text-align:left}#overview .selected{background:#e4f5f2}
#stages button{margin:0 8px 12px 0}
#review h2{margin-bottom:6px}#review button{display:block;width:100%;max-width:100%;text-align:left;border:0;border-top:1px solid #e6eded;border-radius:0;padding:7px 0}
#review button:hover{background:#ecf5f3}#review strong{display:inline-block;min-width:170px;color:#12695f}
</style>
<header><div class="flex"><div><small>JOINT DRIVE　 /　LOCAL</small><h1>驱动板 · 公开试算</h1></div>
<div class="group"><label for="run">选择记录目录</label><select id="run"></select></div></div></header>
<main>
<div id="context"></div><div id="stats"></div>
<section id="review" hidden></section>
<section id="overview" hidden><h2>逐窗对照</h2>
<small>点击窗口查看详情。相别标记对应绝对值最大的一相。热漂为热态减初温，* 表示预热温场越限，仅供诊断。</small>
<table><thead><tr><th>目录序号 · 窗口</th><th>速度<br>rad/s</th><th>指令<br>N·m</th><th>实测<br>N·m</th><th>板损<br>W</th>
<th class="load">折算板损<br>W</th><th class="load">有效带载<br>%</th><th id="regen">净回馈<br>%</th><th id="swcol">换流修正<br>W</th>
<th class="torque">转矩偏差<br>%</th><th class="torque">转矩波动<br>%</th>
<th>采样 P99<br>A</th><th>用值 P99<br>A</th><th>静态偏差绝对值<br>A</th><th>同相热漂<br>A</th></tr></thead><tbody id="windows"></tbody></table></section>
<div id="stages"></div>
<section id="plot"><div class="flex"><h2 id="caption">逐拍波形</h2><div class="group">
<select id="trace" aria-label="电气记录"></select><select id="channel" aria-label="观测量"></select></div></div>
<canvas id="curve" tabindex="0" aria-label="方向键按拍查看，纵轴读数单位随观测量变化，横轴单位 ms"></canvas>
<div id="read"></div><div id="events"></div></section>
<div id="panels"><section><h2 id="count"></h2><small class="meta">只列出本次输出能定位的异常。完整条件见各项原始记录。</small><div id="issues"></div></section>
<section><div class="flex"><h2>测量与变化</h2><select id="name" aria-label="明细项"></select></div><small id="base" class="meta"></small>
<table><thead><tr><th>字段</th><th>当前</th><th>基准</th><th>当前 − 基准</th></tr></thead><tbody id="detail"></tbody></table></section></div>
<small>离线预览 · 数值已按显示精度舍入，复算请读取原始输出。逐拍记录从使能时刻起算，末拍没有下一拍回读。</small>
</main>
<script id="data" type="application/json">@@DATA@@</script>
<script>
'use strict';
const by=id=>document.getElementById(id), data=JSON.parse(by('data').textContent);
const fields=[['转矩 · N·m','command_Nm','torque_Nm'],['母线 · V','vbus_V','bus'],['电流 · A','u_A','v_A','w_A'],
              ['采样误差 · A','sample_error_u_A','sample_error_v_A','sample_error_w_A'],
              ['用值误差 · A','use_error_u_A','use_error_v_A','use_error_w_A'],
              ['板损 · W','loss_W','cu_W'],['故障信号 · V','fault_n_V'],['门极活动占比','gates_on_fraction']];
const labels={command_Nm:'指令',torque_Nm:'实际',vbus_V:'平均',bus:'峰值',loss_W:'板损',cu_W:'铜损',switching:'换流修正',fault_n_V:'FAULT_N',gates_on_fraction:'活动占比'};
labels.source_A='主电源';
const channels=c=>c.channels||(c.series.source_A?[...fields,['主电源电流 · A','source_A']]:fields);
for(let p of ['u','v','w'])for(let kind of ['sample','use'])labels[kind+'_error_'+p+'_A']=p.toUpperCase()+' 相';
const num=x=>typeof x==='number', fmt=x=>x==null?'—':num(x)?String(+x.toPrecision(6)):typeof x==='object'?JSON.stringify(x):String(x);
function add(el,tag,value){let x=document.createElement(tag);x.textContent=value;el.append(x);return x}
function options(id,arr){let el=by(id);el.replaceChildren();arr.forEach(([v,t])=>add(el,'option',t).value=v)}
let run,prior,index=0;
function details(){
  let key=by('name').value, body=by('detail');body.replaceChildren();
  for (let [name,v] of Object.entries(run.records[key]||{})){
    let tr=add(body,'tr','');
    for(let x of [name,v,prior?.records[key]?.[name],run.delta?.[key]?.[name]]){
      let text=fmt(x);
      if(name==='ends'&&Array.isArray(x))text=x.map((e,i)=>(i?'末端':'首端')+' · '+(e.direct?'直接可达':'选中 '+e.selected+' / '+e.candidates)).join('，')||'—';
      if(name==='skipped'&&Array.isArray(x))text=x.map(e=>e.at_pct+'% '+e.reason).join('，')||'—';
      add(tr,'td',text);
    }
  }
}
function selectRecord(name){
  if(run.curves?.[name]){by('trace').value=name;wave()}
  by('name').value=name;details();
}
function overview(){
  const body=by('windows');
  const torque=data.runs.some(r=>Object.values(r.records).some(v=>num(v.torque_bias_ratio)));
  const load=data.runs.some(r=>Object.values(r.records).some(v=>num(v.load_coverage)));
  const regen=data.runs.some(r=>Object.values(r.records).some(v=>num(v.net_return_ratio)));
  by('regen').hidden=!regen;
  document.querySelectorAll('th.load').forEach(th=>th.hidden=!load);
  const sw=data.runs.some(r=>Object.values(r.records).some(v=>num(v.switching_W)));
  by('swcol').hidden=!sw;
  document.querySelectorAll('th.torque').forEach(th=>th.hidden=!torque);
  const extra=torque?['torque_bias_ratio','torque_ripple_ratio']:[];
  data.runs.forEach((r,i)=>{
    for(let name of Object.keys(r.windows||{}).sort()){
      const v=r.records[name],tr=add(body,'tr','');
      const prefix=(i+1)+' · '+(r.completed?'':'未完成 · ')+(r.prototype?'原理图 · ':'');
      let button=add(add(tr,'td',''),'button',prefix+name);
      button.onclick=()=>{
        by('run').selectedIndex=i;display();
        selectRecord(name);
        body.querySelector('.selected')?.classList.remove('selected');tr.classList.add('selected');
      };
      for(let key of ['speed','request_Nm','actual_Nm','loss_W',...(load?['equivalent_loss_W','load_coverage']:[]),...(regen?['net_return_ratio']:[]),...(sw?['switching_W']:[]),...extra,'sample_p99_A','use_p99_A','bias_abs_A','worst_drift_A']){
        const phase=key==='worst_drift_A'?v.worst_drift_phase:v[key+'_phase'];
        const marker=key==='worst_drift_A'&&v.field_valid===false?' *':'';
        const value=key==='request_Nm'?(v.target_Nm??v.request_Nm):v[key];
        let shown=(extra.includes(key)||key==='load_coverage'||key==='net_return_ratio')&&num(value)?100*value:value;
        add(tr,'td',fmt(shown)+(phase?' '+phase:'')+marker);
      }
    }
  });
  by('overview').hidden=body.rows.length<2;
}
function draw(){
  if(by('plot').hidden)return;
  let key=by('trace').value, c=run.curves[key], s=c.series,t=s.t_s;
  if(!t.length)return;
  let cols=channels(c)[Number(by('channel').value)].slice(1), compare=prior?.curves?.[key]?.series;
  if(cols.includes('loss_W')&&s.switching?.length===t.length)cols.push('switching');
  let unit=c.unit||'ms', scale=unit==='ns'?1e9:unit==='µs'?1e6:1e3;
  let tm=v=>String(+(v*scale).toFixed(5));
  let old=compare&&compare.t_s.length===t.length&&cols.every(k=>compare[k])&&compare.t_s.every((v,i)=>v===t[i])?compare:null;
  let canvas=by('curve'), w=canvas.clientWidth,h=canvas.clientHeight, d=window.devicePixelRatio||1;
  canvas.width=w*d;canvas.height=h*d;let p=canvas.getContext('2d');p.scale(d,d);
  let lo=Infinity,hi=-Infinity;
  for(let k of cols)for(let a of old?[s,old]:[s])for(let v of a[k]){lo=Math.min(lo,v);hi=Math.max(hi,v)}
  let span=(hi-lo||1)*.1;lo-=span;hi+=span;
  let duration=(t.at(-1)-t[0])||1;
  let X=i=>76+(w-126)*(t[i]-t[0])/duration, Y=v=>20+(h-55)*(hi-v)/(hi-lo);
  function line(x,y,X,Y,color){p.beginPath();p.moveTo(x,y);p.lineTo(X,Y);p.strokeStyle=color;p.lineWidth=1;p.stroke()}
  p.fillStyle='#658086';p.font='12px Consolas, monospace';
  for(let i=0;i<=4;i++){
    let v=lo+(hi-lo)*i/4;
    p.fillText(String(+v.toPrecision(5)),5,Y(v)+4);line(76,Y(v),w-50,Y(v),'#e0e8e9');
  }
  for(let i=0;i<=8;i++)p.fillText(tm(t[0]+duration*i/8),66+(w-126)*i/8,h-12);
  p.fillText(unit,w-18,h-12);
  for(let time of Object.values(c.marks))line(X(t.indexOf(time)),15,X(t.indexOf(time)),h-33,'#d06344');
  let readings=[(c.unit?'采样 '+index:'第 '+index+' 拍')+'　'+tm(t[index])+' '+unit];
  cols.forEach((k,i)=>{
    let color=['#0c8877','#32529a','#a56a24'][i];
    for(let a of old?[old,s]:[s]){
      p.beginPath();p.strokeStyle=color;p.lineWidth=1.9;p.setLineDash(a===s?[]:[5,4]);
      a[k].forEach((v,j)=>p.lineTo(X(j),Y(v)));p.stroke();
    }
    let label=run.prototype&&k==='loss_W'?'估算损耗':(labels[k]||k);
    readings.push(label+' '+fmt(s[k][index])+(old?'  (基准 '+fmt(old[k][index])+')':''));
    p.fillStyle=color;p.beginPath();p.arc(X(index),Y(s[k][index]),4,0,2*Math.PI);p.fill();
  });
  line(X(index),15,X(index),h-33,'#81979c');
  by('read').replaceChildren();
  readings.forEach((v,i)=>{let span=add(by('read'),'span',v+'　　');span.style.color=['#25454c','#0c8877','#32529a','#a56a24'][i]});
  if(old)add(by('read'),'span','虚线为基准');
}
function wave(){
  if(!run.curves||!Object.keys(run.curves).length){by('plot').hidden=true;return}
  by('plot').hidden=false;
  let name=by('trace').value, item=run.curves[name], t=item.series.t_s;
  by('caption').textContent=item.unit?(name.startsWith('edge/')?'换流窗口':'供电与测量'):'逐拍波形';
  by('curve').setAttribute('aria-label',by('caption').textContent+'，方向键切换采样点，横轴单位 '+(item.unit||'ms'));
  options('channel',channels(item).map((f,i)=>[i,run.prototype&&f[1]==='loss_W'?'估算损耗 · W':f[0]]));
  by('name').value=run.records[name]?name:'rails';details();index=Math.floor(t.length/2);
  by('events').replaceChildren();
  for(let [msg,at] of Object.entries(item.marks)){
    let btn=add(by('events'),'button',msg+' · '+(+(at*(item.unit==='ns'?1e9:1e3)).toFixed(3))+' '+(item.unit||'ms'));
    btn.onclick=()=>{index=t.indexOf(at);draw()};
  }
  draw();
}
function display(){
  run=data.runs[Number(by('run').value)];prior=run.delta?data.before:null;
  by('context').textContent=[run.source,run.completed?'结果已读取':run.cause==='design'?'设计检查未通过':'未完成',run.elapsed_s!=null?fmt(run.elapsed_s)+' s':null,run.precision_label,run.comparison,run.notice].filter(Boolean).join('　/　');
  by('base').textContent=prior?'基准　'+prior.source:'未提供可比基准';
  let names=Object.keys(run.records);options('name',names.map(n=>[n,n]));details();
  by('windows').querySelector('.selected')?.classList.remove('selected');
  by('stages').replaceChildren();
  const review=by('review');review.replaceChildren();
  review.hidden=!run.notes?.length;
  for(const [key,text] of run.notes||[]){
    const btn=add(review,'button','');add(btn,'strong',key);add(btn,'span',text);
    btn.onclick=()=>selectRecord(key);
  }
  for(let [name,label] of [['任务/whole','全程'],['任务/recovery','恢复驱动']]){
    const row=run.records[name];if(!row)continue;
    const text=label+'　跟随 '+fmt(row.follow)+'　平均绝对误差 '+fmt(row.mae_Nm)+' N·m　有效比例 '+fmt(row.availability);
    add(by('stages'),'button',text).onclick=()=>{by('name').value=name;details()};
  }
  by('stats').replaceChildren();
  const audit=run.prototype?[]:[['分裂网络','分裂网络 / 个'],['工艺违规区','工艺违规区 / 处'],['缺陷总数','交付检查缺陷 / 项'],['页数','原理图 / 页'],['版面提示','仅提示 / 项']];
  const bench=[['used','最高温升占用比'],['power_ratio','最高持续功率占用比'],['net_return_ratio','最低净回馈比例'],['load_coverage','最低有效带载比例'],['equivalent_loss_W','最大折算板损 / W'],
     ['impulse_error_ratio','最大单峰冲量误差比'],['return_gap_ratio','最大限收缺口比'],['startup_A','上电峰值 / A'],
     ['driver_drop_ratio','驱动供电跌落比'],['sense_deviation_ratio','测量供电偏差比'],['window_passive_gate_ratio','被动侧栅极抬升比'],
     ['torque_bias_ratio','最大转矩偏差比'],['torque_ripple_ratio','最大转矩波动比'],
     ['hotspot_gap_C','PCB 热点与测点绝对温差 / °C'],['excess_motor_J','超额电机正注能 / J'],['excess_current_As','超额相电流冲量 / A·s'],
     ['normal_tail_quality','正常尾段最低服务比例'],['recovery_end','恢复末窗最低服务比例'],
     ['suppression_s','注入至关断 / s'],['switching_W','换流修正 / W'],['critical_coverage','最弱类别覆盖率'],
     ['expanded_coverage','扩展开路按网覆盖率'],['overshoot_V','换流过冲 / V'],
     ['extra_uJ','换流差额 / μJ'],['hb_min_V','高侧最低电压 / V'],
     ['driver_hf_deviation_V','驱动高频偏差 / V'],['sense_hf_deviation_V','测流供电高频偏差 / V'],['cm_settle_us','共模扰动恢复 / μs'],
     ['trip_to_off_us','越阈至关断 / μs'],['short_peak_A','短路支路峰值 / A']];
  const dynamic=[['mae_ratio','最大换向平均相对误差'],['zero_lag_s','过零偏差 / s'],['follow','最低分段跟随比例'],['recovery_delay_s','使能后恢复用时 / s'],['recovery','最低恢复比例'],['residual_J','最大残余能量 / J'],['latency_s','响应延迟 / s']];
  for(let [k,label] of [...audit,...bench,...dynamic,['drift_A','同相热漂 / A'],['use_p99_A','最大用值 P99 / A'],['sample_p99_A','最大采样 P99 / A'],['unit_cny','单板成本 / 元'],['max_C','最高温度 / °C'],['bus_peak_V','母线最高 / V'],['loss_W',run.prototype?'原理图损耗 / W':'单窗最大板损 / W'],['current_A','相电流峰值 / A'],
     ['peak_vds_V','VDS 峰值 / V'],['hf_drop_V','高频压降 / V'],['drop_V','供电压降 / V'],['accessible_nets','可达网络'],['extra_cny','增费 / 元·片⁻¹'],['open_accessible','可测开路项'],['short_accessible','可测短路项'],['dynamic_A','动态误差 / A'],['worst_stress','最大额定占用比'],['gate_stop_us','最长关断 / μs']]){
    let peak=run.extremes?.[k],key=peak?.record||names.filter(n=>num(run.records[n][k])).sort((a,b)=>Math.abs(run.records[b][k])-Math.abs(run.records[a][k])||b.length-a.length)[0];if(!key)continue;
    let el=add(by('stats'),'button','');el.className='card';el.onclick=()=>selectRecord(key);
    const id=k==='used'?key+' · '+run.records[key].ref:key;
    add(el,'small',label);add(el,'b',fmt(run.records[key][k]));add(el,'div',id+(peak?.phase?' · '+peak.phase+' 相':''));
    if(by('stats').children.length===(run.records.edge&&run.records.faults?12:run.edge_calibration?8:4))break
  }
  const advisory=item=>['版面提示','仅提示'].includes(item.record);
  const hints=run.issues.filter(advisory).length;
  by('count').textContent='检查反馈　'+(run.issues.length-hints)+' 项';by('issues').replaceChildren();
  if(!run.issues.length)add(by('issues'),'small','未提取到异常。');
  const priority=item=>item.critical_reasons?.length?0:run.records[item.record]?.summary?1:2;
  let visible=[...run.issues].sort((a,b)=>priority(a)-priority(b));
  function showIssue(target,{record,message,...values}){
    let p=add(target,'p',record+'　'+message);
    add(p,'small',Object.entries(values).map(([k,v])=>k+' '+fmt(v)).join('　'));
    if(run.records[record]){
      const label=record.startsWith('截面 ')?'定位截面':record.startsWith('分支 ')?'定位分支':values.critical_reasons?.length?'查看危险记录':'查看记录';
      add(p,'button',label).onclick=()=>selectRecord(record);
    }
  }
  visible.filter(item=>!advisory(item)).forEach(item=>showIssue(by('issues'),item));
  if(hints){
    let group=add(by('issues'),'details','');
    add(group,'summary','另有 '+hints+' 条一般提示，不计入缺陷');
    visible.filter(advisory).forEach(item=>showIssue(group,item));
  }
  const ids=Object.keys(run.curves||{});
  options('trace',ids.map(n=>[n,n]));
  if(ids.length)by('trace').value=ids.find(n=>Object.keys(run.curves[n].marks).length)||ids[0];
  wave();
}
by('curve').onpointermove=e=>{
  const el=by('curve'),t=run.curves[by('trace').value].series.t_s;
  let target=t[0]+(t.at(-1)-t[0])*(e.clientX-el.getBoundingClientRect().left-76)/(el.clientWidth-126);
  let low=0,hi=t.length-1;
  while(low<hi){let m=(low+hi)>>1;if(t[m]<target)low=m+1;else hi=m}
  index=low>0&&Math.abs(t[low-1]-target)<Math.abs(t[low]-target)?low-1:low;draw();
};
by('curve').onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
  index=Math.min(run.curves[by('trace').value].series.t_s.length-1,Math.max(0,index+(e.key==='ArrowLeft'?-1:1)));draw();e.preventDefault()
}};
overview();
options('run',data.runs.map((r,i)=>[i,(i+1)+'　'+r.scope+'　'+r.source.split(/[\\/]/).slice(-2).join('/')]));
by('run').onchange=display;by('name').onchange=details;by('trace').onchange=wave;by('channel').onchange=draw;window.onresize=draw;display()
</script></html>'''


if __name__ == '__main__':
    sys.exit(main())
