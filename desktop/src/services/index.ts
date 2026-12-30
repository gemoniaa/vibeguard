import {
  backendAutoGuard, backendAiUsage, backendFindings, backendFixes, backendOllama, backendProjects, backendScans, hasDesktopBackend,
} from './backend';
import { mockAutoGuard } from './mock/autoguard';
import { mockAiUsage } from './mock/aiUsage';
import { mockFindings } from './mock/findings';
import { mockFixes } from './mock/fixes';
import { mockHistory } from './mock/history';
import { mockNotifications } from './mock/notifications';
import { mockOllama } from './mock/ollama';
import { mockProjects } from './mock/projects';
import { mockScans } from './mock/scans';
import { mockSettings } from './mock/settings';

export const projectService = hasDesktopBackend ? backendProjects : mockProjects;
export const scanService = hasDesktopBackend ? backendScans : mockScans;
export const findingService = hasDesktopBackend ? backendFindings : mockFindings;
export const fixService = hasDesktopBackend ? backendFixes : mockFixes;
export const autoGuardService = hasDesktopBackend ? backendAutoGuard : mockAutoGuard;
export const notificationService = mockNotifications;
export const aiUsageService = hasDesktopBackend ? backendAiUsage : mockAiUsage;
export const ollamaService = hasDesktopBackend ? backendOllama : mockOllama;
export const settingsService = mockSettings;
export const historyService = mockHistory;
