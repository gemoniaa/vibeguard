import type { ProjectService } from '../contracts';
import { DEMO_REPOS } from '../../mock/data';
import { wait } from './util';
export const mockProjects: ProjectService = {
  async availableRepos() { await wait(500); return ['demo-maker/corner-shop', ...DEMO_REPOS]; },
  async detectStack(repo) { await wait(900); return repo.endsWith('corner-shop') ? ['Next.js','TypeScript','Prisma','PostgreSQL'] : ['React','Node.js']; },
};
