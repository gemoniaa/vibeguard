import { friendly } from '../../dashboard/public/friendly.js';

const RULES: [RegExp, string][] = [
  [/AI fix rejected/i, "The AI's change did not pass the safety check, so the file was left as it was."],
  [/contains a secret/i, 'It has a secret key in it, so it was not sent to the AI. Remove the key first.'],
  [/too large for AI/i, 'This file is too big to fix automatically.'],
  [/not reached in time/i, 'Time ran out before every file was done. Press Fix again for the rest.'],
  [/you changed it during the fix/i, 'You edited this file while the fix was running, so it was left alone.'],
  [/free online AIs|no online AI|limit/i, 'The free AI could not answer right now. Try again later.'],
  [/Ollama/i, 'The AI on your computer did not answer. Open Ollama and try again.'],
];
// these lines are extra information, not a reason something stayed unfixed
const INFO = /vercel\.json|rate limit added|did not see|commit/i;

/** The fixer's notes, in plain words: which file was not fixed, and why. */
export function reasons(notes: string[] = []): string[] {
  const out = new Set<string>();
  for (const note of notes) {
    if (INFO.test(note)) continue;
    const file = note.match(/^([^\s:]+\.\w+):\s*/)?.[1];
    const rest = file ? note.slice(file.length + 1).trim() : note;
    const why = RULES.find(([pattern]) => pattern.test(note))?.[1] ?? friendly(rest);
    out.add(file ? `${file}: ${why}` : why);
  }
  return [...out];
}
