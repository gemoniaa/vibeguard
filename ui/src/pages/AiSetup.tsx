import { useState } from 'react';
import { aiChoice, isDesktop, saveAiChoice, type AiChoice } from '../ai';
import KeysPanel from '../components/KeysPanel';
import LocalAiPanel from '../components/LocalAiPanel';

export default function AiSetup() {
  const [agent, setAgent] = useState<AiChoice['agent']>(aiChoice().agent);
  return (
    <>
      <header className="page-head"><div><p className="kicker">Who writes the fixes</p><h1>AI setup</h1></div></header>
      <section className="panel">
        <h2>AI that fixes your code</h2>
        {isDesktop() ? (
          <>
            <div className="row">
              <select aria-label="AI" value={agent} onChange={(e) => { const next = e.target.value as AiChoice['agent']; setAgent(next); saveAiChoice({ ...aiChoice(), agent: next }); }}>
                <option value="gemini">Online AI (best first, switches by itself)</option>
                <option value="ollama">On my computer (Ollama, no usage limit)</option>
              </select>
            </div>
            {agent === 'ollama' && <LocalAiPanel />}
          </>
        ) : <p>Online AI. It tries the best one first and switches by itself. The AI on your own computer is in the desktop app.</p>}
      </section>
      <KeysPanel />
    </>
  );
}
