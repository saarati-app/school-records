BEGIN;
CREATE TABLE hani_school_notices (
 id uuid PRIMARY KEY,
 school text NOT NULL,
 created_by text NOT NULL,
 changed_by text NOT NULL,
 revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
 title text NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
 body text NOT NULL CHECK (length(body) BETWEEN 1 AND 6000),
 audience_teacher boolean NOT NULL,
 audience_parent boolean NOT NULL,
 visible_from date NOT NULL,
 visible_through date NOT NULL,
 published boolean NOT NULL,
 attachments jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(attachments)='array'),
 created_at timestamptz NOT NULL DEFAULT now(),
 changed_at timestamptz NOT NULL DEFAULT now(),
 CHECK(audience_teacher OR audience_parent),
 CHECK(visible_from<=visible_through)
);
CREATE INDEX hani_school_notices_visibility ON hani_school_notices(school,published,visible_from,visible_through);
REVOKE ALL ON hani_school_notices FROM PUBLIC;
COMMIT;
