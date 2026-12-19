-- Isolated development migration; apply only after sequential account schema.
CREATE TABLE IF NOT EXISTS hani_student_days(school text NOT NULL,student text NOT NULL REFERENCES hani_sign_accounts(id),day date NOT NULL,version integer NOT NULL DEFAULT 1 CHECK(version>0),state jsonb NOT NULL,PRIMARY KEY(school,student,day));
CREATE TABLE IF NOT EXISTS hani_student_events(school text NOT NULL,student text NOT NULL,day date NOT NULL,event_key text NOT NULL,kind text NOT NULL,payload jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(school,event_key),FOREIGN KEY(school,student,day) REFERENCES hani_student_days(school,student,day));
CREATE TABLE IF NOT EXISTS hani_student_audit(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,school text NOT NULL,student text NOT NULL,day date NOT NULL,actor text NOT NULL,action text NOT NULL,version integer NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),FOREIGN KEY(school,student,day) REFERENCES hani_student_days(school,student,day));
REVOKE ALL ON hani_student_days,hani_student_events,hani_student_audit FROM PUBLIC;
CREATE TABLE IF NOT EXISTS hani_student_profiles(school text NOT NULL,student text NOT NULL REFERENCES hani_sign_accounts(id),name text NOT NULL,grade integer NOT NULL CHECK(grade BETWEEN 1 AND 6),section text NOT NULL,PRIMARY KEY(school,student));
CREATE TABLE IF NOT EXISTS hani_class_timetable(school text NOT NULL,grade integer NOT NULL CHECK(grade BETWEEN 1 AND 6),section text NOT NULL,weekday integer NOT NULL CHECK(weekday BETWEEN 0 AND 4),effective date NOT NULL,periods jsonb NOT NULL,approved_by text NOT NULL REFERENCES hani_sign_accounts(id),PRIMARY KEY(school,grade,section,weekday,effective));
REVOKE ALL ON hani_student_profiles,hani_class_timetable FROM PUBLIC;
CREATE TABLE IF NOT EXISTS hani_student_messages(id uuid PRIMARY KEY,school text NOT NULL,student text NOT NULL,day date NOT NULL,period integer NOT NULL CHECK(period BETWEEN 1 AND 8),sender text NOT NULL REFERENCES hani_sign_accounts(id),recipient text NOT NULL REFERENCES hani_sign_accounts(id),reply_to uuid REFERENCES hani_student_messages(id),body text NOT NULL,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),created_at timestamptz NOT NULL DEFAULT now(),decided_by text REFERENCES hani_sign_accounts(id),decided_at timestamptz,decision_reason text,seen_at timestamptz,FOREIGN KEY(school,student,day) REFERENCES hani_student_days(school,student,day));
CREATE INDEX IF NOT EXISTS hani_student_messages_school_idx ON hani_student_messages(school,created_at);
REVOKE ALL ON hani_student_messages FROM PUBLIC;
CREATE TABLE IF NOT EXISTS hani_message_attachments(id uuid PRIMARY KEY,message uuid NOT NULL REFERENCES hani_student_messages(id),name text NOT NULL,mime text NOT NULL,content bytea NOT NULL,sha256 text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),CHECK(octet_length(content) BETWEEN 1 AND 5242880));
CREATE INDEX IF NOT EXISTS hani_message_attachments_message_idx ON hani_message_attachments(message);
REVOKE ALL ON hani_message_attachments FROM PUBLIC;
CREATE TABLE IF NOT EXISTS hani_absence_replies(school text NOT NULL,student text NOT NULL,day date NOT NULL,parent text NOT NULL REFERENCES hani_sign_accounts(id),seen_at timestamptz NOT NULL DEFAULT now(),body text,submitted_at timestamptz,status text NOT NULL DEFAULT 'seen' CHECK(status IN ('seen','pending','approved','rejected')),decided_by text REFERENCES hani_sign_accounts(id),decided_at timestamptz,decision_reason text,PRIMARY KEY(school,student,day,parent),FOREIGN KEY(school,student,day) REFERENCES hani_student_days(school,student,day));
CREATE TABLE IF NOT EXISTS hani_absence_reply_files(id uuid PRIMARY KEY,school text NOT NULL,student text NOT NULL,day date NOT NULL,parent text NOT NULL,name text NOT NULL,mime text NOT NULL,content bytea NOT NULL,sha256 text NOT NULL,FOREIGN KEY(school,student,day,parent) REFERENCES hani_absence_replies(school,student,day,parent));
REVOKE ALL ON hani_absence_replies,hani_absence_reply_files FROM PUBLIC;

-- Date-range dashboards and batched guardian reads.
CREATE INDEX IF NOT EXISTS hani_student_days_school_day_idx ON hani_student_days(school,day,student);
CREATE INDEX IF NOT EXISTS hani_student_events_day_student_idx ON hani_student_events(school,day,student,created_at,event_key);
CREATE INDEX IF NOT EXISTS hani_absence_replies_parent_day_idx ON hani_absence_replies(school,parent,day,student);
CREATE INDEX IF NOT EXISTS hani_absence_reply_files_scope_idx ON hani_absence_reply_files(school,student,day,parent);

-- Additive staff ledger; original signed records remain independent.
CREATE TABLE IF NOT EXISTS hani_staff_ledger(
 school text NOT NULL,event_key text NOT NULL,teacher text NOT NULL REFERENCES hani_sign_accounts(id),kind text NOT NULL CHECK(kind IN ('absence','late','early-leave','accountability')),from_day date NOT NULL,to_day date NOT NULL,note text NOT NULL,created_by text NOT NULL REFERENCES hani_sign_accounts(id),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(school,event_key),CHECK(from_day<=to_day)
);
CREATE INDEX IF NOT EXISTS hani_staff_ledger_scope ON hani_staff_ledger(school,teacher,from_day,to_day);
REVOKE ALL ON hani_staff_ledger FROM PUBLIC;
