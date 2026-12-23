// 系统操作：在独立进程里执行耗时的子系统操作（新建、快照、恢复、分叉），工作量计入本进程。
import "std";
fn start() {
  let a = args();
  try {
    if (a.forknow != null) { let p = sys("child", a.forknow, "snapshot", "/System/tmp-" + a.forknow + ".snap"); sys("fork", p); sys("remove", p); return true; }
    let r = sysv(a.call); if (a.ok != null) { sys("note", "操作完成", a.ok); } return r;
  } catch (e) { sys("note", "操作失败", errtext(e)); return false; }
}
