// MOCK DATA. Fictional repositories and invented findings. Nothing here comes from a real system.
import type { Area, Finding, Hardware, OllamaModel, Project, ScanStep } from '../types';

export const AREAS: Area[] = [
  ['authentication','Authentication',true,'Sign-in code paths reviewed.'],
  ['sessions','Sessions',true,'Cookie and token settings reviewed.'],
  ['password-reset','Password reset',false,'No reset flow was found, so it could not be checked.'],
  ['permissions','Permissions and API security',true,'Route handlers reviewed for access checks.'],
  ['uploads','Uploads',true,'Upload handlers reviewed.'],
  ['data','Data protection',true,'Queries and responses reviewed.'],
  ['server','Server configuration',true,'Headers and CORS reviewed.'],
  ['dependencies','Dependencies',true,'Lockfile compared with a sample advisory list.'],
  ['secrets','Secrets',true,'Source searched for key patterns. Git history not included.'],
  ['logging','Logging',true,'Log statements reviewed for sensitive values.'],
  ['backups','Backups',false,'Backups live in your hosting provider. VibeGuard cannot see them.'],
  ['ai','AI security',true,'Prompt construction and AI output handling reviewed.'],
  ['bots','Bots and DDoS',false,'Needs a live traffic or provider check that was not run.'],
  ['payments','Payments',false,'No payment integration was found to check.'],
  ['other','Additional application security',true,'General web checks.'],
].map(([id, name, checkable, note]) => ({ id, name, checkable, note }) as Area);

const prompt = (title: string, location: string, goal: string) =>
  `You are working in my repository. Fix this security issue: ${title}.\n\nWhere: ${location}\nGoal: ${goal}\n\nRules:\n- Read the surrounding code first and keep existing behaviour for legitimate users.\n- Make the smallest change that fixes the problem.\n- Never print or commit secret values.\n- Add or update a test that fails before the fix and passes after it.\n- Explain what you changed in plain English.`;

const f = (id: string, areaId: string, severity: Finding['severity'], title: string, location: string,
  explanation: string, why: string, fix: string, autoFix: boolean, technical: string, before: string, after: string): Finding =>
  ({ id, areaId, severity, title, location, explanation, why, fix, autoFix, technical, before, after, prompt: prompt(title, location, fix) });

export const FINDINGS: Finding[] = [
  f('secret-key','secrets','critical','A payment provider secret key is written in the code','src/lib/billing.ts:8',
    'A private key is typed directly into a source file.','Anyone who can read the repository can act as you with that provider.',
    'Move the key to an environment variable, then revoke the old key in the provider dashboard.',false,
    'Pattern: live secret key literal. Value shown masked: ••••••••7Qx2. Removing it from code does not remove it from git history.',
    "const stripe = new Stripe('••••••••7Qx2');","const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);"),
  f('idor','permissions','critical','Anyone signed in can read other people’s orders','app/api/orders/[id]/route.ts:12',
    'The API returns an order by its number without checking who owns it.','A user could change the number in the address and see strangers’ orders.',
    'Only return the order when it belongs to the signed-in user.',true,
    'Insecure direct object reference (CWE-639): lookup filters by id only.',
    "const order = await db.order.findUnique({\n  where: { id: params.id },\n});","const order = await db.order.findFirst({\n  where: { id: params.id, userId: session.user.id },\n});"),
  f('mass-assign','permissions','high','Profile updates accept a "role" field','src/profile.js:4',
    'Whatever the browser sends is saved onto the user record.','Someone could make themselves an administrator.',
    'Copy only the fields users are allowed to change.',true,'Mass assignment (CWE-915): spread of request body into record.',
    "return { ...currentUser, ...input };","const { displayName, avatarUrl } = input;\nreturn { ...currentUser, displayName, avatarUrl };"),
  f('cookie','sessions','high','Login cookie can be read by page scripts','src/lib/session.ts:21',
    'The cookie that keeps you signed in is missing protective settings.','If a bad script runs on your page it could steal the session.',
    'Mark the cookie HttpOnly, Secure and SameSite.',true,'Set-Cookie lacks HttpOnly, Secure, SameSite.',
    "cookies().set('session', token);","cookies().set('session', token, {\n  httpOnly: true, secure: true, sameSite: 'lax',\n});"),
  f('rate-limit','authentication','high','Login allows unlimited password guesses','app/api/login/route.ts:9',
    'Nothing slows down repeated failed sign-ins.','Attackers can try thousands of passwords.',
    'Add rate limiting per account and per address. This needs a storage choice from you.',false,
    'No throttle middleware on credential endpoint (CWE-307).',"export async function POST(req: Request) {\n  return signIn(await req.json());\n}",
    "export async function POST(req: Request) {\n  await limiter.check(req); // store to be chosen\n  return signIn(await req.json());\n}"),
  f('dep','dependencies','medium','A package you use has a known weakness','package.json',
    'One dependency is on a version with a published advisory (sample entry).','Known weaknesses are easy for attackers to look up.',
    'Update to the patched version and run your tests.',true,'sample-markdown 2.1.0 → 2.1.4. Advisory is fictional.',
    '"sample-markdown": "2.1.0"','"sample-markdown": "2.1.4"'),
  f('cors','server','medium','Any website may call your API','next.config.js:14',
    'The server tells browsers that every website is allowed.','Other sites can make requests your visitors did not intend.',
    'Allow only your own site’s address.',true,'Access-Control-Allow-Origin: *',
    "{ key: 'Access-Control-Allow-Origin', value: '*' }","{ key: 'Access-Control-Allow-Origin', value: process.env.SITE_ORIGIN }"),
  f('prompt-inj','ai','medium','Customer text is mixed into AI instructions','app/api/assistant/route.ts:18',
    'What a visitor types is pasted into the same block as your AI’s rules.','A visitor could talk the AI into ignoring your rules.',
    'Send instructions and visitor text as separate messages and limit what the AI can do.',false,'Prompt injection exposure (OWASP LLM01).',
    'const prompt = `${RULES}\\n${userText}`;',"const messages = [\n  { role: 'system', content: RULES },\n  { role: 'user', content: userText },\n];"),
  f('log','logging','low','Email addresses are written to logs','app/api/login/route.ts:15',
    'Sign-in attempts record the full email address.','Logs are often seen by more people than the database.',
    'Remove the address from the log line.',true,'PII in application log.',"console.log('login', body.email);","console.log('login attempt');"),
];

export const PROJECTS: Project[] = [
  { id: 'corner-shop', name: 'Corner Shop', repo: 'demo-maker/corner-shop', website: 'https://corner-shop.example', domain: 'corner-shop.example', stack: ['Next.js','TypeScript','Prisma','PostgreSQL'], autoGuard: false, lastScanId: 's2', findingStates: {} },
  { id: 'habit-garden', name: 'Habit Garden', repo: 'demo-maker/habit-garden', website: 'https://habit-garden.example', domain: '', stack: ['React','Vite','Supabase'], autoGuard: false, lastScanId: null, findingStates: {} },
];
export const DEMO_REPOS = ['demo-maker/recipe-box', 'demo-maker/studio-bookings', 'demo-maker/pocket-ledger'];
/** Which sample findings a repo "has". */
export const repoFindingIds = (repo: string): string[] =>
  repo.endsWith('corner-shop') ? FINDINGS.map((x) => x.id)
    : repo.endsWith('habit-garden') ? ['cookie','dep','log']
    : ['idor','cors','dep','log'];

export const SCAN_STEPS: ScanStep[] = [
  ['github','GitHub connection','Read-only access to the chosen repository'],
  ['tech','Technology detection','Framework, language, database'],
  ['secrets','Secret detection','Keys and tokens in source'],
  ['deps','Dependency analysis','Lockfile against advisories'],
  ['config','Configuration checks','Headers, CORS, environment'],
  ['api','API checks','Routes and access rules'],
  ['code','Code analysis','Data flow and risky patterns'],
  ['report','Report generation','Grouping and plain-English notes'],
].map(([id, label, detail]) => ({ id, label, detail }));

export const HARDWARE: Hardware = { cpu: 'Sample 8-core laptop CPU', gpu: 'Sample integrated GPU', ramGb: 16, vramGb: 0 };
export const MODELS: OllamaModel[] = [
  { id: 'qwen2.5-coder:3b', sizeGb: 1.9, minRamGb: 8, note: 'Small and quick; shallower analysis.' },
  { id: 'qwen2.5-coder:7b', sizeGb: 4.7, minRamGb: 16, note: 'Balanced. Slower without a dedicated GPU.' },
  { id: 'qwen2.5-coder:32b', sizeGb: 20, minRamGb: 32, note: 'Needs a powerful machine.' },
];
export const GEMINI_USAGE = { used: 14, limit: 50, unit: 'scans this month (sample limit)' };
