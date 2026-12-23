// WebGPU device setup and small resource helpers.

export async function initGPU() {
  if (!navigator.gpu) throw new Error('当前浏览器不支持 WebGPU，请使用新版 Chrome / Edge。');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('未找到可用的 WebGPU 图形适配器。');
  const limits = {};
  for (const key of ['maxStorageBufferBindingSize', 'maxBufferSize', 'maxStorageBuffersPerShaderStage', 'maxComputeInvocationsPerWorkgroup', 'maxStorageTexturesPerShaderStage']) {
    limits[key] = adapter.limits[key];
  }
  const device = await adapter.requestDevice({ requiredLimits: limits });
  const format = navigator.gpu.getPreferredCanvasFormat();
  return { adapter, device, format };
}

export function buffer(device, size, usage, label) {
  return device.createBuffer({ size: Math.ceil(size / 16) * 16, usage, label });
}

export function bufferFrom(device, data, usage, label) {
  const b = device.createBuffer({ size: Math.ceil(data.byteLength / 16) * 16, usage: usage | GPUBufferUsage.COPY_DST, label });
  device.queue.writeBuffer(b, 0, data);
  return b;
}

export function shader(device, code, label) {
  const module = device.createShaderModule({ code, label });
  module.getCompilationInfo().then((info) => {
    for (const m of info.messages) {
      if (m.type === 'error') console.error(`[${label}] ${m.lineNum}:${m.linePos} ${m.message}`);
    }
  });
  return module;
}
