-- Apply with a migration owner. Use a separate least-privilege application role.
BEGIN;
CREATE TABLE native_form_submissions (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('ordering', 'onboarding')),
  fields jsonb NOT NULL,
  payload_hash text NOT NULL,
  measurement_consent boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE native_form_notifications (
  submission_id uuid NOT NULL REFERENCES native_form_submissions(id),
  recipient text NOT NULL CHECK (recipient IN ('ai@sosadmissions.com', 'joseph.ingam@sosadmissions.com')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  lease_token uuid,
  sent_at timestamptz,
  PRIMARY KEY (submission_id, recipient)
);
CREATE INDEX native_form_notifications_due ON native_form_notifications (next_attempt_at) WHERE sent_at IS NULL;
CREATE TABLE native_form_rate_limits (
  bucket text NOT NULL,
  window_start timestamptz NOT NULL,
  attempts integer NOT NULL,
  PRIMARY KEY (bucket, window_start)
);
COMMIT;
