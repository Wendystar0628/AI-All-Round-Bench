// 任务表：每个任务返回一个或多个部件。frame: 'city' 表示主岛局部坐标，其余为世界坐标
import { rockMain, satRocks } from './parts/rocks.js';
import { buildProtos } from './protos.js';
import { statueProtos } from './parts/statues.js';
import { walls, mainGate } from './parts/walls.js';
import { ground, retaining, terrace, grandStair, plaza, cistern } from './parts/terrace.js';
import { town, market } from './parts/town.js';
import { academy, bellTower, gardens } from './parts/inner.js';
import { ring } from './parts/ring.js';
import { islets, farIslands } from './parts/islands.js';
import { harbor, airship, propeller, craneLoad } from './parts/sat_harbor.js';
import { clockIsle, bigBell, clapper, handM, handH, vane } from './parts/sat_clock.js';
import { monastery } from './parts/sat_monastery.js';
import { wheelIsle, waterWheel } from './parts/sat_wheel.js';
import { lightIsle } from './parts/sat_light.js';
import { ruins, hoistStone } from './parts/sat_ruins.js';
import { crystals, chains, guardian, oldGate, trail, rockGreen, rimFalls } from './parts/rockfx.js';
import { viaduct, stoneArch, suspension, ruinBridge, aqueduct } from './parts/bridges.js';
import { cathedralBody, cathedralArms, cathedralFront, cathedralDomes } from './parts/cathedral.js';
export const TASKS = {
  cathBody: cathedralBody, cathArms: cathedralArms, cathFront: cathedralFront, cathDomes: cathedralDomes,
  walls0: () => walls(0), walls1: () => walls(1), walls2: () => walls(2), walls3: () => walls(3), mainGate,
  ground, retaining, terrace, grandStair, plaza, cistern,
  town0: () => town(0, 6), town1: () => town(1, 6), town2: () => town(2, 6), town3: () => town(3, 6), town4: () => town(4, 6), town5: () => town(5, 6), market, academy, bellTower, gardens,
  crystals, chains, guardian, oldGate, trail, rockGreen, rimFalls,
  viaduct, stoneArch, suspension, ruinBridge, aqueduct,
  ring0: () => ring(0), ring1: () => ring(1), ring2: () => ring(2), ring3: () => ring(3), ring4: () => ring(4), ring5: () => ring(5), islets, farIslands,
  harbor, airship, clockIsle, monastery, wheelIsle, waterWheel, lightIsle, ruins, moving: () => [propeller(), craneLoad(), bigBell(), clapper(), handM(), handH(), vane(), hoistStone()],
  statuesA: () => statueProtos(0, 4), statuesB: () => statueProtos(4, 8), statuesC: () => statueProtos(8, 12),
  protos: buildProtos,
  rockMain0: () => rockMain(0), rockMain1: () => rockMain(1), rockMain2: () => rockMain(2), rockMain3: () => rockMain(3),
  satRocksA: () => satRocks(['harbor', 'monastery']), satRocksB: () => satRocks(['wheel', 'clock']), satRocksC: () => satRocks(['ruins', 'light'])
};
