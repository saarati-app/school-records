CREATE TABLE IF NOT EXISTS hani_student_period_work(
 id uuid PRIMARY KEY, school text NOT NULL, student text NOT NULL, day date NOT NULL,
 grade integer NOT NULL CHECK(grade BETWEEN 1 AND 6), section text NOT NULL,
 period integer NOT NULL CHECK(period BETWEEN 1 AND 7), kind text NOT NULL DEFAULT 'educational' CHECK(kind IN ('educational','absence-evidence','education-evidence')), teacher text NOT NULL REFERENCES hani_sign_accounts(id),
 parent text REFERENCES hani_sign_accounts(id), requires_signature boolean NOT NULL DEFAULT false, status text NOT NULL CHECK(status IN ('submitted','internal','parent-notified','replied','forwarded')),
 fields jsonb NOT NULL DEFAULT '{}', waiting_note text, waiting_ref text, attachments jsonb NOT NULL DEFAULT '[]',
 parent_reply jsonb, changed_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(school,student,day) REFERENCES hani_student_days(school,student,day),
 UNIQUE(school,student,day,period,teacher,kind)
);
CREATE INDEX IF NOT EXISTS hani_student_period_work_scope ON hani_student_period_work(school,day);
CREATE TABLE IF NOT EXISTS hani_student_period_alerts(
 school text NOT NULL, day date NOT NULL, grade integer NOT NULL CHECK(grade BETWEEN 1 AND 6),section text NOT NULL,
 period integer NOT NULL CHECK(period BETWEEN 1 AND 7),teacher text NOT NULL REFERENCES hani_sign_accounts(id),
 noticed_at timestamptz, reminded_at timestamptz, submitted_at timestamptz, PRIMARY KEY(school,day,grade,section,period,teacher)
);
REVOKE ALL ON hani_student_period_work,hani_student_period_alerts FROM PUBLIC;
