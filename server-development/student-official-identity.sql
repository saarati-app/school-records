-- Separate manager-only official identity boundary. No ID in student/day/stage JSON.
CREATE TABLE IF NOT EXISTS hani_student_official_identity (
 school text NOT NULL,
 student text NOT NULL,
 civil_id text CHECK(civil_id IS NULL OR civil_id ~ '^[12][0-9]{9}$'),
 revision integer NOT NULL DEFAULT 1 CHECK(revision > 0),
 updated_by text NOT NULL REFERENCES hani_sign_accounts(id),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,student),
 FOREIGN KEY(school,student) REFERENCES hani_student_profiles(school,student),
 UNIQUE(school,civil_id)
);
CREATE TABLE IF NOT EXISTS hani_student_official_identity_audit (
 id uuid PRIMARY KEY,
 school text NOT NULL,
 actor text NOT NULL REFERENCES hani_sign_accounts(id),
 operation text NOT NULL CHECK(operation IN ('set','clear','roster-export','daily-export')),
 student text,
 day date,
 archive_revision integer,
 created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON hani_student_official_identity,hani_student_official_identity_audit FROM PUBLIC;

-- Canonical staff source identity survives account credential changes and retirement.
CREATE TABLE IF NOT EXISTS hani_teacher_official_identity(
 school_id text NOT NULL,
 source_staff_id text NOT NULL CHECK(length(source_staff_id) BETWEEN 1 AND 128),
 civil_id text CHECK(civil_id IS NULL OR civil_id ~ '^[12][0-9]{9}$'),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 updated_by text REFERENCES hani_sign_accounts(id),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school_id,source_staff_id),
 UNIQUE(school_id,civil_id)
);
CREATE TABLE IF NOT EXISTS hani_teacher_official_identity_audit(
 id uuid PRIMARY KEY, school_id text NOT NULL, source_staff_id text NOT NULL,
 actor text NOT NULL REFERENCES hani_sign_accounts(id), operation text NOT NULL CHECK(operation IN ('set','clear')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS hani_official_identity_migration (
 version integer PRIMARY KEY CHECK(version=1), migrated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON hani_teacher_official_identity,hani_teacher_official_identity_audit,hani_official_identity_migration FROM PUBLIC;
-- Preserve original stage/history; one-time copy only. A clear cannot resurrect on restart.
DO $migration$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('hani-official-identity-v1',0));
 IF EXISTS(SELECT 1 FROM hani_official_identity_migration WHERE version=1) THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM (
   SELECT school,source, count(DISTINCT civil) n FROM (
     SELECT l.school, t->>'id' source, translate(trim(t->>'civilId'),'٠١٢٣٤٥٦٧٨٩','0123456789') civil
     FROM hani_legacy_stage l CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l.payload->'staff')='array' THEN l.payload->'staff' ELSE '[]'::jsonb END) t
     UNION ALL
     SELECT l.school, t->>'id',translate(trim(t->'profile'->>'civilId'),'٠١٢٣٤٥٦٧٨٩','0123456789')
     FROM hani_legacy_stage l CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l.payload->'rawRetiredStaff2026')='array' THEN l.payload->'rawRetiredStaff2026' ELSE '[]'::jsonb END) t
   ) src WHERE length(source) BETWEEN 1 AND 128 AND civil ~ '^[12][0-9]{9}$' GROUP BY school,source HAVING count(DISTINCT civil)>1
 ) conflicts) THEN RAISE EXCEPTION 'Conflicting legacy staff identity; private migration stopped'; END IF;
 BEGIN
 INSERT INTO hani_teacher_official_identity(school_id,source_staff_id,civil_id)
 SELECT DISTINCT school,source,civil FROM (
    SELECT l.school,t->>'id' source,translate(trim(t->>'civilId'),'٠١٢٣٤٥٦٧٨٩','0123456789') civil
    FROM hani_legacy_stage l CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l.payload->'staff')='array' THEN l.payload->'staff' ELSE '[]'::jsonb END) t
    UNION ALL
    SELECT l.school,t->>'id',translate(trim(t->'profile'->>'civilId'),'٠١٢٣٤٥٦٧٨٩','0123456789')
    FROM hani_legacy_stage l CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(l.payload->'rawRetiredStaff2026')='array' THEN l.payload->'rawRetiredStaff2026' ELSE '[]'::jsonb END) t
 ) src WHERE length(source) BETWEEN 1 AND 128 AND civil ~ '^[12][0-9]{9}$';
 EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'Duplicate legacy staff identity; private migration stopped'; END;
 INSERT INTO hani_official_identity_migration(version) VALUES(1);
END
$migration$;
