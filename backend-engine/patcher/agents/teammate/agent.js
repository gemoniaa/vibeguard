// Placeholder for your teammate's agent. Replace this whole file with the real agent.js
// (keep `export default { name, status, generate }`, see ../README.md).
export default {
  name: "teammate",
  placeholder: true,
  async status() { return { ok: false, message: "not installed yet (agents/teammate/agent.js is the placeholder)" }; },
  async generate() { const e = new Error("teammate agent is not installed"); e.fatal = true; throw e; },
};
