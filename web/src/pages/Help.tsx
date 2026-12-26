import { PageHeader, Panel } from '../components/ui';

export default function Help() {
  return (
    <>
      <PageHeader kicker="Help" title="Three steps." />
      <Panel>
        <p><strong>1. Check.</strong> Choose your GitHub project and press Check my app.</p>
        <p><strong>2. Fix.</strong> Press Fix my app, then accept the fix.</p>
        <p><strong>3. The rest.</strong> Copy the prompt, paste it into your AI tool, then check again.</p>
      </Panel>
      <Panel title="Good to know">
        <p>For your own project, sign in with GitHub. Online fixes also need at least one key on the AI Settings screen. The sample app needs nothing.</p>
        <p>With online AI, your project code (not files with secrets) is sent to the AI service. With Ollama, the AI runs on your computer. In both cases, a GitHub project is still downloaded from and sent back to GitHub. Files containing secrets are never given to the AI.</p>
        <p>No tool can promise your app is 100% secure.</p>
      </Panel>
      <p className="muted">Made by Piyush Nandi</p>
    </>
  );
}
