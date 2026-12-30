import type { FindingService } from '../contracts';
import { AREAS, FINDINGS } from '../../mock/data';
export const mockFindings: FindingService = {
  get: (id) => FINDINGS.find((f) => f.id === id),
  areaStatuses(ids) {
    const failing = new Set(ids.map((id) => FINDINGS.find((f) => f.id === id)?.areaId));
    return Object.fromEntries(AREAS.map((a) => [a.id, failing.has(a.id) ? 'FAIL' : a.checkable ? 'PASS' : 'NOT VERIFIED']));
  },
};
