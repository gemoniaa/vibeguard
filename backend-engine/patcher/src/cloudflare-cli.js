import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "../../auditor/src/util.js";
import { previewCloudflare, applyPlan, removeVibeguard, describePlan } from "./cloudflare.js";

loadEnv(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env"));
const cfg = { token: process.env.CLOUDFLARE_API_TOKEN, zoneId: process.env.CLOUDFLARE_ZONE_ID };
const mode = process.argv[2] || "preview";
try {
  if (mode === "remove") (await removeVibeguard(cfg)).forEach((l) => console.log(l));
  else if (mode === "preview" || mode === "apply") {
    const plan = await previewCloudflare(cfg);
    describePlan(plan).forEach((l) => console.log(l));
    if (mode === "apply") { console.log("\nApplying..."); (await applyPlan({ ...cfg, plan })).forEach((l) => console.log(l)); console.log("DONE"); }
    else console.log("\nPREVIEW ONLY: nothing was changed. To apply:  npm run cloudflare:apply");
  } else throw new Error("Use: preview, apply or remove");
} catch (e) { console.error(`\nFAILED: ${e.message}`); process.exitCode = 1; }
