import type { SettingsService } from '../contracts';
const key = () => typeof window !== 'undefined' && window.vibeguard ? 'vibeguard-desktop-state-v1' : 'vibeguard-demo-state-v1';
export const mockSettings: SettingsService = {
  load(fallback) {
    try { const raw = localStorage.getItem(key()); return raw ? { ...fallback, ...JSON.parse(raw) } : fallback; } catch { return fallback; }
  },
  save(value) { try { localStorage.setItem(key(), JSON.stringify(value)); } catch { /* storage unavailable: keep in memory */ } },
  clear() { try { localStorage.removeItem(key()); } catch { /* ignore */ } },
};
