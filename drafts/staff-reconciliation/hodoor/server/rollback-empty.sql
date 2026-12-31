BEGIN;
DO $$ BEGIN
 IF current_database() <> 'hani_acceptance' OR NOT EXISTS (SELECT 1 FROM hani_sign_accounts WHERE school='hani-acceptance-synthetic') OR EXISTS (SELECT 1 FROM hani_sign_accounts WHERE school IS DISTINCT FROM 'hani-acceptance-synthetic') THEN
 RAISE EXCEPTION 'Disposable synthetic acceptance database required';
 END IF;
END $$;
LOCK TABLE hani_hodoor_v2_binding_registry,hani_hodoor_v2_binding,hani_hodoor_v2_batch,hani_hodoor_v2_current,hani_hodoor_v2_revision,hani_hodoor_v2_review,hani_hodoor_v2_portal,hani_hodoor_v2_draft_stage IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM hani_hodoor_v2_binding_registry) OR EXISTS(SELECT 1 FROM hani_hodoor_v2_binding) OR EXISTS(SELECT 1 FROM hani_hodoor_v2_batch) OR EXISTS(SELECT 1 FROM hani_hodoor_v2_portal) OR EXISTS(SELECT 1 FROM hani_hodoor_v2_review) OR EXISTS(SELECT 1 FROM hani_hodoor_v2_draft_stage) OR EXISTS(SELECT 1 FROM hani_hodoor_v2_revision) OR EXISTS(SELECT 1 FROM hani_hodoor_v2_current) THEN RAISE EXCEPTION 'Refusing to discard records'; END IF;
END $$;
DROP TABLE hani_hodoor_v2_binding_registry,hani_hodoor_v2_binding,hani_hodoor_v2_current,hani_hodoor_v2_revision,hani_hodoor_v2_batch,hani_hodoor_v2_review,hani_hodoor_v2_portal,hani_hodoor_v2_draft_stage;
COMMIT;
