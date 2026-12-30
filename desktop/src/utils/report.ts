import type { Project, Scan } from '../types';
import { AREAS } from '../mock/data';
import { findingService } from '../services';

export function reportMarkdown(project: Project, scan: Scan): string {
  const findings = scan.findingIds.map((id) => findingService.get(id)!);
  return [
    `# VibeGuard report: ${project.name}`, '', '**DEMO REPORT. Sample data, not a real assessment.**', '',
    `Repository: ${project.repo}`, `Date: ${scan.date}`, `Findings: ${findings.length}`, '',
    '## Areas', ...AREAS.map((a) => `- ${a.name}: ${scan.areas[a.id]}`), '',
    '## Findings', ...findings.flatMap((f) => [`### [${f.severity.toUpperCase()}] ${f.title}`, `Location: ${f.location}`, f.explanation, `Why it matters: ${f.why}`, `Suggested fix: ${f.fix}`, `Auto-fix: ${f.autoFix ? 'available' : 'manual'}`, '']),
  ].join('\n');
}
