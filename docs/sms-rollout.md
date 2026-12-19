# Two-way messaging rollout

This branch is not an activation. Keep the existing WhatsApp account, sandbox
membership and templates intact. Do not point the WhatsApp route at SMS or
replace the working account just because the trial Console shows a read receipt.

## Before release

1. Obtain approval for the migration and deployment. Use a clean checkout:
   historical untracked migrations in a working folder are not safe to push.
   Verify project uykylkdnzeyfmiefxcfk and the ten existing migrations through
   20260721120000. Stop unless the linked dry run shows only
   20261217120000_add_isolated_sms_workflow.sql. No resets, seeds or repairs.
2. Verify the actual WhatsApp Account SID privately in the environment that runs
   the function, and validate a signed inbound event and sender. Vercel's
   sensitive-variable listing cannot establish this. Never print a token or
   upload it to the browser. Check TWILIO_WHATSAPP_FROM includes whatsapp: and
   exactly matches Twilio's To field. Existing WhatsApp credentials and sender
   remain independent from the new SMS account.
3. Keep SMS_MODE unset (disabled) on production. Configure server-only
   TWILIO_SMS_ACCOUNT_SID, TWILIO_SMS_AUTH_TOKEN, TWILIO_SMS_FROM (one dedicated
   US +1 number per account), SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
   Do not reuse consent when rotating the number/account. A trial uses
   SMS_MODE=trial and SMS_TEST_RECIPIENTS (comma-separated E.164 numbers of
   explicitly consenting verified testers) only on non-production deployments
   with an isolated test database and SMS_PUBLIC_BASE_URL set to that HTTPS origin.
   Production inbound configuration does not test a preview. Use fixtures until
   a separate test webhook is approved. Do not switch production for testing.
4. After registration approval, recipient eligibility, opt-in evidence, and
   separate release authorization, production requires SMS_MODE=production
   and SMS_REGISTRATION_APPROVED=true. Eligibility flags do not grant consent.
   Use a dedicated Messaging Service with Advanced Opt-Out and forward inbound
   events including OptOutType to the webhook. Use the registered number as
   sender. Verify actual STOP/START/HELP forwarding with a consenting tester.
   Do not enable if carrier keyword events do not reach the application.

## HTTPS POST routes

- https://www.poliss.app/api/twilio/whatsapp (existing)
- https://www.poliss.app/api/twilio/sms (text only)
- https://www.poliss.app/api/twilio/message-status?channel=sms
- https://www.poliss.app/api/twilio/message-status?channel=whatsapp

SMS assignment and outcome sends specify the callback directly. For WhatsApp
set TWILIO_WHATSAPP_STATUS_CALLBACK_URL to the exact WhatsApp callback above
only after the database and handler are released. Configure the same callbacks
on the relevant messaging services where needed. Preserve the exact signed URL,
including query, without redirects. Receipts are append-only by channel, account,
MessageSid and status. A sent outbox row means provider acceptance only; check
delivered/read or failure receipts independently. Reconcile uncertain sends
against the provider log; do not repeat a send with unknown outcome.

## Collector walkthrough

Share https://www.poliss.app/sms-consent with each collector before asking them
to join. The page explains the program, privacy, terms, STOP and HELP. Give them
the registered sender number through their organization administrator once it
is approved. Review the disclosure with the organization before registration.
Obtain voluntary consent and retain evidence. A unique active collector texts
START from their registered phone. STOP revokes SMS and closes the current
conversation; START does not resume an old task. Reconcile interrupted work with
an administrator. HELP is informational; Twilio-handled commands get no second reply.

Tasks → assigned task → Send SMS Assignment → ACCEPT or DECLINE. After ACCEPT
send waste type, quantity with units, then notes or SKIP. Check pending Review,
no photos, admin-only decision, rejection reason, one outcome, and refresh.
Repeat with WhatsApp using both private images and check five-minute previews.
Never use a real recipient without explicit consent. Disable SMS_MODE first on
rollback; retain the migration and history, and reconcile any pending SMS work.

## Disposable SQL regression

Install @electric-sql/pglite outside the repository and set POLIS_PGLITE_MODULE
to its absolute dist/index.js path before npm test. Without this setting the
database integration suite is skipped. The test builds an in-memory database
from the named migrations and minimal local auth/storage stubs. It never connects
to Supabase. Also run npm run typecheck and npm run build.
