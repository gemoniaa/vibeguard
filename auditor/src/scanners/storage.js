// File uploads, stored personal data and server setup.
import path from "node:path";
import { read, rel, lineOf, lineText, stripJsComments, finding } from "../util.js";

const SKIP = /(\.test\.|\.spec\.|\.cy\.|(^|\/)(tests?|__tests__|cypress|vibeguard-tests)\/)/;

export function scanStorage(root, files) {
  const out = [];
  for (const file of files) {
    const name = rel(root, file), base = path.basename(name);
    const code = /\.(js|ts|mjs|cjs|jsx|tsx|py)$/.test(name);
    const docker = /^Dockerfile(\..+)?$/.test(base);
    const compose = /^(docker-)?compose[\w.-]*\.ya?ml$/.test(base);
    if (!(code || docker || compose || base.endsWith(".sql") || base.endsWith(".prisma")) || SKIP.test(name) || /\.min\./.test(name)) continue;
    const raw = read(file);
    const text = /\.(js|ts|mjs|cjs|jsx|tsx)$/.test(name) ? stripJsComments(raw) : raw;
    const add = (category, rule, severity, title, index, fix) => {
      const line = lineOf(text, index);
      // lines holding a password are never copied into the report
      out.push(finding({ category, rule, severity, title, file: name, line, snippet: rule === "CONF-002" ? "" : lineText(raw, line), fix }));
    };
    const first = (re, ...args) => { const m = text.match(re); if (m) add(args[0], args[1], args[2], args[3], m.index, args[4]); };
    const ACCESS = "access-control-secrets", INJ = "injection", EDGE = "rate-limit-ddos";

    if (code) {
      if (!/secure_filename|sanitize|randomUUID|uuid|nanoid|basename/i.test(text)) {
        first(/(?:path\.join|writeFile(?:Sync)?|createWriteStream|\.upload|\.save)\s*\([^;\n]*(?:\.originalname\b|\bfile\.filename\b|\bfile\.name\b)/,
          INJ, "UPL-003", "HIGH", "An uploaded file is saved under the name the visitor chose", "Give the file a new random name and keep only an allowed extension.");
      }
      first(/createBucket\([^)]*public\s*:\s*true|\bACL\s*[:=]\s*["']public-read(?:-write)?["']/,
        ACCESS, "UPL-004", "HIGH", "A file storage area is public", "Make it private and share files with short-lived signed links.");
      first(/(?:fetch|axios(?:\.\w+)?|requests\.\w+)\(\s*["'`]http:\/\/(?!localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|\[::1\])[\w.-]+\.[a-z]{2,}/i,
        ACCESS, "PRIV-002", "MEDIUM", "Data is sent over an unencrypted http:// address", "Use https://.");
      if (/^next\.config\./.test(base)) first(/productionBrowserSourceMaps\s*:\s*true/, EDGE, "CONF-003", "MEDIUM", "Your source code is published with the live site", "Remove productionBrowserSourceMaps.");
    }
    if (base.endsWith(".sql") || base.endsWith(".prisma")) {
      first(/^\s*["`]?(?:card_?number|cardNumber|cvv|cvc)["`]?\s+\w+/im,
        ACCESS, "PRIV-001", "HIGH", "Payment card details are stored in your database", "Do not store them. Let the payment provider keep the card and save only its token.");
    }
    if (docker && /^\s*FROM\s/im.test(text)) {
      const users = [...text.matchAll(/^\s*USER\s+(\S+)/gim)];
      if (!users.length || /^(root|0)$/i.test(users.at(-1)[1])) add(EDGE, "CONF-001", "MEDIUM", "The server program runs with full administrator rights", text.search(/^\s*FROM\s/im), "Add a USER line with a non-root user.");
    }
    if (compose) {
      first(/(?:POSTGRES|MYSQL|MYSQL_ROOT|MONGO_INITDB_ROOT|REDIS)_PASSWORD\s*[:=]\s*["']?(?:password|postgres|root|admin|123456|secret)["']?\s*$/im,
        ACCESS, "CONF-002", "HIGH", "The database uses a password that is easy to guess", "Use a long random password from an environment variable.");
    }
  }
  return out;
}
