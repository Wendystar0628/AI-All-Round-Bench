/* 根内核桥：宿主应用在根内核的进程表里登记，并通过内核程序的 syscall 分发取得系统服务 */
(function () {
  'use strict';
  var NOS = window.NOS;
  var vm = NOS.vm;

  var Root = NOS.Root = {
    sys: null, pids: {}, charges: {}, pendingNote: 0, rate: 1, paused: false
  };

  function invoke(fn, args, budget) {
    var r = vm.invoke(Root.sys.kernelTask, fn, args || [], budget || 3000000);
    Root.pendingNote += r.used;
    return r.result;
  }
  Root.invoke = invoke;

  Root.register = function (appId, title) {
    if (Root.pids[appId]) return Root.pids[appId];
    var pid = invoke('hostApp', [appId, title || appId]);
    Root.pids[appId] = pid;
    return pid;
  };
  Root.pid = function (appId) { return Root.register(appId, appId); };

  Root.call = function (pid, name, args) {
    var note = Root.pendingNote; Root.pendingNote = 0;
    return invoke('hostSyscall', [pid, name, args || [], note]);
  };
  Root.app = function (appId, name, args) { return Root.call(Root.pid(appId), name, args); };

  Root.charge = function (pid, units) {
    Root.charges[pid] = (Root.charges[pid] || 0) + units;
  };

  Root.flushCharges = function () {
    for (var pid in Root.charges) {
      var n = Root.charges[pid];
      if (n > 0) {
        try { invoke('hostCharge', [Number(pid), n]); } catch (e) { }
      }
    }
    Root.charges = {};
    if (Root.pendingNote > 0) {
      try { invoke('hostNote', [Root.pendingNote]); } catch (e) { }
      Root.pendingNote = 0;
    }
  };

  Root.setSystemName = function (name) {
    if (!Root.sys || !Root.sys.kernelTask) return;
    try { Root.sys.name = name; invoke('hostSetName', [name]); } catch (e) { }
  };
})();
