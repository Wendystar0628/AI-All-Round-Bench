// Three distinct network topology maps for 《网络安全攻防战》
// Grid legend:
//   L = normal link (road)
//   O = legacy link (slows ground enemies, reveals disguised units, cost 1.95)
//   N = switch node (can be isolated to dynamically reroute traffic)
//   P = elevated platform (for Interceptor / Sandbox / Repair)
//   X = solid infrastructure obstacle
//   W = public internet river trench (Map 2)
//   G = air-gap containment chasm (Map 3)
//   A, B, C = entry portals
//   E = single exit (Map 1) | x, y = dual exits X, Y (Maps 2 & 3)

function buildGrid(w, h, fill, ops) {
  const arr = Array.from({ length: h }, () => Array(w).fill(fill));
  const set = (x, y, ch) => {
    if (x >= 0 && y >= 0 && x < w && y < h) arr[y][x] = ch;
  };
  const hline = (x0, x1, y, ch) => {
    const [a, b] = x0 <= x1 ? [x0, x1] : [x1, x0];
    for (let x = a; x <= b; x++) set(x, y, ch);
  };
  const vline = (x, y0, y1, ch) => {
    const [a, b] = y0 <= y1 ? [y0, y1] : [y1, y0];
    for (let y = a; y <= b; y++) set(x, y, ch);
  };
  const rect = (x0, y0, x1, y1, ch) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, ch);
  };
  ops({ set, hline, vline, rect });
  return arr.map((r) => r.join(''));
}

const g = (entry, type, count, delay, interval) => ({ entry, type, count, delay, interval });

export const GAME_MAPS = {
  intranet: {
    id: 'intranet',
    name: '分段内网',
    subtitle: '企业网 · DMZ / 办公 / 业务 / 灾备环',
    theme: 'intranet',
    difficulty: '标准 · 14 波',
    totalWaves: 14,
    startCompute: 290,
    startIntel: 42,
    coreMaxHp: 20,
    width: 17,
    height: 11,
    defaultCamera: { yaw: 0.0, pitch: 0.92, distance: 39.8, targetX: 0, targetZ: 0.9 },
    palette: {
      skyTop: '#0a1628',
      skyBottom: '#1c3757',
      fog: '#132740',
      ambient: '#9ec0e0',
      sun: '#eef5ff',
      sunIntensity: 1.7,
      fill: '#38bdf8',
      fillIntensity: 0.72,
      accent: '#2ee6d6',
      deck: '#162436',
      deckEdge: '#325275',
      protocolA: '#1d4ed8',
      protocolB: '#2ee6d6',
    },
    lore: '汐域企业核心网遭遇蛰影渗透。入口 A“门户网站”与入口 B“邮件网关”分接办公与业务网段，经 DMZ 互联汇往南端“核心数据库”。外围旧系统网段与灾备环构成容灾旁路。',
    tacticsTip: '隔离【西边界】迫使 A 改走 DMZ 互联与 B 汇流；隔离【东边界】将 B 推入灾备环；隔离【业务枢轴】或【核心前置】将同时分流 A、B 至两侧外环。',
    grid: buildGrid(17, 11, 'P', ({ set, hline, vline, rect }) => {
      // Architectural rack blocks
      set(0, 0, 'X'); set(1, 0, 'X'); set(15, 0, 'X'); set(16, 0, 'X');
      set(0, 1, 'X'); set(16, 1, 'X');
      set(0, 2, 'X'); set(16, 2, 'X');
      set(8, 0, 'X'); set(7, 2, 'X'); set(9, 2, 'X');
      set(0, 4, 'X'); set(16, 4, 'X');
      set(0, 5, 'X'); set(16, 5, 'X');
      set(0, 6, 'X'); set(16, 6, 'X');
      set(0, 7, 'X'); set(16, 7, 'X');
      set(0, 8, 'X'); set(16, 8, 'X');
      set(0, 9, 'X'); set(16, 9, 'X');
      rect(0, 10, 7, 10, 'X');
      rect(9, 10, 16, 10, 'X');
      set(4, 7, 'X'); set(12, 7, 'X');

      // DMZ 互联 (North bridge, y=1, x=2..11 -> merges into Business trunk, cost < West Old Ring!)
      hline(2, 11, 1, 'L');
      vline(2, 1, 3, 'L');
      vline(11, 1, 3, 'L');

      // Office <-> Business legacy link connector
      hline(6, 10, 4, 'O');

      // A & B horizontal entry trunks
      hline(1, 5, 3, 'L');
      hline(11, 15, 3, 'L');

      // Inner vertical trunks down to Business Hub (8,6)
      vline(5, 3, 6, 'L');
      vline(11, 3, 6, 'L');
      hline(5, 11, 6, 'L');

      // Center core spine: N3(8,6) -> N4(8,8) -> E(8,10)
      vline(8, 6, 9, 'L');

      // West Outer Ring (旧系统网段 - all legacy O so A prefers DMZ 互联 when N1 isolated!)
      vline(1, 4, 9, 'O');
      hline(1, 7, 9, 'O');
      set(1, 3, 'O'); // cost 27.35 > DMZ 25.45!

      // East Outer Ring (灾备环 - normal fast L with 2 legacy inspection tiles)
      vline(15, 4, 9, 'L');
      hline(9, 15, 9, 'L');
      set(15, 6, 'O'); set(15, 7, 'O');

      // Portals & Nodes
      set(0, 3, 'A');
      set(16, 3, 'B');
      set(8, 10, 'E');
      set(4, 3, 'N');  // N1 西边界节点
      set(12, 3, 'N'); // N2 东边界节点
      set(8, 6, 'N');  // N3 业务枢轴
      set(8, 8, 'N');  // N4 核心前置
    }),
    entries: [
      { id: 'A', name: '门户网站', x: 0, y: 3, color: '#2ee6d6' },
      { id: 'B', name: '邮件网关', x: 16, y: 3, color: '#ffb347' },
    ],
    exits: [
      { id: 'E', name: '核心数据库', x: 8, y: 10, color: '#60a5fa' },
    ],
    nodes: [
      { id: 'N1', name: '西边界节点', x: 4, y: 3, desc: '办公网段入口：隔离后 A 改走 DMZ 互联折向东侧，与 B 汇流。' },
      { id: 'N2', name: '东边界节点', x: 12, y: 3, desc: '业务网段入口：隔离后 B 转向东侧灾备环绕行。' },
      { id: 'N3', name: '业务枢轴', x: 8, y: 6, desc: '办公与业务主干汇合点：隔离后 A/B 分流至旧系统网段与灾备环。' },
      { id: 'N4', name: '核心前置', x: 8, y: 8, desc: '核心数据库前的最后咽喉：隔离后两路同时转向两侧外环。' },
    ],
    districts: [
      { label: 'DMZ 互联', x: 8, y: 1.0, color: '#2ee6d6' },
      { label: '办公网段', x: 5.0, y: 4.8, color: '#93c5fd' },
      { label: '业务网段', x: 11.0, y: 4.8, color: '#fcd34d' },
      { label: '旧系统网段', x: 1.2, y: 6.5, color: '#f59e0b' },
      { label: '灾备环', x: 14.8, y: 6.5, color: '#38bdf8' },
    ],
    bossId: 'wankui',
    waves: [
      { num: 1, title: '探针试探', intel: 8, groups: [g('A', 'worm', 4, 0, 1.8), g('B', 'worm', 2, 2.8, 1.9)] },
      { num: 2, title: '双路蠕虫', intel: 8, groups: [g('A', 'worm', 7, 0, 1.25), g('B', 'worm', 6, 0.8, 1.3)] },
      { num: 3, title: '洪泛初袭', intel: 10, groups: [g('A', 'worm', 6, 0, 1.1), g('A', 'flooder', 2, 2.0, 2.8), g('B', 'worm', 5, 1.0, 1.2)] },
      { num: 4, title: '伪装木马', intel: 10, newEnemy: 'trojan', groups: [g('A', 'trojan', 4, 0, 1.6), g('B', 'worm', 6, 0.5, 1.1), g('B', 'trojan', 2, 3.0, 1.8)] },
      { num: 5, title: '无线渗透', intel: 11, newEnemy: 'rogueap', groups: [g('A', 'rogueap', 4, 0, 1.5), g('B', 'rogueap', 3, 1.5, 1.6), g('A', 'worm', 6, 0.8, 1.1)] },
      { num: 6, title: '勒索加密', intel: 12, newEnemy: 'ransomware', groups: [g('A', 'flooder', 2, 0, 2.6), g('B', 'ransomware', 3, 1.0, 2.2), g('A', 'worm', 6, 2.0, 1.0)] },
      { num: 7, title: 'DMZ 拉锯', intel: 12, groups: [g('A', 'trojan', 5, 0, 1.3), g('B', 'flooder', 3, 0.5, 2.3), g('B', 'rogueap', 4, 2.0, 1.4)] },
      { num: 8, title: '加壳掩护', intel: 13, newEnemy: 'packer', groups: [g('A', 'packer', 2, 0, 3.2), g('A', 'worm', 8, 0.4, 0.9), g('B', 'ransomware', 3, 1.2, 2.0)] },
      { num: 9, title: '节点压制', intel: 14, groups: [g('A', 'flooder', 3, 0, 2.0), g('B', 'packer', 2, 0.5, 2.8), g('B', 'trojan', 5, 1.0, 1.2), g('A', 'rogueap', 4, 3.0, 1.2)] },
      { num: 10, title: '暗流并发', intel: 14, groups: [g('A', 'ransomware', 3, 0, 2.0), g('B', 'ransomware', 3, 0.8, 2.0), g('A', 'worm', 9, 0.5, 0.85), g('B', 'flooder', 3, 2.5, 2.2)] },
      { num: 11, title: '空地联动', intel: 15, groups: [g('A', 'rogueap', 6, 0, 1.05), g('B', 'rogueap', 5, 0.8, 1.1), g('A', 'packer', 2, 1.0, 2.6), g('B', 'trojan', 5, 1.8, 1.2)] },
      { num: 12, title: '全网冲击', intel: 16, groups: [g('A', 'flooder', 4, 0, 1.9), g('B', 'flooder', 4, 0.6, 1.9), g('A', 'ransomware', 3, 1.8, 2.0), g('B', 'packer', 2, 1.5, 2.8)] },
      { num: 13, title: '暴风前夜', intel: 18, groups: [g('A', 'packer', 3, 0, 2.5), g('A', 'trojan', 6, 0.5, 1.05), g('B', 'ransomware', 4, 0.8, 1.8), g('B', 'rogueap', 6, 2.2, 1.0)] },
      { num: 14, title: '首领：万傀降临', intel: 25, boss: 'wankui', groups: [g('A', 'wankui', 1, 0.5, 1.0), g('B', 'packer', 2, 2.0, 3.8), g('B', 'worm', 8, 3.5, 1.0), g('A', 'ransomware', 2, 6.0, 3.5), g('B', 'rogueap', 4, 8.0, 1.6)] },
    ],
  },

  backbone: {
    id: 'backbone',
    name: '骨干流域',
    subtitle: '跨网专线 · 公网流与双活数据中心',
    theme: 'backbone',
    difficulty: '进阶 · 15 波',
    totalWaves: 15,
    startCompute: 310,
    startIntel: 46,
    coreMaxHp: 22,
    width: 18,
    height: 11,
    defaultCamera: { yaw: 0.0, pitch: 0.92, distance: 41.5, targetX: -0.6, targetZ: 0.75 },
    palette: {
      skyTop: '#061224',
      skyBottom: '#172554',
      fog: '#0f1c3d',
      ambient: '#8eaee6',
      sun: '#dbeeff',
      sunIntensity: 1.65,
      fill: '#a855f7',
      fillIntensity: 0.72,
      accent: '#38bdf8',
      deck: '#121f36',
      deckEdge: '#2e4677',
      protocolA: '#0284c7',
      protocolB: '#8b5cf6',
    },
    lore: '汹涌的公网流横贯战场，隔开北侧互联网接入与南侧分支/云端专线。数据中心 X 与 Y 互为双活备份，专线隧道与旧专线构成不同代价的跨流节点。',
    tacticsTip: 'C 与 B 平时经旧专线汇流赴数据中心 X；隔离【南汇聚】会使 C 改道南旁路赴 Y、B 经西专线隧道北上与 A 汇流；隔离【北核心闸】可将三路同时导向 Y。第 11 波迎战三入口“洪峰”！',
    grid: buildGrid(18, 11, 'P', ({ set, hline, vline }) => {
      // Corner tech structures
      set(0, 0, 'X'); set(1, 0, 'X'); set(16, 0, 'X'); set(17, 0, 'X');
      set(0, 10, 'X'); set(1, 10, 'X'); set(17, 10, 'X');
      set(17, 1, 'X'); set(17, 2, 'X'); set(17, 3, 'X'); set(17, 4, 'X');
      set(17, 6, 'X'); set(17, 7, 'X'); set(17, 9, 'X');
      set(6, 4, 'X'); set(10, 4, 'X'); set(15, 3, 'X');
      set(6, 6, 'X'); set(10, 6, 'X');
      set(0, 3, 'X'); set(0, 4, 'X'); set(0, 6, 'X'); set(0, 7, 'X');

      // Public Internet River W cutting horizontally across y=5
      hline(0, 17, 5, 'W');

      // Crossings over W:
      // 1. West Dedicated Tunnel (detours via x=1,y=3..6 so B/C naturally converge on 旧专线!)
      vline(4, 1, 3, 'L');
      hline(1, 4, 3, 'L');
      vline(1, 3, 6, 'L');
      hline(1, 4, 6, 'L');
      vline(4, 6, 8, 'L');
      set(1, 5, 'L'); // river tunnel span

      // 2. Central Old Dedicated Line (旧专线!)
      vline(8, 1, 8, 'L');
      set(8, 4, 'O'); set(8, 5, 'O'); set(8, 6, 'O');

      // 3. East Bridge (x=14)
      vline(14, 1, 8, 'L');

      // North Backbone (y=1) feeding DC X(10,0)
      hline(1, 14, 1, 'L');
      set(10, 0, 'x');

      // South Backbone (y=8) from B(0,8) to (8,8), joined by C(6,10)
      hline(1, 8, 8, 'L');
      vline(6, 8, 9, 'L');
      set(6, 10, 'C');
      set(0, 1, 'A');
      set(0, 8, 'B');

      // South bypass arc from (6,9) across to (14,9) -> (14,8) -> DC Y(17,8)
      hline(7, 14, 9, 'L');
      set(9, 9, 'O'); set(10, 9, 'O'); set(11, 9, 'O'); set(12, 9, 'O'); set(13, 9, 'O'); set(14, 9, 'O');
      hline(14, 16, 8, 'L');
      set(17, 8, 'y');

      // Switch Nodes (all 4 on active baseline routes, zero sealing!)
      set(6, 1, 'N');  // N1 北西干线 (isolating pushes A through West Tunnel)
      set(10, 1, 'N'); // N2 北核心闸 (isolating pushes A/B/C all to DC Y!)
      set(8, 8, 'N');  // N3 南汇聚节点 (isolating pushes B/C to DC Y via South bypass!)
      set(8, 3, 'N');  // N4 旧专线北口 (isolating pushes B/C via West Tunnel to merge with A!)
    }),
    entries: [
      { id: 'A', name: '互联网', x: 0, y: 1, color: '#38bdf8' },
      { id: 'B', name: '云端互联', x: 0, y: 8, color: '#4ade80' },
      { id: 'C', name: '分支专线', x: 6, y: 10, color: '#fb923c' },
    ],
    exits: [
      { id: 'X', name: '数据中心 X', x: 10, y: 0, color: '#38bdf8' },
      { id: 'Y', name: '数据中心 Y', x: 17, y: 8, color: '#4ade80' },
    ],
    nodes: [
      { id: 'N1', name: '北西干线', x: 6, y: 1, desc: '北岸西段干线：隔离后 A 经西专线隧道南下，从南岸与 B/C 汇流。' },
      { id: 'N2', name: '北核心闸', x: 10, y: 1, desc: '直通数据中心 X 的总枢轴：隔离后 A、B、C 三路同时改道数据中心 Y。' },
      { id: 'N3', name: '南汇聚节点', x: 8, y: 8, desc: 'C 与 B 经旧专线赴 X 的汇流点：隔离后 C 改走南旁路赴 Y，B 经西专线隧道北上与 A 汇流。' },
      { id: 'N4', name: '旧专线北口', x: 8, y: 3, desc: '旧专线跨流北口：隔离后 B 经西专线隧道北上汇入 A 的北岸战线，C 改走南旁路奔赴 Y。' },
    ],
    districts: [
      { label: '公网流', x: 4.5, y: 5, color: '#38bdf8' },
      { label: '西专线隧道', x: 1.0, y: 5, color: '#818cf8' },
      { label: '旧专线', x: 8.0, y: 5, color: '#f59e0b' },
      { label: '东跨桥', x: 14.0, y: 5, color: '#4ade80' },
      { label: '南旁路', x: 12.8, y: 9.2, color: '#fb923c' },
    ],
    bossId: 'mirage',
    waves: [
      { num: 1, title: '骨干探测', intel: 8, groups: [g('A', 'worm', 3, 0, 1.8), g('B', 'worm', 2, 1.4, 1.9), g('C', 'worm', 2, 2.8, 1.9)] },
      { num: 2, title: '双活试压', intel: 9, groups: [g('A', 'worm', 6, 0, 1.25), g('B', 'worm', 5, 0.6, 1.25), g('C', 'worm', 5, 1.2, 1.25)] },
      { num: 3, title: '旧专线阻塞', intel: 10, groups: [g('B', 'flooder', 2, 0, 2.6), g('C', 'worm', 6, 0.6, 1.1), g('A', 'worm', 6, 1.2, 1.1)] },
      { num: 4, title: '伪装混流', intel: 11, newEnemy: 'trojan', groups: [g('A', 'trojan', 5, 0, 1.35), g('B', 'worm', 6, 0.5, 1.15), g('C', 'trojan', 4, 1.8, 1.45)] },
      { num: 5, title: '越流飞袭', intel: 12, newEnemy: 'rogueap', groups: [g('A', 'rogueap', 5, 0, 1.3), g('B', 'rogueap', 4, 1.0, 1.4), g('C', 'flooder', 2, 0.5, 2.5)] },
      { num: 6, title: '跨网勒索', intel: 12, newEnemy: 'ransomware', groups: [g('A', 'ransomware', 3, 0, 2.1), g('B', 'worm', 7, 0.4, 1.0), g('C', 'ransomware', 2, 1.6, 2.3)] },
      { num: 7, title: '加壳编队', intel: 13, newEnemy: 'packer', groups: [g('B', 'packer', 2, 0, 3.0), g('C', 'flooder', 3, 0.5, 2.2), g('A', 'trojan', 5, 1.0, 1.25)] },
      { num: 8, title: '两岸牵制', intel: 14, groups: [g('A', 'flooder', 3, 0, 2.0), g('A', 'rogueap', 5, 1.5, 1.2), g('B', 'ransomware', 3, 0.4, 2.0), g('C', 'packer', 2, 1.2, 2.8)] },
      { num: 9, title: '隧道破点', intel: 15, groups: [g('B', 'flooder', 4, 0, 1.9), g('C', 'trojan', 6, 0.6, 1.1), g('A', 'packer', 2, 0.8, 2.6), g('A', 'worm', 8, 2.0, 0.85)] },
      { num: 10, title: '风暴预兆', intel: 15, groups: [g('A', 'ransomware', 4, 0, 1.85), g('B', 'rogueap', 6, 0.5, 1.05), g('C', 'ransomware', 3, 1.2, 2.0), g('C', 'worm', 8, 0.4, 0.9)] },
      { num: 11, title: '【洪峰】三路并发', intel: 19, surge: true, groups: [
        g('A', 'flooder', 4, 0, 1.65), g('A', 'worm', 10, 0.3, 0.72), g('A', 'rogueap', 5, 2.0, 1.1),
        g('B', 'flooder', 4, 0.2, 1.65), g('B', 'trojan', 6, 0.6, 0.95), g('B', 'packer', 2, 2.2, 2.5),
        g('C', 'flooder', 3, 0.4, 1.7), g('C', 'ransomware', 3, 0.8, 1.8), g('C', 'worm', 10, 0.2, 0.72),
      ]},
      { num: 12, title: '专线重构', intel: 16, groups: [g('A', 'packer', 3, 0, 2.3), g('B', 'ransomware', 4, 0.5, 1.8), g('C', 'trojan', 6, 0.8, 1.05), g('A', 'rogueap', 5, 2.4, 1.1)] },
      { num: 13, title: '双活承压', intel: 17, groups: [g('A', 'flooder', 4, 0, 1.85), g('B', 'flooder', 4, 0.4, 1.85), g('C', 'packer', 3, 0.8, 2.4), g('B', 'rogueap', 6, 2.0, 1.0)] },
      { num: 14, title: '镜像前奏', intel: 19, groups: [g('A', 'trojan', 7, 0, 1.0), g('B', 'ransomware', 4, 0.6, 1.75), g('C', 'flooder', 4, 0.5, 1.8), g('A', 'packer', 3, 1.5, 2.4)] },
      { num: 15, title: '首领：蜃楼现身', intel: 30, boss: 'mirage', groups: [g('A', 'mirage', 1, 0.5, 1.0), g('B', 'flooder', 3, 2.5, 2.8), g('C', 'packer', 2, 3.0, 3.2), g('B', 'rogueap', 5, 6.5, 1.3), g('C', 'ransomware', 3, 7.5, 2.6)] },
    ],
  },

  airgap: {
    id: 'airgap',
    name: '气隙深层',
    subtitle: '工控网 · 中央气隙与运维环',
    theme: 'airgap',
    difficulty: '高难 · 16 波',
    totalWaves: 16,
    startCompute: 330,
    startIntel: 50,
    coreMaxHp: 22,
    width: 17,
    height: 11,
    defaultCamera: { yaw: 0.0, pitch: 0.92, distance: 39.8, targetX: 0, targetZ: 0.75 },
    palette: {
      skyTop: '#12110f',
      skyBottom: '#2d261e',
      fog: '#1e1a15',
      ambient: '#c9b394',
      sun: '#ffe8c7',
      sunIntensity: 1.72,
      fill: '#22d3ee',
      fillIntensity: 0.65,
      accent: '#f59e0b',
      deck: '#201e1b',
      deckEdge: '#4d412d',
      protocolA: '#b45309',
      protocolB: '#0891b2',
    },
    lore: '深埋于地下的工控核心由中央气隙物理隔离。运维跳板机(A)、办公网下行(B)与供应商远程维护(C)环绕气隙接入，在过程控制核心(X)与安全联锁核心(Y)之间形成相互牵制。',
    tacticsTip: '运维环紧抱中央气隙，外侧为较慢的老工控总线。隔离运维环上的节点会让入侵流量在两侧通道间转移。第 12 波三路“洪峰”，第 16 波蛰影三阶段降临！',
    grid: buildGrid(17, 11, 'P', ({ set, hline, vline, rect }) => {
      set(0, 0, 'X'); set(16, 0, 'X'); set(0, 10, 'X'); set(16, 10, 'X');
      set(0, 1, 'X'); set(0, 2, 'X'); set(0, 3, 'X'); set(0, 4, 'X');
      set(0, 6, 'X'); set(0, 7, 'X'); set(0, 8, 'X'); set(0, 9, 'X');
      set(16, 1, 'X'); set(16, 3, 'X'); set(16, 4, 'X'); set(16, 5, 'X');
      set(16, 6, 'X'); set(16, 7, 'X'); set(16, 9, 'X');

      // Outer Old ICS Bus (legacy slow loop)
      hline(1, 15, 0, 'O');
      hline(1, 15, 10, 'O');
      vline(1, 0, 10, 'O');
      vline(15, 0, 10, 'O');

      // Central Air-Gap Chasm (G)
      rect(6, 3, 10, 7, 'G');

      // Ops Ring hugging the chasm
      hline(4, 12, 2, 'L');
      hline(4, 12, 8, 'L');
      vline(4, 2, 8, 'L');
      vline(12, 2, 8, 'L');

      // Connectors from entries to Ops Ring
      hline(0, 4, 5, 'L');
      vline(8, 0, 2, 'L');
      vline(8, 8, 10, 'L');

      // Connectors from Ops Ring to Exits X & Y
      hline(12, 16, 2, 'L');
      hline(12, 16, 8, 'L');

      set(0, 5, 'A');
      set(8, 0, 'B');
      set(8, 10, 'C');
      set(16, 2, 'x');
      set(16, 8, 'y');

      set(4, 5, 'N');  // N1 西运维节点
      set(8, 2, 'N');  // N2 北运维节点
      set(8, 8, 'N');  // N3 南运维节点
      set(12, 2, 'N'); // N4 东上枢轴
      set(12, 8, 'N'); // N5 东下枢轴
    }),
    entries: [
      { id: 'A', name: '运维跳板机', x: 0, y: 5, color: '#f59e0b' },
      { id: 'B', name: '办公网下行', x: 8, y: 0, color: '#22d3ee' },
      { id: 'C', name: '供应商远程维护', x: 8, y: 10, color: '#e879f9' },
    ],
    exits: [
      { id: 'X', name: '过程控制核心', x: 16, y: 2, color: '#f59e0b' },
      { id: 'Y', name: '安全联锁核心', x: 16, y: 8, color: '#22d3ee' },
    ],
    nodes: [
      { id: 'N1', name: '西运维节点', x: 4, y: 5, desc: '运维环西入口：隔离后 A 改走南侧老工控总线绕行，再从南闸汇入奔赴安全联锁核心 Y。' },
      { id: 'N2', name: '北运维节点', x: 8, y: 2, desc: '运维环北闸：隔离后 B 改走北侧老工控总线，延缓抵达过程控制核心。' },
      { id: 'N3', name: '南运维节点', x: 8, y: 8, desc: '运维环南闸：隔离后 C 改走南侧老工控总线赴 Y，A 则从南环切换至北运维环奔赴 X。' },
      { id: 'N4', name: '东上枢轴', x: 12, y: 2, desc: '通往过程控制核心 X 的环东节点：隔离后 B 改走北侧老工控总线，延缓抵达过程控制核心 X。' },
      { id: 'N5', name: '东下枢轴', x: 12, y: 8, desc: '通往安全联锁核心 Y 的环东节点：隔离后 A 转向北运维环赴 X，C 改走南侧老工控总线赴 Y。' },
    ],
    districts: [
      { label: '中央气隙', x: 8, y: 6.2, color: '#f43f5e' },
      { label: '运维环', x: 6.2, y: 2, color: '#fbbf24' },
      { label: '老工控总线', x: 4.0, y: 10.0, color: '#d97706' },
    ],
    bossId: 'zheying',
    waves: [
      { num: 1, title: '气隙侦测', intel: 9, groups: [g('A', 'worm', 3, 0, 1.75), g('B', 'worm', 2, 1.2, 1.85), g('C', 'worm', 2, 2.4, 1.85)] },
      { num: 2, title: '环道渗透', intel: 10, groups: [g('A', 'worm', 7, 0, 1.15), g('B', 'worm', 6, 0.5, 1.15), g('C', 'worm', 6, 1.0, 1.15)] },
      { num: 3, title: '重击总线', intel: 11, groups: [g('A', 'flooder', 3, 0, 2.2), g('B', 'worm', 6, 0.6, 1.1), g('C', 'flooder', 2, 1.4, 2.4)] },
      { num: 4, title: '潜影木马', intel: 12, newEnemy: 'trojan', groups: [g('A', 'trojan', 5, 0, 1.3), g('B', 'trojan', 4, 0.8, 1.35), g('C', 'worm', 7, 0.4, 1.0)] },
      { num: 5, title: '无线越隙', intel: 12, newEnemy: 'rogueap', groups: [g('A', 'rogueap', 5, 0, 1.25), g('B', 'rogueap', 4, 0.6, 1.35), g('C', 'rogueap', 4, 1.2, 1.35)] },
      { num: 6, title: '跳板勒索', intel: 13, newEnemy: 'ransomware', groups: [g('A', 'ransomware', 3, 0, 2.0), g('B', 'flooder', 3, 0.6, 2.1), g('C', 'ransomware', 3, 1.2, 2.0)] },
      { num: 7, title: '加壳方阵', intel: 14, newEnemy: 'packer', groups: [g('A', 'packer', 2, 0, 2.8), g('B', 'worm', 8, 0.4, 0.9), g('C', 'packer', 2, 0.8, 2.8), g('C', 'trojan', 4, 2.0, 1.25)] },
      { num: 8, title: '联锁告警', intel: 15, groups: [g('B', 'flooder', 4, 0, 1.8), g('C', 'flooder', 3, 0.5, 1.9), g('A', 'ransomware', 3, 0.8, 1.9), g('B', 'rogueap', 5, 2.2, 1.1)] },
      { num: 9, title: '双核拉锯', intel: 15, groups: [g('A', 'trojan', 6, 0, 1.1), g('A', 'packer', 2, 1.0, 2.6), g('B', 'ransomware', 3, 0.4, 1.9), g('C', 'trojan', 6, 0.8, 1.1)] },
      { num: 10, title: '深层封锁', intel: 16, groups: [g('A', 'flooder', 4, 0, 1.8), g('B', 'packer', 3, 0.6, 2.4), g('C', 'ransomware', 4, 0.5, 1.8), g('A', 'rogueap', 6, 2.0, 1.05)] },
      { num: 11, title: '暗网突袭', intel: 17, groups: [g('A', 'trojan', 7, 0, 0.98), g('B', 'flooder', 4, 0.4, 1.75), g('C', 'flooder', 4, 0.8, 1.75), g('C', 'rogueap', 6, 1.8, 1.0)] },
      { num: 12, title: '【洪峰】全面入侵', intel: 22, surge: true, groups: [
        g('A', 'flooder', 5, 0, 1.55), g('A', 'trojan', 7, 0.4, 0.9), g('A', 'ransomware', 3, 1.5, 1.8),
        g('B', 'flooder', 4, 0.2, 1.6), g('B', 'worm', 10, 0.4, 0.7), g('B', 'rogueap', 6, 1.8, 0.98),
        g('C', 'flooder', 4, 0.3, 1.6), g('C', 'packer', 3, 0.6, 2.3), g('C', 'worm', 10, 0.2, 0.7),
      ]},
      { num: 13, title: '协议风暴', intel: 18, groups: [g('A', 'ransomware', 4, 0, 1.75), g('B', 'ransomware', 4, 0.5, 1.75), g('C', 'trojan', 7, 0.6, 0.98), g('B', 'packer', 3, 1.4, 2.2)] },
      { num: 14, title: '联锁濒危', intel: 19, groups: [g('A', 'packer', 3, 0, 2.2), g('B', 'flooder', 5, 0.4, 1.65), g('C', 'flooder', 5, 0.8, 1.65), g('A', 'rogueap', 7, 1.6, 0.95)] },
      { num: 15, title: '影潮序幕', intel: 21, groups: [g('A', 'trojan', 8, 0, 0.95), g('B', 'ransomware', 4, 0.4, 1.7), g('C', 'packer', 3, 0.8, 2.2), g('C', 'rogueap', 7, 2.0, 0.95)] },
      { num: 16, title: '首领：蛰影现身', intel: 40, boss: 'zheying', groups: [g('A', 'zheying', 1, 0.6, 1.0), g('B', 'packer', 2, 2.5, 3.6), g('C', 'ransomware', 3, 3.5, 2.8), g('B', 'trojan', 5, 6.0, 1.4), g('C', 'rogueap', 5, 8.0, 1.3)] },
    ],
  },
};

export const MAP_ORDER = ['intranet', 'backbone', 'airgap'];
