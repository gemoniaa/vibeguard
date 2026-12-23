# Alerts: know when something goes wrong

1. **Errors:** make a free Sentry account, create a project for your app, and follow its setup steps. Turn on email alerts.
2. **Downtime:** add your site to a free uptime monitor (for example UptimeRobot).
3. **Login attacks:** in your auth service (Supabase, Firebase, Clerk), check the auth logs every week.
4. **Money:** set a spending limit and billing alert on every paid service.
5. **GitHub:** turn on secret scanning alerts and two-step login.

Never send passwords, tokens or card numbers to any log or alert tool.
