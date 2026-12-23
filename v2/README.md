# Golden Boots V2

[Open the live app](https://golden-boots-v2.vercel.app)

## Getting started

Choose Create account and register as a Parent, Academic Teacher or Football Coach. Confirm your email using the six-digit code within 15 minutes and re-enter your password. Parents create student credentials in My children. Students sign in with those credentials. There are no preset users or shared passwords.

Parents search for staff and send connection requests. Once staff accept, they can post classes, exams, circulars or training sessions. Review pending approvals in the family calendar. Staff receive assessment links after eligible sessions end. Submitted assessments generate individual reports for the family. Check Settings for mail status. Accepted means the mail server accepted the message. Inbox placement can vary.

## Local installation

Install Node.js 24 with npm and run `node start.mjs` in this folder, or use the Mac or Windows launcher. First launch downloads dependencies. Visit http://127.0.0.1:3022. Run `npm test` for a separate temporary workflow test.

Local mode uses SQLite inside ~/.golden-boots-v2 and separate local accounts. Without SMTP, verification codes and mail previews appear in the Mail subfolder. Configure settings.env there and restart for real delivery. Keep credentials and data out of Git.

## Hosting

Use this folder as the Vercel project root, with Express and Node 24. The hosted app uses Supabase Auth, private Postgres tables, server-managed sessions, Gmail SMTP and Supabase Cron. Production already has its own settings. Pushing to GitHub does not itself update this manually deployed Vercel site.

For a new deployment set POSTGRES_URL (Supabase transaction pooler), SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, GB_URL (production HTTPS origin without trailing slash), CRON_SECRET (at least 32 random characters), SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_FROM and SMTP_PASS in private server settings. For Gmail use smtp.gmail.com, port 465 and an app password. Set the same POSTGRES_URL, CRON_SECRET and GB_URL in a private local shell and run `npm ci` then `node setup/initialize.mjs` once on the new project. This creates empty tables and schedules /api/jobs every minute. Verify HTTP 200 in net._http_response. Never share the service key or mail password.

In-app assessments work by default. Forms.gs is optional and requires a separately configured Apps Script deployment with FORMS_URL and FORMS_SECRET. The hosted assistant uses rules. Cloud scheduling uses India time. The current versioned database document suits small pilots. Review concurrent writes and account access before scaling.

## OpenAI specialist tools

Set OPENAI_API_KEY as a sensitive Vercel production environment variable and redeploy. Optionally set OPENAI_MODEL (default gpt-5-mini). Copilot uses the Responses API with six read-only specialist tools covering academics, football, schedule, progress, wellbeing and pathways. It shows the tools used. Responses are generated on request and limited to 20 requests per account per hour. The server falls back to local rules if the API is unavailable. No automatic bookings, approvals or emails are delegated to the model. Review privacy and consent before using real student data with an external AI provider.

## Native reports

After a confirmed session ends, the assigned teacher or coach receives a link to the in-app assessment. Submitting creates a report in the family and staff dashboards and queues PDF emails to the parent, student and staff. Parents can give feedback from Reports. Feedback appears on the report and is emailed to the student and connected staff member. Google Forms synchronization is disabled.
