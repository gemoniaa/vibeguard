import type { OllamaService } from '../contracts';
import { HARDWARE, MODELS } from '../../mock/data';
import { wait } from './util';
export const mockOllama: OllamaService = {
  async detect() { await wait(700); return { installed: true, hardware: HARDWARE }; },
  models: () => MODELS,
  async download(_id, onProgress, signal) { for (let p = 0; p <= 100; p += 4) { onProgress(p); await wait(120, signal); } },
  async test(id) { await wait(900); return `${id} answered the test prompt (simulated).`; },
};
