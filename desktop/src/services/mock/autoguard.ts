import type { AutoGuardService } from '../contracts';
export const mockAutoGuard: AutoGuardService = { checksOnPush: ['Secrets', 'Dependencies', 'Configuration', 'Changed API routes'] };
