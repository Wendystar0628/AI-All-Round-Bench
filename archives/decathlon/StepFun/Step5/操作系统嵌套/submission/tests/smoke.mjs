import assert from 'node:assert/strict';
import { compile, VM, installBuiltins } from '../src/compiler.js';
import { SystemRuntime } from '../src/runtime.js';
import { SheetModel } from '../src/sheet.js';
import { DEFAULT_SCENE, KERNEL_SOURCE, PROGRAMS, SAMPLE_WORKBOOK } from '../src/fixtures.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('编译器支持函数、循环、消息与自定义系统调用', () => {
  const host = { toast() {}, onProcessChange() {} };
  const system = new SystemRuntime(host, { id: 'inner-1', parent: { id: 'outer', depth: 0, budget: 3000, memoryLimit: 256 * 1024 * 1024, storageLimit: 12 * 1024 * 1024 } });
  const pid = system.startProgram('/Programs/accumulate.os');
  assert.ok(pid);
  for (let i = 0; i < 30; i++) system.tick(.1, 1000);
  const process = system.processes.get(pid);
  assert.equal(process.state, 'ended');
  assert.match(process.output, /完成，total=190/);
  assert.equal(typeof system.customSyscalls.get('custom.double'), 'function');
  assert.equal(system.customSyscalls.get('custom.double')(21), 42);
});

test('消息按发送顺序投递且接收方取得发送时副本', () => {
  const system = new SystemRuntime({ toast() {} }, { id: 'inner-1', parent: { id: 'outer', depth: 0, budget: 3000, memoryLimit: 256 * 1024 * 1024, storageLimit: 12 * 1024 * 1024 } });
  const receiver = system.startProgram('/Programs/receiver.os');
  const sender = system.startProgram('/Programs/sender.os');
  assert.ok(receiver && sender);
  for (let i = 0; i < 40; i++) system.tick(.1, 1200);
  const output = system.processes.get(receiver).output || '';
  assert.match(output, /你好 \/ 24/);
  assert.match(output, /第二条 \/ 48/);
  assert.match(output, /完成 \/ 72/);
  assert.ok(output.indexOf('你好') < output.indexOf('第二条'));
  assert.ok(output.indexOf('第二条') < output.indexOf('完成'));
});

test('四层虚拟时间与逐级预算真实推进', () => {
  let parent = new SystemRuntime({ toast() {} }, { id: 'outer' });
  const systems = [parent];
  for (let i = 1; i <= 4; i++) {
    const child = new SystemRuntime({ toast() {} }, { id: `inner-${i}`, parent, kernelSource: KERNEL_SOURCE, kernelPath: `/System/kernels/inner-${i}.kernel` });
    parent.children.push(child);
    parent.addProcess({ id: `${parent.id}:carrier-${child.id}`, kind: 'carrier', childId: child.id, quota: child.budget, native: true });
    systems.push(child); parent = child;
  }
  for (let i = 0; i < 20; i++) systems[0].tick(.1, 3000);
  for (const system of systems) assert.ok(system.time > 1.5, `${system.id} time=${system.time}`);
  assert.ok(systems[4].granted > 0);
});

test('工作簿公式、区域值与循环依赖反馈', () => {
  const model = new SheetModel(SAMPLE_WORKBOOK);
  assert.equal(model.cell('D2'), 144);
  assert.equal(model.cell('D3'), 96);
  assert.equal(model.cell('D4'), 72);
  assert.equal(model.rangeValues('A1:D4').length, 16);
  model.set('E1', '=1/0');
  assert.match(model.errors.get('E1'), /除零/);
  model.set('F1', '=G1'); model.set('G1', '=F1');
  assert.match(model.errors.get('F1'), /循环依赖/);
});

test('快照保留文件、窗口、消息与虚拟时间', () => {
  const system = new SystemRuntime({ toast() {} }, { id: 'inner-1', parent: { id: 'outer', depth: 0, budget: 3000, memoryLimit: 256 * 1024 * 1024, storageLimit: 12 * 1024 * 1024 } });
  system.time = 3.25; system.vfs.write('/Documents/state.txt', 'saved');
  system.createWindow('editor', '编辑器', { data: { path: '/Documents/state.txt', text: 'saved' } });
  const snap = system.serialize();
  system.time = 9; system.vfs.write('/Documents/state.txt', 'changed');
  system.applySnapshot(snap);
  assert.equal(system.time, 3.25);
  assert.equal(system.vfs.read('/Documents/state.txt'), 'saved');
  assert.equal(system.windows.size, 1);
});

test('飞行排演对层级预算与时间速率敏感', () => {
  const run = (rate) => {
    const system = new SystemRuntime({ toast() {} }, { id: 'inner-1', parent: { id: 'outer', depth: 0, budget: 3000, memoryLimit: 256 * 1024 * 1024, storageLimit: 12 * 1024 * 1024 }, rate });
    const win = system.createWindow('player', '播放器', { data: { mode: 'rehearsal', playing: true, position: 0, duration: 60, rehearsalElapsed: 0, lastPhysicsTime: 0, lastTickTime: 0, scene: DEFAULT_SCENE, rehearsalInputs: { wind: 0, heading: 0, faultTime: 999 }, flight: { t: 0, pos: { x: -18, y: 2.2, z: 8 }, vel: { x: 0, y: 0, z: 0 }, rot: { pitch: 0, roll: 0, yaw: .4 }, angVel: { pitch: 0, roll: 0, yaw: 0 }, rotor: 0, controls: { collective: .52, pitch: 0, roll: 0, yaw: 0 }, controlsTimestamp: 0, crashed: false, faulted: false, damage: 0 }, record: { samples: [] } } });
    win.data.flightControllerPid = system.startProgram('/System/flight-control.os', { kind: 'flight' });
    for (let i = 0; i < 80; i++) system.tick(.1, 1000);
    return win.data.flight;
  };
  assert.equal(run(1).crashed, false);
  assert.equal(run(2).crashed, true);
});

let failed = 0;
for (const [name, fn] of tests) {
  try { await fn(); console.log(`PASS ${name}`); }
  catch (error) { failed++; console.error(`FAIL ${name}\n${error.stack}`); }
}
if (failed) process.exitCode = 1;
else console.log(`\n${tests.length} core tests passed.`);
