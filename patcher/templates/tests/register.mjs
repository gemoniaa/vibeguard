import { register } from "node:module";

if (typeof register !== "function") {
  console.error("VibeGuard tests need Node 20 or newer.");
  process.exit(2);
}

register("./hooks.mjs", {
  parentURL: import.meta.url,
  data: {
    appRoot: process.env.VG_APP_ROOT,
    fallbackDir: process.env.VG_FALLBACK_DIR || "",
  },
});
