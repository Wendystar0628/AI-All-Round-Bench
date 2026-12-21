/* 动态路由塔防 · 网格与寻路（Dijkstra 距离场、路线提取、连通性、BFS） */
(function (g) {
  'use strict';
  var TD = g.TD = g.TD || {};

  var DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];

  function Grid(map) {
    this.map = map;
    this.H = map.rows.length;
    this.W = map.rows[0].length;
    var W = this.W, H = this.H, N = W * H;
    this.N = N;
    this.cells = new Array(N);
    this.walk = new Uint8Array(N);
    this.type = new Array(N);
    this.nodes = [];
    this.entries = [];
    this.exits = [];
    this.nb = new Array(N);
    var nodeById = {};
    for (var z = 0; z < H; z++) {
      var row = map.rows[z];
      if (row.length !== W) throw new Error('地图 ' + map.id + ' 第 ' + z + ' 行宽度为 ' + row.length + '，应为 ' + W);
      for (var x = 0; x < W; x++) {
        var ch = row.charAt(x), i = z * W + x, type = 'void', walk = 0;
        if (ch === 'L') { type = 'link'; walk = 1; }
        else if (ch === 'O') { type = 'old'; walk = 1; }
        else if (ch === 'P') { type = 'platform'; }
        else if (ch === 'D' || ch === 'F' || ch === 'G') { type = 'obstacle'; }
        else if (ch >= '1' && ch <= '9') { type = 'node'; walk = 1; }
        else if (ch >= 'A' && ch <= 'C') { type = 'entry'; walk = 1; }
        else if (ch === 'x' || ch === 'y') { type = 'exit'; walk = 1; }
        var c = { idx: i, x: x, z: z, ch: ch, type: type, variant: ch, node: null, entry: null, exit: null };
        if (type === 'node') {
          var nd = { id: ch, index: this.nodes.length, name: (map.nodes[ch] || {}).name || ('节点 ' + ch), note: (map.nodes[ch] || {}).note || '', idx: i, x: x, z: z };
          c.node = nd; nodeById[ch] = nd; this.nodes.push(nd);
        } else if (type === 'entry') {
          var en = { id: ch, index: this.entries.length, name: (map.entries[ch] || {}).name || ch, idx: i, x: x, z: z };
          c.entry = en; this.entries.push(en);
        } else if (type === 'exit') {
          var ex = { id: map.exits[ch].id, index: this.exits.length, name: map.exits[ch].name, idx: i, x: x, z: z };
          c.exit = ex; this.exits.push(ex);
        }
        this.cells[i] = c; this.type[i] = type; this.walk[i] = walk;
      }
    }
    this.nodeById = nodeById;
    this.entries.sort(function (a, b) { return a.id < b.id ? -1 : 1; });
    this.entries.forEach(function (e, k) { e.index = k; });
    this.exits.forEach(function (e, k) { e.index = k; });
    for (var j = 0; j < N; j++) {
      var list = [], cx = j % W, cz = (j / W) | 0;
      for (var d = 0; d < 4; d++) {
        var nx = cx + DIRS[d][0], nz = cz + DIRS[d][1];
        if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
        var ni = nz * W + nx;
        if (this.walk[ni]) list.push(ni);
      }
      this.nb[j] = list;
    }
  }
  Grid.prototype.idx = function (x, z) { return z * this.W + x; };
  Grid.prototype.inb = function (x, z) { return x >= 0 && z >= 0 && x < this.W && z < this.H; };
  Grid.prototype.cellAt = function (x, z) { return this.inb(x, z) ? this.cells[z * this.W + x] : null; };

  /* 距离场：从所有出口出发的多源 Dijkstra。cost 以“半格”为单位（普通格 2，旧链路 4），整数运算保证并列稳定。 */
  Grid.prototype.field = function (blocked, cost) {
    var N = this.N, dist = new Int32Array(N), next = new Int16Array(N), exitOf = new Int8Array(N), i;
    for (i = 0; i < N; i++) { dist[i] = 0x3fffffff; next[i] = -1; exitOf[i] = -1; }
    var heapD = [], heapI = [];
    function push(d, v) {
      var k = heapD.length; heapD.push(d); heapI.push(v);
      while (k > 0) {
        var p = (k - 1) >> 1;
        if (heapD[p] <= d) break;
        heapD[k] = heapD[p]; heapI[k] = heapI[p]; k = p;
      }
      heapD[k] = d; heapI[k] = v;
    }
    function pop() {
      var topD = heapD[0], topI = heapI[0], lastD = heapD.pop(), lastI = heapI.pop(), n = heapD.length;
      if (n > 0) {
        var k = 0;
        for (;;) {
          var c = k * 2 + 1;
          if (c >= n) break;
          if (c + 1 < n && heapD[c + 1] < heapD[c]) c++;
          if (heapD[c] >= lastD) break;
          heapD[k] = heapD[c]; heapI[k] = heapI[c]; k = c;
        }
        heapD[k] = lastD; heapI[k] = lastI;
      }
      return [topD, topI];
    }
    for (i = 0; i < this.exits.length; i++) {
      var e = this.exits[i].idx;
      if (blocked[e]) continue;
      dist[e] = 0; exitOf[e] = this.exits[i].index; push(0, e);
    }
    var nb = this.nb;
    while (heapD.length) {
      var r = pop(), d = r[0], v = r[1];
      if (d > dist[v]) continue;
      var list = nb[v];
      for (var k = 0; k < list.length; k++) {
        var n = list[k];
        if (blocked[n]) continue;
        var nd = d + ((cost[n] + cost[v]) >> 1);
        if (nd < dist[n]) { dist[n] = nd; next[n] = v; exitOf[n] = exitOf[v]; push(nd, n); }
      }
    }
    return { dist: dist, next: next, exitOf: exitOf };
  };

  /* 沿距离场提取路线（格索引数组，含起点与出口） */
  Grid.prototype.route = function (f, start) {
    var out = [start], c = start, guard = 0;
    while (f.next[c] >= 0 && guard++ < 400) { c = f.next[c]; out.push(c); }
    return out;
  };

  /* BFS：从 from 出发到 goals 中任一格的最短步数路径（返回格数组，不含起点；不可达返回 null） */
  Grid.prototype.bfs = function (from, isGoal, blocked, maxSteps) {
    var N = this.N, prev = new Int16Array(N), seen = new Uint8Array(N), q = [from], head = 0;
    seen[from] = 1; prev[from] = -1;
    var limit = maxSteps || 60;
    if (isGoal(from)) return [];
    while (head < q.length) {
      var v = q[head++], list = this.nb[v];
      if (head > limit * 6) break;
      for (var k = 0; k < list.length; k++) {
        var n = list[k];
        if (seen[n] || blocked[n]) continue;
        seen[n] = 1; prev[n] = v;
        if (isGoal(n)) {
          var path = [], c = n;
          while (c !== from) { path.push(c); c = prev[c]; }
          path.reverse();
          return path;
        }
        q.push(n);
      }
    }
    return null;
  };

  TD.Grid = Grid;
  TD.DIRS = DIRS;
})(typeof window !== 'undefined' ? window : globalThis);
