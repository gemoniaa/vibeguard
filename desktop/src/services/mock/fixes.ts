import type { FixService } from '../contracts';
import { wait } from './util';
export const mockFixes: FixService = {
  async apply(_project, ids, { signal } = {}) { await wait(600 + ids.length * 250, signal); return { build: 'passed (simulated)', fixedIds: ids }; },
  async undo() { return []; },
};
