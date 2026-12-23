// 进度：队伍与每名角色当前的装配（可被编队界面改写）
import { CHARS, ROSTER, BAG, statsOf } from './data.js';
export function newSave() {
  const chars = {}; for (const id of ROSTER) chars[id] = { ...CHARS[id], sk: [...CHARS[id].sk], sg: CHARS[id].sg.map(s => ({ ...s })) };
  return { chars, party: ['ailin', 'luoke', 'xiya', 'baerduo'], bag: BAG.map(s => ({ ...s })), quest: [2, 2] };
}
export const partyPower = s => s.party.reduce((a, id) => a + statsOf(s.chars[id]).power, 0);
