let counter = 1;

export function createId(prefix = 'id') {
  const n = counter++;
  return `${prefix}_${n.toString(36)}_${Date.now().toString(36).slice(-4)}`;
}

export function resetIdCounter(seed = 1) {
  counter = Math.max(1, seed | 0);
}

export function syncIdCounterFromProject(project) {
  // Ensure newly generated IDs do not collide with loaded IDs
  let maxNum = 1;
  const walk = (v) => {
    if (!v || typeof v !== 'object') return;
    if (typeof v.id === 'string') {
      const m = v.id.match(/_([0-9a-z]+)_/);
      if (m) {
        const parsed = parseInt(m[1], 36);
        if (Number.isFinite(parsed) && parsed > maxNum) maxNum = parsed;
      }
    }
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) walk(v[i]);
    } else {
      for (const k in v) walk(v[k]);
    }
  };
  walk(project);
  counter = maxNum + 10;
}
