# VibeGuard agent slot

An "agent" is anything that can rewrite ONE insecure route file. The patcher's
loop (build + security tests, exact errors fed back, max 3 turns, then verified
templates) stays the same for every agent.

## Built-in agents
| name     | what it is                          | needs                         |
|----------|-------------------------------------|-------------------------------|
| gemini   | Google Gemini (cloud)               | GEMINI_API_KEY in .env        |
| ollama   | local model through Ollama          | Ollama running + OLLAMA_MODEL |
| teammate | your teammate's agent.js (this slot)| drop file in agents/teammate/ |

Pick one:  `node src/index.js --target ../demo-app --agent ollama`
(`--ai` is the same as `--agent gemini`). Status of all agents: `npm run agent:status`.

## Drop-in contract for `agents/teammate/agent.js`
```js
export default {
  name: "teammate",
  // optional but recommended: tells the dashboard/CLI if the agent can run now
  async status() { return { ok: true, message: "Ollama up, model ready" }; },
  // required: return the COMPLETE new file text (a string)
  async generate({ file, source, findings, feedback, previous }) { ... },
};
```
- `file`: path inside the app, `source`: original code, `findings`: what to fix,
  `previous`: your last failed version, `feedback`: exact build/test errors.
- The 3-turn limit is enforced by the patcher, not by the agent.
- Throw an error with `err.fatal = true` to stop the loop (e.g. model missing).
  Any other error makes the patcher use the verified template for that file.
- Remove the line `placeholder: true` from the stub when you replace it.

## Safety (applies to every agent, enforced by the patcher)
- Output is checked before it touches disk: no child_process / eval / fs /
  process.exit / net; imports only next/server, zod, @/ and relative.
- Build and tests run with API keys and tokens removed from the environment.
- An agent never gets a pass because it says so: only the build and the
  regression tests decide, and templates are the fallback.
