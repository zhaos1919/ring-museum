import { JUE_HOTSPOTS } from './jueHotspots.js';
import { loadHoumuwuHotspots } from './houmuwuHotspots.js';

export async function loadArtifactExploration(artifact) {
  if (!artifact) return null;
  if (artifact.id === 'bronze-wine-cup') return JUE_HOTSPOTS;
  if (artifact.id === 'houmuwu-ding') return loadHoumuwuHotspots();
  return null;
}
