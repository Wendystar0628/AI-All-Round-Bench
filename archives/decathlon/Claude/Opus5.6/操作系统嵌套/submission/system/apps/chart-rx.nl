// 数据接收进程：代表图表工作台向根系统的工作簿服务建立订阅，按版本接收完整选区，核对后转交图表进程。
import "std";
let sub = null; let last = 0; let chart = 0; let wid = 0;
// 取值规则：把一次收到的选区整理成 {rows: [[...]]}；改写这里可以改变图表看到的数据
fn accept(v) { let rows = []; for (let r of v) { let row = []; for (let c of r) { push(row, type(c) == "record" ? null : c); } push(rows, row); } return rows; }
fn connect(m) {
  drop(); try { let r = sys("ask", "sheet_sub", { doc: m.doc, range: m.range, wid: wid }); sub = r.sub; last = r.ver; send(chart, { t: "data", first: true, ver: r.ver, title: r.title, rows: accept(r.v), n: m.n }); }
  catch (e) { sub = null; send(chart, { t: "fail", msg: errtext(e), n: m.n }); }
}
fn drop() { if (sub != null) { let s = sub; sub = null; sys("tell", "sheet_unsub", { sub: s }); } }
fn start() {
  let a = args(); chart = a.chart; wid = a.wid;
  while (true) {
    let m = recv(); let d = m.data;
    if (m.from == chart) { if (d.t == "connect") { connect(d); } else if (d.t == "off") { drop(); } }
    else if (m.from == 0) {
      if (d.t == "sheet" && d.sub == sub && d.ver > last) { last = d.ver; send(chart, { t: "data", first: false, ver: d.ver, rows: accept(d.v) }); }
      else if (d.t == "sheet_closed" && d.sub == sub) { sub = null; send(chart, { t: "closed" }); }
      else if (d.t == "restored") { sub = null; send(chart, { t: "lost" }); }
    }
  }
}
