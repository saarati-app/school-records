-- Draft migration, not included in the deployed application.
-- Source observations are never treated as approved absence decisions.
CREATE TABLE hani_hodoor_observations (
 school text NOT NULL,
 id text NOT NULL CHECK(id ~ '^hodoor-[0-9a-f]{64}$'),
 teacher text NOT NULL REFERENCES hani_sign_accounts(id),
 day date NOT NULL,
 state text NOT NULL CHECK(state IN ('present','absent','unrecorded')),
 imported_by text NOT NULL REFERENCES hani_sign_accounts(id),
 imported_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,id),
 UNIQUE(school,teacher,day,state)
);
CREATE INDEX hani_hodoor_observations_school_day ON hani_hodoor_observations(school,day,teacher);
CREATE TABLE hani_hodoor_provenance (
 school text NOT NULL,
 observation text NOT NULL,
 file_digest text NOT NULL CHECK(file_digest ~ '^[0-9a-f]{64}$'),
 worksheet_index integer NOT NULL CHECK(worksheet_index BETWEEN 1 AND 10),
 row_number integer NOT NULL CHECK(row_number>=2 AND row_number<=20001),
 imported_by text NOT NULL REFERENCES hani_sign_accounts(id),
 imported_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,observation,file_digest,worksheet_index,row_number),
 UNIQUE(school,file_digest,worksheet_index,row_number),
 FOREIGN KEY(school,observation) REFERENCES hani_hodoor_observations(school,id)
);
CREATE TABLE hani_hodoor_import_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 school text NOT NULL,
 actor text NOT NULL REFERENCES hani_sign_accounts(id),
 file_digest text NOT NULL CHECK(file_digest ~ '^[0-9a-f]{64}$'),
 worksheet_index integer NOT NULL CHECK(worksheet_index BETWEEN 1 AND 10),
 observation_count integer NOT NULL CHECK(observation_count>=0),
 new_observations integer NOT NULL CHECK(new_observations>=0 AND new_observations<=observation_count),
 provenance_count integer NOT NULL CHECK(provenance_count>=0),
 acknowledged_conflicts boolean NOT NULL DEFAULT false,
 imported_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON hani_hodoor_observations,hani_hodoor_provenance,hani_hodoor_import_audit FROM PUBLIC;
