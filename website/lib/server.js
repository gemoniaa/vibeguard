// Shared by the server functions. The GitHub token is read here and never sent to the page.
const SERVER = process.env.VIBEGUARD_AUTH_URL || "https://uxuexnydwrahorlwijja.supabase.co";
const PUBLIC_KEY = "sb_publishable_WFvmQAbE8f9ZTAnSiBSkkg__6KBvRmW"; // public, made to be shipped
const GITHUB = "https://api.github.com";

export class Problem extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export async function readBody(req) {
  if (req.body !== undefined) return typeof req.body === "string" ? JSON.parse(req.body) : req.body; // Vercel has read it already
  let text = "";
  for await (const chunk of req) if ((text += chunk).length > 300_000) throw new Problem("That was too big.", 413);
  return text ? JSON.parse(text) : {};
}

export function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}

/** Only our own page, with a signed-in person. The account server checks who it is. */
export function passOf(req) {
  if (req.method !== "POST" || req.headers["x-vibeguard"] !== "1") throw new Problem("Not allowed.", 405);
  const jwt = String(req.headers.authorization || "").replace(/^Bearer /, "");
  if (!jwt) throw new Problem("Please sign in again.", 401);
  return jwt;
}

export async function vault(jwt, method, body) {
  const res = await fetch(`${SERVER}/functions/v1/github-link`, {
    method, headers: { apikey: PUBLIC_KEY, authorization: `Bearer ${jwt}`, "content-type": "application/json" },
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000),
  });
  if (res.status === 401) throw new Problem("Please sign in again.", 401);
  if (res.status === 409) return { conflict: true };
  if (!res.ok) throw new Problem("The account server could not be reached. Please try again.", 502);
  return res.json();
}

export async function github(token, route) {
  const res = await fetch(GITHUB + route, {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "vibeguard" },
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 401) throw new Problem("Your GitHub sign-in has ended. Please sign in again.", 409);
  if (res.status === 404) throw new Problem("That project was not found. Choose it again.", 404);
  if (!res.ok) throw new Problem("GitHub did not answer. Please try again in a minute.", 502);
  return res.json();
}

/** The GitHub connection saved with this VibeGuard account. */
export async function connection(jwt) {
  const { link } = await vault(jwt, "GET");
  if (!link) throw new Problem("Connect GitHub first.", 409);
  return link;
}

/** A person's own AI keys, sent from their browser for this one request. Never saved or logged here. */
export const aiKeys = (sent) => Object.fromEntries(["GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY"]
  .filter((n) => typeof sent?.[n] === "string" && /^[\w.\-]{10,300}$/.test(sent[n])).map((n) => [n, sent[n]]));
