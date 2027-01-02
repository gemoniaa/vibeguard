// Which AI fixes the code. The AI on your own computer (Ollama) exists only in the desktop app.
export interface AiChoice { agent: 'gemini' | 'ollama'; model?: string }

export const isDesktop = () => !!window.vibeguard;

export function aiChoice(): AiChoice {
  try {
    const saved = JSON.parse(localStorage.getItem('vg-ai') || 'null') as AiChoice | null;
    if (isDesktop() && saved?.agent === 'ollama') return saved;
  } catch { /* the online AI is the default */ }
  return { agent: 'gemini' };
}

export function saveAiChoice(choice: AiChoice) {
  try { localStorage.setItem('vg-ai', JSON.stringify(choice)); } catch { /* chosen again next time */ }
}
