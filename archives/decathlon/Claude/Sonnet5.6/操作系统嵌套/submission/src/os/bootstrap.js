// 出厂安装：第一版编译器二进制由宿主把 compiler.ns 当作 JavaScript 直接执行得到，
// 之后所有编译（包括编译器编译自身）都在虚拟机里由编译器程序完成。
export function bootstrapCompiler(compilerSource) {
  const shim = 'const has=(m,k)=>Object.prototype.hasOwnProperty.call(m,k);'
    + 'const fail=(msg)=>{throw new Error(msg)};'
    + 'const sys=()=>{throw new Error("sys 在自举时不可用")};';
  const factory = new Function(shim + compilerSource + '\nreturn compileProgram;');
  return factory();
}
