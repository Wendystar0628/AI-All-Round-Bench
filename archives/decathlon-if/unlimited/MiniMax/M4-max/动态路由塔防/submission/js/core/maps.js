/* 动态路由塔防 · 三张地图（网格、地形、节点命名、波次编排） */
(function (g) {
  'use strict';
  var TD = g.TD = g.TD || {};

  /*
   * 地形字符：
   *   .  空（无地块）      L 链路        O 旧链路        P 设备平台
   *   D 数据设施（障碍）   F 公网流（障碍） G 气隙（障碍）
   *   1-9 交换节点         A/B/C 入口     x/y 出口
   */
  TD.MAPS = [
    {
      id: 'intranet', name: '分段内网', kind: '企业网', sub: 'DMZ · 办公网段 · 业务网段 · 灾备环',
      waves: 14, start: { c: 330, i: 30 }, hpBase: 1.0, seed: 1101,
      palette: { bg: 0x061018, fog: 0x07141d, link: 0x1c6f86, glow: 0x35e0ff, accent: 0x3fe3ff, layer: 0x1b4a63, far: 0x2ad4ff },
      rows: [
        '.................',
        '..ALLLLLLLLLLLLLB',
        '..L.PP.P..P.2PP..',
        '..LPDDDP..P.LLL..',
        '..L.PP.PP...3PLP.',
        '.L1LL4LL5LOOLDL..',
        '.OPDLPDPLPPP.DLP.',
        '.OPOOOOO6PDDD.LP.',
        '.OPDPPDPLPPDDPLP.',
        '.OOOOOOOLLLLLLL..',
        '.......PxP.......'
      ],
      nodes: {
        '1': { name: '西边界节点', note: 'A 默认经此进入办公网段' },
        '2': { name: 'DMZ 互联', note: 'DMZ 接入与业务网段的交汇' },
        '3': { name: '业务网段节点', note: '业务网段与灾备环的岔口' },
        '4': { name: '办公网段节点', note: '办公网段横向主干的中段' },
        '5': { name: '办公汇聚', note: '办公网段与业务网段在此合流' },
        '6': { name: '核心前节点', note: '通往核心数据库的最后一道关口' }
      },
      entries: { A: { name: '门户网站' }, B: { name: '邮件网关' } },
      exits: { x: { name: '核心数据库', id: 'X' } },
      desc: '入口 A“门户网站”和 B“邮件网关”接入 DMZ，南端是出口“核心数据库”。办公网段与业务网段通过 DMZ 互联和一段旧链路相连，外围的旧系统网段与灾备环也能绕到核心。',
      tips: [
        '隔离西边界节点，A 改走 DMZ 互联，与 B 汇流。',
        '隔离核心前节点，流量转向两侧外环（旧系统网段与灾备环）。',
        '旧链路减速并显形木马，但敌人会把它计入路线时间。'
      ],
      think: 'A 走西侧办公网段、B 走东侧业务网段，默认在“办公汇聚”合流。在合流点之前隔离节点，可以用一处火力覆盖两条路线；代价是所有敌人同时压向同一处，节点上的塔也会成为洪泛团的目标。',
      waveList: [
        ['A worm 6 1.4 0', 'B worm 5 1.6 4'],
        ['A worm 8 1.2 0', 'B worm 6 1.4 3', 'A trojan 3 2.6 10'],
        ['A worm 8 1.2 0', 'B flood 1 0 6', 'B worm 6 1.3 8'],
        ['A ransom 2 4 4', 'A worm 8 1.2 0', 'B trojan 6 1.6 2'],
        ['A worm 7 1.2 0', 'A hotspot 6 1.3 8', 'B worm 8 1.2 3', 'B trojan 4 2.2 12'],
        ['A packer 1 0 2', 'A worm 10 1.0 3', 'B flood 2 5 6', 'B ransom 1 0 12'],
        ['A trojan 8 1.4 0', 'A packer 1 0 5', 'B worm 12 1.0 2', 'B hotspot 5 1.3 12'],
        ['A flood 3 4 0', 'A worm 10 1.0 2', 'B ransom 3 3.5 3', 'B trojan 8 1.3 6'],
        ['A hotspot 8 1.1 4', 'A packer 2 6 2', 'A worm 8 1.0 0', 'B flood 3 4 4', 'B ransom 2 5 10'],
        ['A worm 14 0.9 0', 'A trojan 6 1.4 8', 'B packer 2 7 2', 'B flood 2 5 8', 'B hotspot 6 1.2 14'],
        ['A ransom 4 3 2', 'A flood 3 4 6', 'A worm 8 1.0 0', 'B trojan 10 1.1 3', 'B packer 2 6 8', 'B hotspot 5 1.2 16'],
        ['A flood 4 3.5 0', 'A packer 2 6 4', 'A worm 12 0.9 2', 'A hotspot 6 1.2 14', 'B ransom 4 3 4', 'B trojan 8 1.2 0', 'B worm 8 1.0 10'],
        ['A worm 16 0.8 0', 'A ransom 3 3.5 6', 'A hotspot 8 1.0 14', 'B flood 4 3.5 3', 'B packer 3 5 6', 'B trojan 8 1.2 10'],
        ['A boss:wankui 1 0 8', 'A worm 12 1.0 0', 'B worm 12 1.0 2', 'B trojan 6 1.5 12', 'B flood 2 6 18']
      ]
    },
    {
      id: 'backbone', name: '骨干流域', kind: '跨网专线与双活数据中心', sub: '公网流 · 专线隧道 · 旧专线 · 双活数据中心',
      waves: 15, start: { c: 400, i: 35 }, hpBase: 0.86, seed: 2202,
      palette: { bg: 0x0a0a1c, fog: 0x0b0b22, link: 0x4a4aa0, glow: 0x8f8cff, accent: 0xffb23e, layer: 0x3a2f7a, far: 0xa48cff },
      rows: [
        '...................',
        '.A.........C.....B.',
        '.LP.PDPDPDPLPDPDPL.',
        '.LLLLLLLLLLLLLLLLL.',
        '..P1PPDPDPPDP2DPDP.',
        'FFFLFFFFFFFFFOFFFFF',
        'FFFLFFFFFFFFFOFFFFF',
        '..P3PPDPDPPDP4PDP..',
        '..PLPDPPDPPDPLPDP..',
        '...LLLL5LLLLLLL6L..',
        '...PPPPLPPPPPPPLP..',
        '.......x.......y...'
      ],
      nodes: {
        '1': { name: '隧道北口', note: 'A 默认由此进入专线隧道' },
        '2': { name: '专线汇聚', note: 'C、B 平时在此汇流后走旧专线' },
        '3': { name: '隧道南口', note: '隧道进入南侧接入环的出口' },
        '4': { name: '旧专线南口', note: '旧专线进入南侧接入环的出口' },
        '5': { name: 'X 前置节点', note: '数据中心 X 的最后一道关口' },
        '6': { name: 'Y 前置节点', note: '数据中心 Y 的最后一道关口' }
      },
      entries: { A: { name: '互联网' }, B: { name: '云端互联' }, C: { name: '分支专线' } },
      exits: { x: { name: '数据中心 X', id: 'X' }, y: { name: '数据中心 Y', id: 'Y' } },
      desc: '入口 A“互联网”、C“分支专线”、B“云端互联”通向互为备份的数据中心 X、Y。公网流横贯战场，专线隧道与旧专线构成两个不同的跨越点。C、B 平时经旧专线汇流。',
      tips: [
        '隔离专线汇聚节点，C、B 被导向另一座数据中心，并与 A 的流量在隧道口交汇。',
        '隔离 X 或 Y 的前置节点，会把流量整体推向另一座数据中心。',
        '旧专线上的敌人减速并显形，但它是 C、B 的默认近路。'
      ],
      think: '两个跨越点、两个出口：隔离汇聚节点能把 C、B 从旧专线拉到隧道，与 A 混编——隧道口的火力要同时应付三个入口；也可以反过来把 A 推向旧专线。X、Y 互为备份，把压力集中到一座数据中心时，另一座会暂时空闲。',
      floodWave: 9,
      waveList: [
        ['A worm 6 1.4 0', 'C worm 5 1.6 4'],
        ['A worm 8 1.2 0', 'C worm 5 1.4 3', 'B trojan 4 2.4 8'],
        ['A trojan 5 1.8 0', 'B worm 6 1.3 4', 'C flood 1 0 8', 'C worm 4 1.4 10'],
        ['A worm 6 1.2 0', 'A ransom 2 4 5', 'B trojan 6 1.6 2', 'C worm 8 1.2 6'],
        ['A worm 5 1.2 0', 'A hotspot 6 1.3 6', 'B flood 2 5 4', 'B worm 5 1.2 8', 'C trojan 6 1.6 2'],
        ['A packer 1 0 3', 'A worm 10 1.0 4', 'B worm 8 1.1 0', 'B hotspot 5 1.3 12', 'C ransom 2 4 6', 'C flood 1 0 10'],
        ['A flood 2 5 0', 'A trojan 8 1.3 2', 'B packer 2 6 3', 'B worm 8 1.0 4', 'C ransom 3 3.5 4', 'C worm 6 1.1 0'],
        ['A worm 12 0.9 0', 'A hotspot 6 1.2 12', 'B flood 3 4 3', 'B trojan 6 1.3 6', 'C packer 2 6 2', 'C worm 10 1.0 4'],
        ['A worm 14 0.8 0', 'A trojan 6 1.2 4', 'A hotspot 6 1.1 12', 'B flood 3 3.5 0', 'B ransom 3 3.5 3', 'B worm 10 0.9 6', 'C worm 14 0.8 0', 'C packer 2 6 4', 'C trojan 6 1.2 8'],
        ['A ransom 4 3 2', 'A flood 2 5 8', 'B trojan 10 1.1 3', 'B hotspot 8 1.0 12', 'C packer 3 5 4', 'C worm 12 0.9 0'],
        ['A packer 3 5 2', 'A worm 16 0.8 0', 'B flood 4 3.5 4', 'B ransom 3 3.5 8', 'C trojan 10 1.1 2', 'C hotspot 6 1.1 14'],
        ['A flood 4 3.5 0', 'A trojan 8 1.2 4', 'A hotspot 6 1.1 14', 'B worm 16 0.8 2', 'B packer 2 6 8', 'C ransom 4 3 4', 'C flood 2 5 10'],
        ['A worm 18 0.75 0', 'A ransom 4 3 8', 'B hotspot 10 0.9 4', 'B flood 4 3.5 8', 'B trojan 8 1.2 12', 'C packer 4 4.5 2', 'C worm 14 0.8 6'],
        ['A flood 5 3.2 0', 'A packer 3 5 4', 'A trojan 10 1.1 8', 'B ransom 5 2.8 2', 'B worm 16 0.8 4', 'B hotspot 8 1.0 14', 'C flood 4 3.5 6', 'C trojan 10 1.1 10', 'C worm 12 0.9 0'],
        ['B boss:shenlou 1 0 8', 'A worm 12 1.0 0', 'C worm 12 1.0 2', 'B trojan 6 1.5 12', 'A flood 2 6 16', 'C packer 2 6 18']
      ]
    },
    {
      id: 'airgap', name: '气隙深层', kind: '工控网', sub: '中央气隙 · 运维环 · 老工控总线',
      waves: 16, start: { c: 520, i: 40 }, hpBase: 0.66, seed: 3303,
      palette: { bg: 0x0c0a08, fog: 0x100d0a, link: 0x8a5a1e, glow: 0xffa53e, accent: 0xff7a3e, layer: 0x6a3d14, far: 0xffb060 },
      rows: [
        '...................',
        '.....A..B...C......',
        '...PPLPPLPPPLPPP...',
        '..LL1L2LLLLLLL3LL..',
        '.POPLGGGGGGGGGLPOP.',
        '.POPLGGGGGGGGGLPOP.',
        '.POP4GGGGGGGGG5POP.',
        '.POPLGGGGGGGGGLPOP.',
        '.POPLGGGGGGGGGLPOP.',
        '..OP6LLLLLLLLL7PO..',
        '..LLLPPPPPPPPPLLL..',
        '....x.........y....'
      ],
      nodes: {
        '1': { name: '运维环西北角', note: 'A 由此进入西侧通道' },
        '2': { name: '运维环北段', note: 'B 默认由此转向西侧通道' },
        '3': { name: '运维环东北角', note: 'C 由此进入东侧通道' },
        '4': { name: '西侧通道', note: '西侧狭窄通道的中段' },
        '5': { name: '东侧通道', note: '东侧狭窄通道的中段' },
        '6': { name: '运维环西南角', note: '过程控制核心 X 的入口' },
        '7': { name: '运维环东南角', note: '安全联锁核心 Y 的入口' }
      },
      entries: { A: { name: '运维跳板机' }, B: { name: '办公网下行' }, C: { name: '供应商远程维护' } },
      exits: { x: { name: '过程控制核心', id: 'X' }, y: { name: '安全联锁核心', id: 'Y' } },
      desc: '入口 A“运维跳板机”、B“办公网下行”、C“供应商远程维护”围绕中央气隙接入，出口是“过程控制核心”X 和“安全联锁核心”Y。运维环绕过气隙连通南北，老工控总线组成较慢的支路。',
      tips: [
        '隔离运维环上的不同节点，入侵流量会在东西两条狭窄通道间转移。',
        '两条通道都受阻时，敌人只能走外侧的老工控总线：慢，但会显形。',
        '两个核心此消彼长：把流量从西侧通道赶向东侧，Y 的压力会骤增。'
      ],
      think: '默认 A、B 走西侧通道压向 X，C 走东侧通道压向 Y。隔离通道中段会让整条流量改走另一侧；隔离环角则把两个入口拆向不同核心。两侧通道都很窄，适合用朝向固定的拦截器封锁正面，也适合用沙箱覆盖整段。',
      floodWave: 9,
      waveList: [
        ['A worm 6 1.4 0', 'C worm 5 1.6 4'],
        ['A worm 6 1.3 0', 'B trojan 4 2.2 6', 'C worm 6 1.4 3'],
        ['A trojan 6 1.6 0', 'B worm 6 1.3 4', 'C flood 1 0 8', 'C worm 4 1.4 10'],
        ['A worm 6 1.2 0', 'A ransom 2 4 5', 'B trojan 6 1.6 2', 'C worm 8 1.2 6'],
        ['A hotspot 6 1.3 6', 'B worm 8 1.2 0', 'C packer 1 0 3', 'C trojan 4 2.0 6'],
        ['A flood 2 5 0', 'A worm 8 1.1 2', 'B hotspot 6 1.2 8', 'B trojan 4 2 4', 'C ransom 2 4 6', 'C worm 6 1.2 0'],
        ['A packer 2 6 2', 'A trojan 8 1.3 0', 'B flood 2 5 4', 'B worm 8 1.1 0', 'C ransom 3 3.5 4', 'C hotspot 6 1.2 12'],
        ['A worm 14 0.9 0', 'A hotspot 6 1.2 12', 'B ransom 3 3.5 3', 'B trojan 8 1.2 6', 'C flood 3 4 2', 'C packer 2 6 6', 'C worm 8 1.0 0'],
        ['A flood 3 3.5 0', 'A worm 14 0.8 2', 'A trojan 6 1.2 6', 'B packer 3 5 0', 'B ransom 4 3 3', 'B worm 12 0.9 5', 'C flood 3 3.5 0', 'C trojan 8 1.2 4', 'C hotspot 8 1.0 10'],
        ['A ransom 4 3 2', 'A trojan 8 1.2 6', 'B flood 3 4 4', 'B worm 12 0.9 0', 'C packer 3 5 2', 'C hotspot 8 1.0 12'],
        ['A packer 3 5 2', 'A worm 16 0.8 0', 'B hotspot 8 1.0 6', 'B trojan 8 1.2 10', 'C flood 4 3.5 4', 'C ransom 3 3.5 8'],
        ['A flood 3 3.5 0', 'A trojan 8 1.2 4', 'B ransom 4 3 4', 'B packer 2 6 8', 'C worm 13 0.9 0', 'C hotspot 6 1.1 14'],
        ['A worm 15 0.8 0', 'A hotspot 8 1.0 10', 'B flood 3 3.5 3', 'B trojan 8 1.2 6', 'C packer 4 4.5 2', 'C ransom 4 3 8'],
        ['A ransom 5 2.8 2', 'A flood 3 3.5 6', 'A packer 2 6 10', 'B worm 13 0.9 0', 'B hotspot 8 1.0 12', 'C trojan 10 1.1 3', 'C flood 3 4 8'],
        ['A trojan 9 1.1 0', 'A packer 3 5 4', 'A worm 10 1.0 8', 'B flood 4 3.2 2', 'B ransom 4 3 6', 'B hotspot 8 1.0 14', 'C worm 13 0.9 0', 'C packer 3 5 8', 'C ransom 3 3.5 12'],
        ['A boss:zheying 1 0 8', 'A worm 10 1.1 0', 'B trojan 6 1.5 10', 'C worm 10 1.1 2', 'C flood 2 6 16', 'B packer 2 6 18']
      ]
    }
  ];

  TD.MAP_BY_ID = {};
  TD.MAPS.forEach(function (m) { TD.MAP_BY_ID[m.id] = m; });

  /* 解析波次字符串： "A worm 6 1.4 0" → {entry, type, count, gap, delay} */
  TD.parseWaves = function (map) {
    return map.waveList.map(function (list, wi) {
      return list.map(function (s) {
        var p = s.split(/\s+/);
        var type = p[1], boss = null;
        if (type.indexOf('boss:') === 0) { boss = type.slice(5); type = 'boss'; }
        return { entry: p[0], type: type, boss: boss, count: parseInt(p[2], 10), gap: parseFloat(p[3]), delay: parseFloat(p[4]) };
      });
    });
  };

  /* 某一波的流量预报：按入口汇总 */
  TD.forecast = function (map, wi, waves) {
    var out = {};
    var list = (waves || TD.parseWaves(map))[wi] || [];
    list.forEach(function (grp) {
      var e = out[grp.entry] = out[grp.entry] || { entry: grp.entry, total: 0, items: [] };
      var t = grp.type === 'boss' ? grp.boss : grp.type;
      var it = null;
      for (var i = 0; i < e.items.length; i++) if (e.items[i].type === t) it = e.items[i];
      if (!it) { it = { type: t, count: 0 }; e.items.push(it); }
      it.count += grp.count;
      e.total += grp.count;
    });
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
