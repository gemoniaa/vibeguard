// People see plain words only. Anything technical becomes a sentence that says what to do.
const OFFLINE = "No internet connection, or it is very slow. Check your internet and try again.";
// an unknown problem is not blamed on the internet: that would be a guess
const GENERIC = "Something went wrong. Please try again.";
const KNOWN = [
  [/git clone|git is (not )?installed|could not (resolve|clone)|repo reachable/i, "Could not download your project. Check your internet and try again."],
  [/fetch failed|failed to fetch|networkerror|network error|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|socket|timed? ?out|aborted/i, OFFLINE],
  [/GitHub says no|write \(push\)|401|403|bad credentials/i, "GitHub did not allow this. Disconnect GitHub, connect it again, then retry."],
  [/EPERM|EBUSY|EACCES|ENOSPC/i, "Windows is blocking a file. Close other programs using this project and try again."],
];
const TECHNICAL = /\b(git|npm|node|json|http|api|token|stack|exit code|undefined|null|NaN|module|spawn|syscall)\b|Error:|is not (a function|defined)|Cannot (read|find)|[\\/]{1}[\w.-]+[\\/]|[{}<>]|\(\d{3}\)/i;

// codes like EPERM are capitals only; matched without that, words like "ended" or "enter" were hidden too
const CODE = /\bE[A-Z]{4,}\b/;

export function friendly(message) {
  const text = String(message ?? "").trim();
  if (!text) return "";
  const hit = KNOWN.find(([pattern]) => pattern.test(text));
  if (hit) return hit[1];
  return TECHNICAL.test(text) || CODE.test(text) ? GENERIC : text;
}

/** The real message, for whoever has to fix it. Keys are taken out before it can be copied. */
export const details = (message) => String(message ?? "").replace(/gh[pousr]_\w+|github_pat_\w+|eyJ[\w.-]+|AIza[\w-]+|gsk_\w+|sk[-_][\w-]{8,}/g, "<hidden>").slice(0, 600);
