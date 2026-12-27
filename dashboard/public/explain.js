// Plain-English explanations. Written by hand so they are free and always the same.
export const EXPLAIN = {
 "DEP-004": {"what": "An outside package has no fixed version.", "risk": "A bad update can reach your app unnoticed.", "fix": "Pin the version."},
 "DEP-005": {"what": "The exact package versions are not recorded.", "risk": "Your live app may run different code.", "fix": "Save the lock file."},
 "LOG-004": {"what": "Everything a visitor sends is written to your logs.", "risk": "Passwords can end up in log files.", "fix": "Log less."},
 "AI-005": {"what": "Your AI feature is open to everyone.", "risk": "Strangers can run up your bill.", "fix": "Ask users to log in."},
 "AI-006": {"what": "Your app has no plan for when the AI is down.", "risk": "Users see a crash.", "fix": "Show a fallback message."},
 "UPL-003": {"what": "Uploaded files keep the visitor's chosen name.", "risk": "Important files can be overwritten.", "fix": "Rename every upload."},
 "UPL-004": {"what": "Files in this storage can be opened by anyone.", "risk": "Private documents and photos can leak.", "fix": "Make the storage private."},
 "PRIV-001": {"what": "Your database keeps card numbers.", "risk": "A leak exposes your customers' cards.", "fix": "Let the payment company store cards."},
 "PRIV-002": {"what": "Some data travels without encryption.", "risk": "Others on the network can read it.", "fix": "Use https."},
 "CONF-001": {"what": "Your server runs as the administrator.", "risk": "A break-in gets full control.", "fix": "Run it as a normal user."},
 "CONF-002": {"what": "Your database password is very simple.", "risk": "It can be guessed quickly.", "fix": "Use a long random password."},
 "CONF-003": {"what": "Visitors can download your original code.", "risk": "Attackers can study it for weak spots.", "fix": "Switch source maps off."},
 "ADMIN-002": {"what": "Only the page decides who is an admin.", "risk": "Someone can skip the page and use admin actions.", "fix": "Check on the server too."},
 "IDOR-002": {"what": "Your server trusts the user number sent by the visitor.", "risk": "Anyone can act as another user.", "fix": "Use the logged-in user's id."},
 "API-005": {"what": "Your app may send a user's full record to the browser.", "risk": "Private fields can be read by others.", "fix": "Send only what the page needs."},
 "API-006": {"what": "What visitors type is saved without being checked.", "risk": "Bad or huge data can break your app.", "fix": "Check the input before saving."},
 "SESS-001": {"what": "Your login pass is stored where page scripts can read it.", "risk": "One bad script can take over user accounts.", "fix": "Store it in a protected cookie."},
 "SESS-002": {"what": "A login stays valid for a very long time.", "risk": "A stolen login keeps working for months.", "fix": "Make logins expire sooner."},
 "RESET-001": {"what": "A secret code is created in a predictable way.", "risk": "An attacker can guess it and take an account.", "fix": "Use a secure random generator."},
 "RESET-002": {"what": "A password reset link has no expiry.", "risk": "An old email can be used to take the account.", "fix": "Expire the link after a short time."},
 "LOGIN-006": {"what": "The login error reveals whether an email is registered.", "risk": "Attackers can collect your users' emails.", "fix": "Use one message for both cases."},
 "VERIFY-001": {"what": "New accounts are not asked to confirm their email.", "risk": "Anyone can sign up with someone else's email.", "fix": "Turn on email confirmation."},
 "LOGIN-005": {"what": "Passwords are saved exactly as typed.", "risk": "A database leak exposes every password.", "fix": "Save only a hashed form."},
 "LEAK-001": {"what": "A secret key or password is stored in your project.", "risk": "Anyone who sees the code can use it.", "fix": "Replace the key and keep it outside the code."},
 "NOSQL-001": {"what": "Text from a user is run inside your database.", "risk": "Data can be read or destroyed.", "fix": "Compare fields normally."},
 "XXE-001": {"what": "A file in XML format can make your server read its own files.", "risk": "Private files can leak.", "fix": "Switch off external entities."},
 "SSTI-001": {"what": "User text is treated as part of your page's code.", "risk": "An attacker can take over the server.", "fix": "Pass it as plain data."},
 "TPL-001": {"what": "Your page prints data as real HTML.", "risk": "A visitor's script can run for others.", "fix": "Use the safe form."},
 "DOS-001": {"what": "Huge requests are allowed.", "risk": "A few of them can stop your server.", "fix": "Lower the limit."},
 "UPL-002": {"what": "Any file can be uploaded.", "risk": "Harmful or huge files can be stored.", "fix": "Limit type and size."},
 "CSRF-002": {"what": "A safety check against fake requests is off.", "risk": "Another site can act as your user.", "fix": "Turn it on."},
 "CSRF-003": {"what": "Your login cookie travels with requests from other sites.", "risk": "Another site can act as your user.", "fix": "Use Lax or Strict."},
 "AI-002": {"what": "What the AI replies is run like a program.", "risk": "Someone can trick the AI into harmful code.", "fix": "Treat it as plain text."},
 "AI-003": {"what": "AI answers have no size limit.", "risk": "A user can create a huge bill.", "fix": "Set a limit."},
 "AI-004": {"what": "Your AI key is visible to visitors.", "risk": "Others can use it and you pay.", "fix": "Move it to the server."},
 "BOT-001": {"what": "Robots can create accounts freely.", "risk": "Spam and abuse can flood your app.", "fix": "Add a human check."},
 "BKP-001": {"what": "You have no proven backup.", "risk": "A mistake or attack can erase everything.", "fix": "Back up and test restoring."},
 "LOG-002": {"what": "Secret data is being written into your logs.", "risk": "Anyone who sees the logs gets the secrets.", "fix": "Do not log them."},
 "LOG-003": {"what": "Important actions are not recorded.", "risk": "You cannot find out who did what after an attack.", "fix": "Record the action."},
 "ALERT-001": {"what": "Nothing tells you when your app fails.", "risk": "Problems or attacks can go on for days.", "fix": "Set up alerts."},
 "DES-001": {"what": "A user can mark themselves as paid.", "risk": "They get paid things for free.", "fix": "Only the payment service may set this."},
 "DES-002": {"what": "A user can make themselves admin.", "risk": "They can control your whole app.", "fix": "Set roles only on the server."},
 "DES-003": {"what": "The browser decides who has paid.", "risk": "Anyone can change it in a few seconds.", "fix": "Check on the server."},
 "DES-004": {"what": "A discount or reward has no use limit.", "risk": "It can be claimed many times.", "fix": "Limit and record each use."},
 "DES-005": {"what": "Two quick requests can spend the same money or item.", "risk": "You lose money or oversell.", "fix": "Update it in one step."},
 "DES-006": {"what": "People count as verified without proving it.", "risk": "Fake accounts are easy to make.", "fix": "Verify with a link or code."},
 "LOGIN-001": {"what": "Very short passwords are allowed.", "risk": "They are guessed quickly.", "fix": "Ask for 8 or more characters."},
 "LOGIN-002": {"what": "A login stays valid forever.", "risk": "A stolen token works for years.", "fix": "Make it expire."},
 "LOGIN-003": {"what": "The key that proves who is logged in is visible in the code.", "risk": "Anyone with the code can log in as anyone.", "fix": "Keep it secret, outside the code."},
 "LOGIN-004": {"what": "Passwords are saved exactly as typed.", "risk": "A database leak exposes every password.", "fix": "Store only a protected (hashed) form."},
 "IDOR-001": {"what": "Changing the number in the address may show someone else's data.", "risk": "Any user can read or change others' records.", "fix": "Check who owns the record."},
 "ADMIN-001": {"what": "An admin page may open for normal users.", "risk": "Anyone logged in could control your app.", "fix": "Check the admin role."},
 "FB-001": {"what": "Your Firebase database is open to everyone.", "risk": "Anyone can read or destroy your data.", "fix": "Allow only the owner."},
 "FB-002": {"what": "Every logged-in person can change everyone's data.", "risk": "One user can damage another user's account.", "fix": "Check who owns the data."},
 "CORS-002": {"what": "Other websites may act as your logged-in user.", "risk": "A bad website could steal data.", "fix": "Allow only your own websites."},
 "LIVE-005": {"what": "Your live site accepts logged-in requests from any website.", "risk": "A bad website could steal data.", "fix": "Allow only your own websites."},
 "LIVE-006": {"what": "A cookie on your live site is missing safety settings.", "risk": "It can be stolen more easily.", "fix": "Add Secure and HttpOnly."},
 "HOOK-001": {"what": "Anyone can send your app a fake message, such as 'payment done'.", "risk": "People can get things without paying.", "fix": "Check the sender's signature."},
 "DATA-001": {"what": "Data from outside is opened in an unsafe way.", "risk": "It can secretly run commands on your server.", "fix": "Use a safe format like JSON."},
 "SRI-001": {"what": "Your site loads a script from another company without checking it.", "risk": "If that file is changed, your visitors are attacked.", "fix": "Add the integrity check."},
 "ERR-002": {"what": "If something fails here, nothing catches it.", "risk": "The app can crash or show internal details.", "fix": "Catch the error and show a simple message."},
 "ERR-003": {"what": "Developer debug mode is on.", "risk": "Visitors can see your code and may run commands.", "fix": "Turn debug off."},
 "PAGE-001": {"what": "Your site has no page for when something breaks.", "risk": "Users see a blank or confusing screen.", "fix": "Add a simple error page."},
 "SEM-001": {"what": "Text from a user travels into your database command.", "risk": "An attacker can read or delete data.", "fix": "Use placeholders."},
 "SEM-002": {"what": "Text from a user is run as a command.", "risk": "An attacker can take over your server.", "fix": "Never run user text."},
 "SEM-003": {"what": "A user can choose which address your server visits.", "risk": "Private systems can be reached.", "fix": "Allow only known addresses."},
 "SEM-004": {"what": "A user can choose which file your server opens.", "risk": "Private files can be read.", "fix": "Allow only file names inside one folder."},
 "SEM-005": {"what": "User text is shown on the page as it is.", "risk": "An attacker can run scripts in your visitors' browsers.", "fix": "Clean the text first."},
 "HIST-001": {"what": "A secret key is still saved in your project's old versions.", "risk": "Anyone who can see the repository can read it.", "fix": "Create a new key and switch off the old one."},
 "LIVE-003": {"what": "Your site also opens without the secure lock (HTTPS).", "risk": "Others on the same network can read or change the data.", "fix": "Send every visitor to https."},
 "LIVE-004": {"what": "Your site's security certificate is not valid.", "risk": "Browsers warn visitors and data may not be safe.", "fix": "Renew the certificate."},
 "DEP-002": {"what": "A Python package your app uses has a known security problem.", "risk": "Attackers already know how to use it.", "fix": "Update the package."},
 "DEP-003": {"what": "No exact version is written for this package.", "risk": "A different or bad version may get installed later.", "fix": "Write the exact version."},
 "ACT-001": {"what": "An outside tool in your automation can change without warning.", "risk": "If it is hacked, your secrets can be stolen.", "fix": "Lock it to one commit ID."},
 "SSRF-001": {"what": "Your server visits any address a user gives it.", "risk": "Attackers can reach your private systems.", "fix": "Allow only known addresses."},
 "PATH-001": {"what": "The user chooses which file your server opens.", "risk": "Private files can be read or changed.", "fix": "Allow only file names inside one folder."},
 "AI-001": {"what": "User text can rewrite your AI's instructions.", "risk": "The AI may leak data or misbehave.", "fix": "Keep user text separate from instructions."},
 "UPL-001": {"what": "Anyone can upload any file of any size.", "risk": "Harmful files can be stored or your server filled up.", "fix": "Limit type and size."},
 "ERR-001": {"what": "Error messages show how your app works inside.", "risk": "Attackers get clues to break in.", "fix": "Show a simple message to users."},
 "LOG-001": {"what": "Errors happen and nothing records them.", "risk": "You will not notice an attack.", "fix": "Log errors on the server."},
 "CSRF-001": {"what": "Another website can make a logged-in user act without knowing.", "risk": "Actions may happen in their name.", "fix": "Protect the login cookie."},
 "AUTH-002": {"what": "Your app trusts a login token without checking it is real.", "risk": "Anyone can pretend to be any user.", "fix": "Verify the token first."},
 "CRYPTO-001": {"what": "Passwords are scrambled with an old, weak method.", "risk": "Stolen passwords can be cracked quickly.", "fix": "Use bcrypt or argon2."},
 "TLS-001": {"what": "Your app stopped checking that connections are genuine.", "risk": "Someone in between can read or change data.", "fix": "Turn the check back on."},
 "REDIR-001": {"what": "A link decides where your site sends people.", "risk": "Scammers can use your site to send users to fake pages.", "fix": "Only allow your own pages."},
 "SAAS-001": {"what": "The user's request says what plan or role they have.", "risk": "Anyone can get paid features or admin for free.", "fix": "Read it from your database."},
 "SECRET-005": {"what": "Your secrets file can be uploaded to GitHub.", "risk": "Others could get all your keys.", "fix": "Add .env to .gitignore."},
 "DEP-001": {"what": "A package your app uses has a known security problem.", "risk": "Attackers already know how to use it.", "fix": "Update the package."},
 "API-001": {
  "what": "A part of your app accepts requests without checking who is asking.",
  "risk": "Strangers can read or change your data.",
  "fix": "Require a logged-in user first."
 },
 "API-002": {
  "what": "Whatever the user sends is saved straight to the database.",
  "risk": "Someone can make themselves admin by adding an extra field.",
  "fix": "Save only the fields you expect."
 },
 "API-003": {
  "what": "A record is opened by its ID without checking who owns it.",
  "risk": "Changing the number in the link can show another user's data.",
  "fix": "Check the record belongs to the logged-in user."
 },
 "API-004": {
  "what": "A hidden server function changes data without a login check.",
  "risk": "Anyone can call it directly.",
  "fix": "Check the user inside the function."
 },
 "AUTH-001": {
  "what": "The password is checked on the visitor's own device.",
  "risk": "Anyone can skip the check and get in.",
  "fix": "Check passwords on the server."
 },
 "COOKIE-001": {
  "what": "Your login cookie is missing safety settings.",
  "risk": "A login can be stolen or misused.",
  "fix": "Turn on HttpOnly, Secure and SameSite."
 },
 "CORS-001": {
  "what": "Any website is allowed to talk to your server.",
  "risk": "Another site may use your server in unwanted ways.",
  "fix": "Allow only your own website."
 },
 "DNS-001": {
  "what": "Your domain does not say who may send email for it.",
  "risk": "Scammers can send emails that look like yours.",
  "fix": "Add an SPF record to your domain."
 },
 "DNS-002": {
  "what": "Your domain does not tell email services to reject fakes.",
  "risk": "Fake emails in your name may reach people.",
  "fix": "Add a DMARC record."
 },
 "DNS-003": {
  "what": "Your domain answers are not digitally signed.",
  "risk": "Visitors could be sent to a fake copy of your site.",
  "fix": "Turn on DNSSEC where your domain is managed."
 },
 "EDGE-001": {
  "what": "Your site is missing a browser safety instruction.",
  "risk": "The browser cannot block some common attacks.",
  "fix": "Add the missing header."
 },
 "INJ-001": {
  "what": "Text is being run as code.",
  "risk": "An attacker can run their own code in your app.",
  "fix": "Remove eval and read the data safely."
 },
 "INJ-002": {
  "what": "A database command is built by gluing in user text.",
  "risk": "Someone can read or delete your whole database.",
  "fix": "Send user values separately from the command."
 },
 "INJ-003": {
  "what": "A computer command is built from user text.",
  "risk": "Someone can take control of your server.",
  "fix": "Never pass user text into a command line."
 },
 "LIVE-001": {
  "what": "Your live website does not send a safety header.",
  "risk": "Visitors get less protection in their browser.",
  "fix": "Add the header in your hosting settings."
 },
 "LIVE-002": {
  "what": "Your site does not force a secure (HTTPS) connection.",
  "risk": "Data can be read on shared Wi-Fi.",
  "fix": "Redirect all visitors to HTTPS."
 },
 "MFA-001": {
  "what": "Users can log in with only a password.",
  "risk": "A stolen password is enough to get in.",
  "fix": "Add a second step such as an app code."
 },
 "PAY-001": {
  "what": "The price comes from the buyer's device.",
  "risk": "Someone can pay 1 rupee for anything.",
  "fix": "Work out the price on the server."
 },
 "PAY-002": {
  "what": "The quantity is not checked.",
  "risk": "Negative or zero amounts can break your totals.",
  "fix": "Accept only sensible whole numbers."
 },
 "PAY-004": {
  "what": "Payment messages are trusted without proof of the sender.",
  "risk": "Anyone can fake a successful payment.",
  "fix": "Verify the payment provider's signature."
 },
 "PAY-005": {
  "what": "The same payment message can be processed twice.",
  "risk": "An order or credit may be given twice.",
  "fix": "Remember which messages were already handled."
 },
 "RATE-001": {
  "what": "There is no limit on how often this can be called.",
  "risk": "Bots can guess passwords or run up your bill.",
  "fix": "Allow only a few tries per minute."
 },
 "RLS-001": {
  "what": "A database table has no row protection.",
  "risk": "Anyone with your public key may read or change it.",
  "fix": "Turn on Row Level Security and add rules."
 },
 "RLS-002": {
  "what": "A database rule lets users reach other people's rows.",
  "risk": "Private data can leak between users.",
  "fix": "Limit each user to their own rows."
 },
 "RLS-003": {
  "what": "Users are not restricted in what they write.",
  "risk": "Someone can create data in another user's name.",
  "fix": "Add a WITH CHECK rule."
 },
 "RLS-004": {
  "what": "A powerful database function is loosely set up.",
  "risk": "It can be tricked into doing something else.",
  "fix": "Fix its search_path."
 },
 "RLS-005": {
  "what": "A database view ignores your row rules.",
  "risk": "Hidden rows can become visible.",
  "fix": "Turn on security_invoker."
 },
 "RLS-006": {
  "what": "A file storage folder is open to everyone.",
  "risk": "Private uploads can be downloaded.",
  "fix": "Make it private and use temporary links."
 },
 "SECRET-001": {
  "what": "A secret key is visible to every visitor.",
  "risk": "Others can use your paid services or data.",
  "fix": "Keep it on the server and make a new key."
 },
 "SECRET-002": {
  "what": "The database master key is used in browser code.",
  "risk": "Anyone can read and delete everything.",
  "fix": "Use it only on the server."
 },
 "SECRET-003": {
  "what": "A secret key is written inside your code.",
  "risk": "Anyone who sees the code can use it.",
  "fix": "Move it to .env and make a new key."
 },
 "SECRET-006": {
  "what": "A password or token is typed directly into a settings file.",
  "risk": "Anyone who can see your code can use it to log in.",
  "fix": "Move it to a .env file and change the password."
 },
 "SECRET-004": {
  "what": "The database master key is written in your code.",
  "risk": "It gives full control of your database.",
  "fix": "Remove it and create a new key."
 },
 "XSS-001": {
  "what": "Data from outside your code (address bar, input box, storage or server) is added to the page as HTML.",
  "risk": "If that data contains a script, it can run in the visitor's browser.",
  "fix": "Show it as plain text."
 },
 "XSS-003": {
  "what": "A value is added to the page as HTML without escaping. VibeGuard could not see where the value comes from.",
  "risk": "No risk if you write the value yourself. It matters only if a visitor or server can change it.",
  "fix": "Check where the value comes from. VibeGuard does not change this automatically."
 },
 "UPL-005": {
  "what": "A private file link stays valid for more than a week.",
  "risk": "Anyone who gets the link can open the file during that time.",
  "fix": "Make the link expire sooner."
 },
 "XSS-002": {
  "what": "Raw HTML is placed on the page without cleaning.",
  "risk": "Hidden scripts can run for your visitors.",
  "fix": "Clean the HTML first."
 }
};

export const GLOSSARY = {
 "XSS": "Someone sneaks their own code into your page.",
 "SQL injection": "User text changes what your database command does.",
 "RLS": "Rules that decide which database rows each user can see.",
 "Row Level Security": "Rules that decide which database rows each user can see.",
 "CORS": "The setting for which websites may talk to your server.",
 "IDOR": "Opening someone else's record by changing its ID.",
 "MFA": "A second login step, like a code from your phone.",
 "rate limiting": "A cap on how many times something can be tried.",
 "webhook": "A message another service sends to your app.",
 "service_role": "The Supabase master key that skips all rules.",
 "Content-Security-Policy": "A list of where your page may load code from.",
 "Cookie": "A small note the browser keeps to remember your login.",
 "idempotency": "Doing the same request twice has no extra effect."
};
