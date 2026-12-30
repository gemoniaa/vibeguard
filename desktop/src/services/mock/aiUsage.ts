import type { AiUsageService } from '../contracts';
import { GEMINI_USAGE } from '../../mock/data';
import { wait } from './util';
export const mockAiUsage: AiUsageService = {
  gemini: () => GEMINI_USAGE,
  async testKey(key) { await wait(800); return key.trim().length >= 12; },
};
