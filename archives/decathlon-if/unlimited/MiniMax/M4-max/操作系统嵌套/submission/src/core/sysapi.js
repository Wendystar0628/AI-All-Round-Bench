/* 系统调用名字表（sys.*，陷入内核）与内核专用原语（exec.*，由宿主执行环境提供） */
(function (root) {
  'use strict';
  var NOS = root.NOS = root.NOS || {};
  var VBi = NOS.VBi, VNs = NOS.VNs;

  // 程序可以调用的系统服务；具体分发由所属系统的内核程序实现
  var SYS_NAMES = [
    'time', 'sleep', 'waitStep', 'self', 'info', 'args', 'spawn', 'kill', 'send', 'recv', 'recvTimeout',
    'pending', 'read', 'write', 'list', 'mkdir', 'del', 'rename', 'copy', 'stat',
    'draw2d', 'draw3d', 'loadScene', 'viewId', 'window', 'log', 'exit', 'yield',
    'setBudget', 'setMemLimit', 'setStorageLimit', 'setGrant', 'setQuota', 'suspend', 'resume',
    'procInfo', 'procs', 'sysStat', 'rand', 'service','serviceOf','inputTo','dragOut','device','logs', 'ancestors', 'systems', 'systemCreate',
    'systemCtl','inputTo','hostDrag', 'xsend', 'proj', 'projClose', 'projInfo', 'sensor', 'actuate', 'flightSensor',
    'control', 'sysInfo', 'exportFile', 'importFile', 'children', 'input', 'pick', 'publish', 'subs',
    'restore', 'purge', 'projInput', 'conn', 'report', 'setName', 'fetchFile', 'controlsOf'
  ];
  var sysProps = {};
  for (var i = 0; i < SYS_NAMES.length; i++) {
    (function (nm) {
      var b = new VBi(nm, null, false);
      b.trap = true;
      sysProps[nm] = b;
    })(SYS_NAMES[i]);
  }
  NOS.SYS_NS = new VNs('sys', sysProps);
  NOS.SYS_NAMES = SYS_NAMES;

  // 内核原语：由宿主的系统宿主模块填充实现
  var EXEC_NAMES = [
    'taskCreate', 'taskRun', 'taskReturn', 'taskFail', 'taskKill', 'taskInfo', 'fuel',
    'parentTime', 'stepWait', 'isRoot', 'systemCreate', 'systemInfo', 'systemOf', 'setName',
    'stat', 'input', 'xrecv', 'xsend', 'sendInput', 'compile', 'log', 'hostSave', 'hostLoad',
    'hostWindow', 'device', 'submit2d', 'submit3d', 'loadScene', 'pick',
    'proj', 'projInfo', 'projClose', 'projSetSize', 'storageAlloc', 'storageFree',
    'snapshot', 'restore', 'fork', 'systemCtl', 'inputTo', 'hostDrag', 'nextSystemId'
  ];
  NOS.EXEC_IMPL = {};
  var execProps = {};
  for (var j = 0; j < EXEC_NAMES.length; j++) {
    (function (nm) {
      var b = new VBi(nm, function (task, args) {
        var impl = NOS.EXEC_IMPL[nm];
        if (!impl) throw new Error('exec.' + nm + ' 未实现');
        return impl(task, args);
      }, false);
      b.exec = true;
      execProps[nm] = b;
    })(EXEC_NAMES[j]);
  }
  NOS.EXEC_NS = new VNs('exec', execProps);
  NOS.EXEC_NAMES = EXEC_NAMES;

  NOS.CONSOLE_NS = new VNs('console', {
    log: new VBi('log', function (task, args) {
      var s = '';
      for (var i = 0; i < args.length; i++) s += NOS.toStr(args[i]) + ' ';
      if (NOS.HOST_LOG) NOS.HOST_LOG(task, s);
      return undefined;
    }, true)
  });
  // 系统接口名字空间登记到 NOS.NS：快照还原时按名字找回同一个对象
  NOS.NS.sys = NOS.SYS_NS;
  NOS.NS.exec = NOS.EXEC_NS;
  NOS.NS.console = NOS.CONSOLE_NS;
})(typeof window !== 'undefined' ? window : globalThis);

