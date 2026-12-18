import { syncIdCounterFromProject } from './id.js';

export const PROJECT_SCHEMA_VERSION = 1;

export function serializeProject(project) {
  return JSON.stringify(project, null, 2);
}

export function deserializeProject(jsonText) {
  const data = typeof jsonText === 'string' ? JSON.parse(jsonText) : structuredClone(jsonText);
  if (!data || typeof data !== 'object' || !Array.isArray(data.comps)) {
    throw new Error('无效的工程文件：缺少合成列表 (comps)');
  }
  if (!data.activeCompId && data.comps.length > 0) {
    data.activeCompId = data.comps[0].id;
  }
  if (!Array.isArray(data.nodeGroups)) data.nodeGroups = [];
  // Ensure every comp has layers and nodeGraph
  for (const comp of data.comps) {
    if (!Array.isArray(comp.layers)) comp.layers = [];
    if (!comp.nodeGraph) comp.nodeGraph = { nodes: [], edges: [] };
    if (!Array.isArray(comp.nodeGraph.nodes)) comp.nodeGraph.nodes = [];
    if (!Array.isArray(comp.nodeGraph.edges)) comp.nodeGraph.edges = [];
    if (!comp.motionBlur) {
      comp.motionBlur = { enabled: true, shutterAngle: 180, shutterPhase: -90, samples: 7 };
    }
    if (comp.bgAlpha === undefined) comp.bgAlpha = 1;
  }
  syncIdCounterFromProject(data);
  return data;
}

export function downloadProjectFile(project) {
  const text = serializeProject(project);
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (project.name || 'yaoframe-project').replace(/[^\w\u4e00-\u9fa5\-]+/g, '_');
  a.href = url;
  a.download = `${safeName}.yfproj.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
