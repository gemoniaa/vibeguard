// Runs the website on this computer the way Vercel does: same files, same headers, same usage address.
import http from "node:http";
import fs from "node:fs";
import { SCREENS } from "./sync.mjs";
import check from "./api/check.js";
import github from "./api/github.js";
import fix from "./api/fix.js";
import protect from "./api/protect.js";

const API = { "/api/check": check, "/api/github": github, "/api/fix": fix, "/api/protect": protect };

const config = JSON.parse(fs.readFileSync(new URL("vercel.json", import.meta.url)));
const headers = Object.fromEntries(config.headers[0].headers.map((h) => [h.key, h.value]));
delete headers["Strict-Transport-Security"];
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff": "font/woff", ".woff2": "font/woff2" };
const here = (name) => new URL(name, import.meta.url);
const built = fs.existsSync(here("app")) ? fs.readdirSync(here("app")).map((n) => `app/${n}`) : [];
const FILES = Object.fromEntries([...new Set([...SCREENS, "web.js", "account.js", ...built])].filter((n) => fs.existsSync(here(n))).map((n) => [`/${n}`, [n, TYPES[n.slice(n.lastIndexOf("."))]]]));
FILES["/"] = FILES["/index.html"];
const port = Number(process.env.PORT || 5173);

http.createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  if (Object.hasOwn(API, path)) {
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    return API[path](req, res);
  }
  if (path === "/api/usage" && req.method === "GET") {
    const pass = Object.fromEntries(["apikey", "authorization", "x-vibeguard-token"].filter((k) => req.headers[k]).map((k) => [k, req.headers[k]]));
    try {
      const upstream = await fetch(config.rewrites[0].destination, { headers: pass });
      res.writeHead(upstream.status, { ...headers, "content-type": "application/json" });
      return res.end(await upstream.text());
    } catch {
      res.writeHead(502, headers);
      return res.end();
    }
  }
  const file = Object.hasOwn(FILES, path) && FILES[path];
  if (!file) { res.writeHead(404, headers); return res.end("Not found"); }
  res.writeHead(200, { ...headers, "content-type": file[1].startsWith("text/") ? `${file[1]}; charset=utf-8` : file[1] });
  res.end(fs.readFileSync(new URL(file[0], import.meta.url)));
}).listen(port, "127.0.0.1", () => console.log(`VibeGuard website: http://localhost:${port}`));
