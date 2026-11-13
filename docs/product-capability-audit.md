# Product clarity and capability audit

Polis coordinates cleanup operations for organizations. Operators manage the
workspace; collectors receive and respond to field work through configured
WhatsApp delivery. The public demo uses fictional records and local state.

## Feature-to-interface map

| Capability | Approved workspace | Public demo |
| --- | --- | --- |
| Create and assign work | Tasks creation, edit, assignment and reassignment | Create task, add collector, assign/reassign |
| Collector response | Twilio assignment endpoint and ACCEPT/DECLINE webhook | Explicit simulated send and collector response |
| Proof collection | Before/after storage, waste details and submission workflow | Supplied sample proof and entered quantity |
| Review | Transactional approval/rejection with reason, audit event and outcome outbox | Guarded decision, required rejection reason and activity trail |
| Reports | Filtered organization data and PDF export | Current filtered demo records and paginated sample PDF |
| Authorization | Existing approved organization membership and protected routes | Public `/demo`; no server data access |
| Settings | Organization identity and available zones | Local sample workspace name |

## Corrections made

- Removed outdated “future/upcoming WhatsApp” claims.
- Explained the problem, operator/collector roles, and public demo entry clearly.
- Removed invented historical demo totals and tonnage. Counts derive from records.
- Linked every demo stage to shared task state, workload, metrics and report data.
- Replaced the live task-export success placeholder with the existing PDF export.
- Removed fake Settings save/notification controls. Organization configuration and
  email digests are explicitly unavailable from that page.
- Removed the reference-photo checkbox that created a placeholder rather than
  uploading a photo. Existing flags are not represented as viewable evidence.
- Corrected the resubmission toast: it records an activity event; it does not
  promise a notification that the action does not send.

## Honest boundaries

The public example images and sample totals are not evidence of measured Polis
impact. No customer identities, cleanup counts, adoption or environmental results
should be inferred from them. Live WhatsApp delivery requires a valid sender,
recipient eligibility and templates where the messaging window requires them.
Organization editing and scheduled email notifications are not implemented in
Settings. Authentication, RLS, schema and production data were not changed by
this presentation pass.

## Verification

Automated coverage exercises the complete demo workflow, terminal-state guards,
required reasons, duplicate sends, and multi-page report output. Existing API
security and workflow tests remain part of the full suite. A successful build or
demo test does not replace a live authenticated collector acceptance test.
