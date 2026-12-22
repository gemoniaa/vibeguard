// GitHub connection check. Uses plain fetch, never prints or returns the token.
export const RE_REPO = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const API = () => (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "");

export async function checkGithub({ token, repo, apiBase = API(), fetchImpl = fetch }) {
  const steps = [];
  const out = (ok, text, extra = {}) => ({ ok, steps, message: text, ...extra });
  const add = (ok, text) => steps.push({ ok, text });

  if (!token || token.startsWith("your-")) {
    add(false, "No token found");
    return out(false, "Set GITHUB_TOKEN in the root .env file (see README, Step 9).");
  }
  if (!RE_REPO.test(repo || "")) {
    add(false, "Repository name is not valid");
    return out(false, "Use the form owner/repo, for example piyush/vibeguard-test.");
  }
  const call = async (p) => {
    try {
      return await fetchImpl(`${apiBase}${p}`, {
        headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "vibeguard", "x-github-api-version": "2022-11-28" },
        signal: AbortSignal.timeout(15000),
      });
    } catch (e) { return { networkError: e.cause?.code || e.message }; }
  };

  const u = await call("/user");
  if (u.networkError) { add(false, "Could not reach GitHub"); return out(false, `Network problem (${u.networkError}). Check your internet and try again.`); }
  if (u.status === 401) { add(false, "Token was rejected by GitHub"); return out(false, "The token is wrong, expired or revoked. Create a new one and paste it in .env with no spaces or quotes."); }
  if (!u.ok) { add(false, `GitHub answered ${u.status}`); return out(false, u.status === 403 ? "GitHub refused the request (rate limit, or the token is blocked by an organization)." : `Unexpected answer from GitHub (${u.status}).`); }
  const user = (await u.json()).login;
  add(true, `Token works (signed in as ${user})`);

  const r = await call(`/repos/${repo}`);
  if (r.networkError) { add(false, "Could not reach GitHub"); return out(false, `Network problem (${r.networkError}).`); }
  if (r.status === 404) { add(false, `Cannot see ${repo}`); return out(false, "Repo not found, OR your token is not allowed to see it. For a fine-grained token, add this repo under Repository access."); }
  if (!r.ok) { add(false, `GitHub answered ${r.status} for the repo`); return out(false, `Could not read the repo (${r.status}).`); }
  const info = await r.json();
  add(true, `Repo found (${info.private ? "private" : "public"}, default branch ${info.default_branch})`);
  if (info.archived) { add(false, "Repo is archived (read-only)"); return out(false, "Archived repos cannot receive pull requests. Unarchive it or use another repo."); }
  if (!info.permissions?.push) {
    add(false, "Token has read-only access to this repo");
    return out(false, "Give the token Contents: Read and write AND Pull requests: Read and write AND Workflows: Read and write for this repo.");
  }
  add(true, "Write access confirmed (VibeGuard only ever pushes a NEW branch and opens a PR)");
  return out(true, "GitHub is connected. For PRs the token also needs Pull requests and Workflows: Read and write (this check cannot test those two).", { user, repo: info.full_name, defaultBranch: info.default_branch, private: !!info.private });
}
