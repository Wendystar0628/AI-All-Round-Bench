// Core WebGPU initialization and resource helpers (core spec only — portable everywhere)

export async function initWebGPU(canvas) {
  if (!navigator.gpu) {
    throw new Error('当前浏览器不支持 WebGPU，请使用支持 WebGPU 的最新版 Chrome 或 Edge。');
  }
  const adapter = await navigator.gpu.requestAdapter({
    powerPreference: 'high-performance',
  });
  if (!adapter) {
    throw new Error('未能获取到可用的 WebGPU 图形适配器。');
  }

  // Request generous limits within adapter capabilities
  const limits = {};
  const wantLimits = [
    'maxStorageBufferBindingSize',
    'maxBufferSize',
    'maxComputeWorkgroupStorageSize',
    'maxComputeInvocationsPerWorkgroup',
    'maxStorageBuffersPerShaderStage',
    'maxStorageTexturesPerShaderStage',
    'maxTextureDimension2D',
  ];
  for (const k of wantLimits) {
    if (adapter.limits[k] !== undefined) {
      limits[k] = adapter.limits[k];
    }
  }
  // Cap buffer size safely to avoid excessive requests on unusual drivers
  limits.maxStorageBufferBindingSize = Math.min(limits.maxStorageBufferBindingSize || 134217728, 536870912);
  limits.maxBufferSize = Math.min(limits.maxBufferSize || 268435456, 536870912);

  const device = await adapter.requestDevice({
    requiredLimits: limits,
  });

  device.lost.then((info) => {
    console.error('[WebGPU] Device lost:', info.reason, info.message);
  });

  const context = canvas.getContext('webgpu');
  if (!context) {
    throw new Error('无法创建 WebGPU Canvas 上下文。');
  }
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({
    device,
    format,
    alphaMode: 'opaque',
  });

  return { adapter, device, context, format };
}

export function createBuffer(device, size, usage, data = null, label = '') {
  const alignedSize = Math.max(4, Math.ceil(size / 4) * 4);
  const buffer = device.createBuffer({
    label,
    size: alignedSize,
    usage,
    mappedAtCreation: !!data,
  });
  if (data) {
    const dst = new Uint8Array(buffer.getMappedRange());
    const src = new Uint8Array(data.buffer, data.byteOffset, Math.min(data.byteLength, alignedSize));
    dst.set(src);
    buffer.unmap();
  }
  return buffer;
}

export async function createShaderModuleChecked(device, code, label = 'shader') {
  const module = device.createShaderModule({ label, code });
  if (typeof module.getCompilationInfo === 'function') {
    const info = await module.getCompilationInfo();
    const errs = info.messages.filter((m) => m.type === 'error');
    if (errs.length > 0) {
      const msg = errs.map((e) => `[${label}:${e.lineNum}:${e.linePos}] ${e.message}`).join('\n');
      console.error(msg);
      throw new Error(msg);
    }
    const warns = info.messages.filter((m) => m.type === 'warning');
    if (warns.length > 0) {
      console.warn(`[${label}] WGSL warnings:`, warns.map((w) => `${w.lineNum}:${w.message}`).join(' | '));
    }
  }
  return module;
}

export function createTexture2D(device, width, height, format, usage, sampleCount = 1, label = '') {
  return device.createTexture({
    label,
    size: [Math.max(1, width), Math.max(1, height), 1],
    format,
    usage,
    sampleCount,
  });
}

export function resizeCanvasToDisplay(canvas, device, context, format, explicitSize = null) {
  let w, h;
  if (explicitSize) {
    w = Math.max(1, Math.floor(explicitSize.width));
    h = Math.max(1, Math.floor(explicitSize.height));
  } else {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = Math.max(1, Math.floor((canvas.clientWidth || window.innerWidth) * dpr));
    h = Math.max(1, Math.floor((canvas.clientHeight || window.innerHeight) * dpr));
  }
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    context.configure({
      device,
      format,
      alphaMode: 'opaque',
    });
    return { width: w, height: h, resized: true };
  }
  return { width: w, height: h, resized: false };
}
