// 通用工具
let uidCounter = 0;
export function uid(prefix = 'id') {
  uidCounter++;
  return `${prefix}_${Date.now().toString(36).slice(-4)}${uidCounter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}
export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}
export function downloadText(filename, text, mime = 'application/json') {
  const blob = new Blob([text], { type: mime + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 500);
}
export function pickFile(accept = '.json,application/json') {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = accept;
    input.style.display = 'none';
    document.body.appendChild(input);
    input.onchange = () => {
      const f = input.files && input.files[0];
      if (!f) { input.remove(); resolve(null); return; }
      const reader = new FileReader();
      reader.onload = () => { input.remove(); resolve({ name: f.name, text: String(reader.result || '') }); };
      reader.onerror = () => { input.remove(); resolve(null); };
      reader.readAsText(f, 'utf-8');
    };
    input.click();
  });
}
export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function fmtNum(v, digits = 2) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return String(v ?? 0);
  const r = Math.round(v * 10 ** digits) / 10 ** digits;
  return Object.is(r, -0) ? '0' : String(r);
}
export function clampNum(v, a, b) { return Math.min(b, Math.max(a, v)); }
export function debounce(fn, ms = 100) {
  let t = null;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}
