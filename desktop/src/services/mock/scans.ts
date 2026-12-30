import type { ScanService } from '../contracts';
import { SCAN_STEPS, repoFindingIds } from '../../mock/data';
import { mockFindings } from './findings';
import { wait } from './util';
export const mockScans: ScanService = {
  steps: SCAN_STEPS,
  async run(project, { onStep, signal, failAt, stepMs = 700 }) {
    for (let i = 0; i < SCAN_STEPS.length; i++) {
      onStep(i);
      await wait(stepMs, signal);
      if (i === failAt) throw new Error(`${SCAN_STEPS[i].label} failed (simulated). Nothing was changed.`);
    }
    const findingIds = repoFindingIds(project.repo).filter((id) => project.findingStates[id] !== 'fix-applied' && project.findingStates[id] !== 'addressed' && project.findingStates[id] !== 'resolved');
    return { findingIds, areas: mockFindings.areaStatuses(findingIds) };
  },
};
