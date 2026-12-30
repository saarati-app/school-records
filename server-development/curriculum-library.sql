CREATE TABLE IF NOT EXISTS hani_curriculum_ink (
 school text NOT NULL, academic_year text NOT NULL CHECK(academic_year ~ '^[0-9]{4}$'),
 semester integer NOT NULL CHECK(semester IN (1,2)), teacher text NOT NULL,
 book_id text NOT NULL CHECK(book_id ~ '^[a-f0-9]{64}$'), page integer NOT NULL CHECK(page BETWEEN 1 AND 2000),
 revision integer NOT NULL CHECK(revision BETWEEN 1 AND 1000), strokes jsonb NOT NULL CHECK(jsonb_typeof(strokes)='array'),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(school,academic_year,semester,teacher,book_id,page,revision)
);
