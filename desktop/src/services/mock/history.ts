import type { HistoryService } from '../contracts';
export const mockHistory: HistoryService = {
  compare(older, newer) {
    const a = new Set(older?.findingIds ?? []);
    const b = new Set(newer.findingIds);
    return { added: [...b].filter((x) => !a.has(x)), resolved: [...a].filter((x) => !b.has(x)), unchanged: [...b].filter((x) => a.has(x)) };
  },
};
