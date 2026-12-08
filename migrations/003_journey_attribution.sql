BEGIN;
CREATE TABLE native_journey_ad_references (
  id text PRIMARY KEY CHECK(id ~ '^[a-f0-9]{64}$'),
  visitor_id uuid NOT NULL,
  first_seen_at timestamptz NOT NULL
);
CREATE TABLE native_journey_visitors (
  id uuid PRIMARY KEY,
  first_touch jsonb NOT NULL,
  last_touch jsonb NOT NULL,
  ad_touch jsonb,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE native_journey_sessions (
  id uuid PRIMARY KEY,
  visitor_id uuid NOT NULL REFERENCES native_journey_visitors(id),
  started_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX native_journey_sessions_visitor ON native_journey_sessions(visitor_id);
CREATE TABLE native_form_attribution (
  submission_id uuid PRIMARY KEY REFERENCES native_form_submissions(id),
  visitor_id uuid NOT NULL REFERENCES native_journey_visitors(id),
  snapshot jsonb NOT NULL
);
CREATE INDEX native_form_attribution_visitor ON native_form_attribution(visitor_id);
CREATE INDEX native_journey_visitors_export ON native_journey_visitors(updated_at, id);
COMMIT;
