import { Link } from 'react-router-dom';
import { isDesktop } from '../ai';

const STEPS = [
  ['Check', 'Connect GitHub and choose your project, then press Check my app.'],
  ['Fix', 'VibeGuard prepares and tests the fix. When the button opens, press Fix my app to add it.'],
  ['The rest', 'Copy the one prompt, paste it into your AI tool, then check again.'],
];

export default function Help() {
  return (
    <>
      <header className="page-head"><div><p className="kicker">How it works</p><h1>Help</h1></div></header>
      <section className="panel">
        {STEPS.map(([title, text], i) => <p key={title}><strong>{i + 1}. {title}.</strong> {text}</p>)}
        {isDesktop() && <p><strong>A folder on this computer.</strong> Add a folder, press Fix my app, and use Undo if something looks wrong.</p>}
        <div className="row"><Link className="btn btn-primary" to="/">Check my app</Link></div>
      </section>
      <section className="panel">
        <h2>Your code and privacy</h2>
        <p>With online AI, your project code is sent to the AI service. Files containing secret keys are never given to the AI.</p>
        {isDesktop() && <p>With Ollama, the AI runs on your computer. A GitHub project is still downloaded from and sent back to GitHub.</p>}
        <p>Check only projects you own or are allowed to test. No tool can promise your app is 100% secure.</p>
      </section>
    </>
  );
}
