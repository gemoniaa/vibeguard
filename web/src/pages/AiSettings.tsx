import { Tip } from '../components/security/Extras';
import { PageHeader, Panel } from '../components/ui';
import { LocalAiPanel } from '../components/security/LocalAiPanel';
import { KeysPanel } from '../components/security/KeysPanel';
import { set, useStore } from '../lib/store';

export default function AiSettings() {
  const { agent } = useStore();
  return (
    <>
      <PageHeader kicker="AI Settings" title="Choose what fixes your code.">Online AI sends your project code (not files with secrets) to the AI service. Ollama runs the AI on your own computer.</PageHeader>
      <Panel title="AI that fixes your code">
        <div className="filters" role="group" aria-label="AI provider">
          <button type="button" aria-pressed={agent === 'gemini'} onClick={() => set({ agent: 'gemini' })}>Online AI (switches by itself)</button>
          <button type="button" aria-pressed={agent === 'ollama'} onClick={() => set({ agent: 'ollama' })}>On my computer (Ollama)</button><Tip>Online AI works on the internet. Ollama runs the AI on your own computer, so your code is not sent to an AI company.</Tip>
        </div>
      </Panel>
      {agent === 'ollama' && <LocalAiPanel />}
      <KeysPanel />
    </>
  );
}
