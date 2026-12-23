// NovaScript 虚拟机指令集。system/compiler.ns 中有同样的编号表。
export const OP = {
  CONST: 1, NULL: 2, TRUE: 3, FALSE: 4,
  LOAD: 5, STORE: 6, GLOAD: 7, GSTORE: 8,
  ADD: 10, SUB: 11, MUL: 12, DIV: 13, MOD: 14, NEG: 15, NOT: 16,
  EQ: 17, NE: 18, LT: 19, GT: 20, LE: 21, GE: 22,
  BAND: 23, BOR: 24, BXOR: 25, SHL: 26, SHR: 27, USHR: 28, BNOT: 29, TYPEOF: 30,
  POP: 40, DUP: 41, DUP2: 42, SWAP: 43,
  JMP: 50, JF: 51, JFK: 52, JTK: 53,
  NEWARR: 60, NEWOBJ: 61, GETI: 62, SETI: 63, GETP: 64, SETP: 65,
  CALL: 70, CALLV: 71, METHOD: 72, BUILTIN: 73, RET: 74, FNREF: 75,
};

export const OP_NAME = Object.fromEntries(Object.entries(OP).map(([k, v]) => [v, k]));
