# Native admissions forms

The new `/newcustomer/` and `/onboarding/` routes collect the fields from the existing ordering and preliminary-information forms. Existing forms and `/payment/` are unchanged. The new routes are unlisted and noindex until launch verification is complete.

## Behavior

The server validates a bounded JSON body, enforces same-origin submission, rejects the honeypot, and limits attempts using a keyed IP digest in PostgreSQL. Production requires Vercel with a valid platform-supplied client IP; a missing trusted address fails closed. Up to eight ordinary attempts and eight additional exact-retry confirmations are allowed per fixed 15-minute window. Failed saves and payload conflicts consume attempts. The recovery allowance never creates a new submission or notification job. Contact fields keep the existing 255-character limits. Optional textareas have a new, visible 10,000-character ceiling for bounded storage. This ceiling is an implementation limit, not a verified legacy server limit.

Submission and two staff-notification jobs commit in one transaction. Retries with the same UUID and normalized payload are idempotent. A changed payload with that UUID is rejected. The browser retains answers on failure and uses the same UUID when retrying an unchanged submission. Reloading starts a new attempt; this does not deduplicate people across devices.

Only a confirmed database save triggers `sos_native_form_submitted`. Ordering then redirects to `/payment/`; onboarding confirms receipt. Neither action proves payment. Do not map this event to a paid-purchase conversion without a separately approved attribution design.

The event includes only `form_name`. Personal values are not put in dataLayer, URLs, logs, browser storage or ordinary analytics events. Form field selectors are `#sos-ordering-Field4` and `#sos-onboarding-Field4` for email; phone is `#sos-ordering-Field326` and `#sos-onboarding-Field8`. Google must configure any user-provided-data collection with the applicable consent controls and privacy notice. Existing Ads settings are unchanged. A shared conversion action alone does not establish person-level deduplication.

## Deployment prerequisites

This code is not a configured production service. Before enabling it:

1. Confirm the company-owned paid database and mail service, quotas, access restrictions, retention, backup and recovery. Apply `migrations/001_native_forms.sql` using a migration role. Give the runtime only the table privileges it needs. Do not reuse unrelated application-owner credentials.
2. Configure `NATIVE_FORMS_DATABASE_URL`, `NATIVE_FORMS_ORIGIN` (exact canonical origin without trailing slash), and a random `NATIVE_FORMS_RATE_SECRET` of at least 32 characters. Database TLS certificate verification stays enabled outside loopback development.
3. Configure `NATIVE_FORMS_SMTP_HOST`, `NATIVE_FORMS_SMTP_PORT` (465 or 587), `NATIVE_FORMS_SMTP_USER`, `NATIVE_FORMS_SMTP_PASSWORD`, `NATIVE_FORMS_MAIL_FROM`, and a random `NATIVE_FORMS_WORKER_SECRET` of at least 32 characters. Verify sender authentication and both staff recipients. No visitor-controlled recipients or subject headers are accepted.
4. Configure an authenticated scheduler to POST `/api/native-forms/notifications/` with `Authorization: Bearer <worker secret>`. Provision monitoring for queued-job age, exhausted retries and scheduler failure. The worker processes up to four jobs per call. It must be invoked regularly; accepting form data does not automatically run a scheduler.
5. Resolve notification timing with the owner before setting `NATIVE_FORMS_NOTIFICATION_TRIGGER=submission`: the source asks for notices after purchase, but the new ordering form precedes payment. This explicit setting records a configured submission trigger, not payment verification. Enable `NATIVE_FORMS_ENABLED=true` only with service configuration, scheduler and monitoring in place. Production collection also requires `NATIVE_FORMS_DELIVERY_ENABLED=true`, which enables actual email transport. Tests must use a local mock transport; do not send live notifications without authorization.
6. Verify accepted submission, both recipients, retry after transport failure, payment redirect, onboarding confirmation, desktop/mobile accessibility, and consent-aware tag behavior on the exact deployment. Obtain the required independent reviews before release. Do not call the assignment complete from a build or mocked mail test.

Mail delivery is at least once. A process failure after SMTP acceptance but before recording success can cause a duplicate email. The submission reference lets staff recognize it. Each recipient has a separate job, so rejection of one does not mark the other as delivered. Ten processing attempts, including claims interrupted before SMTP, leave the job retained for operator recovery. The `acceptedWithoutRecordedLease` count identifies SMTP acceptance whose lease update did not match; alert on any nonzero value and investigate possible duplicate delivery. Configuration is validated before claiming work. SMTP acceptance is not proof of inbox delivery. Never claim an impossible guarantee of failure-free operation.

The source request uses “after a purchase” for notifications, but ordering occurs before payment. These notifications explicitly describe submitted information, not a paid purchase. Actual post-payment notifications and paid-purchase deduplication require a separately verified payment signal; payment integrations remain outside this change.

## Local checks

Use Node 24, `npm ci`, `npm run build`, TypeScript and lint, then existing tracking regression scripts. Run `npx tsx --test tests/native-forms.test.ts` for input/security checks. For database checks, set `NATIVE_FORMS_TEST_DB_URL` to an isolated local PostgreSQL database named `native_forms_test` on `127.0.0.1:55439`, apply the migration, then run the same command. Tests reject other database destinations. They never invoke the SMTP worker.

Rollback: disable the new-form flags and scheduler, keep the original forms serving, then revert the isolated code change if required. Retain saved submissions and outbox records for investigation; do not drop tables as a rollback shortcut.

## Queue recovery and launch checks

The scheduler must alert on queued-job age, exhausted attempts, nonzero `acceptedWithoutRecordedLease`, authorization failures and missed worker runs. A successful HTTP response is not a sufficient queue-health check. Keep intake disabled until this monitoring is operating. If delivery must be paused in production, disable intake as well; production configuration checks enforce this when the delivery flag is off.

For an exhausted job, inspect the affected submission reference and recipient in the private operator database, resolve the transport/configuration cause, and check mail-provider acceptance before resetting attempts. Pause the scheduler, wait for any active lease to expire, then reset only the identified unsent recipient job using a parameterized update. Preserve the submission and other recipient's sent state. Restart the scheduler and verify that job specifically. Do not bulk-reset sent jobs or interpret SMTP acceptance as proof of inbox delivery. A paid-purchase notification design remains outside this implementation until a separately authorized payment signal exists.

With JavaScript disabled or before hydration, native fields are disabled and the existing-form link remains available. The HTML form also uses POST, so loss of the enhanced handler cannot default to putting answers in a URL. Submission success and payment navigation remain independent of third-party tracking exceptions. Verify keyboard focus, no-JavaScript behavior, field reads and tracking failures before launch.
