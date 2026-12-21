-- CI restore dry run only. Read definitions, ownership and next-ID state
-- without calling nextval or changing either database.
SELECT json_build_array(s.sequencename,s.data_type,s.start_value,s.min_value,
       s.max_value,s.increment_by,s.cycle,s.cache_size,
       pg_catalog.pg_get_userbyid(c.relowner),
       pg_catalog.concat_ws('.',owner_schema.nspname,owner_table.relname,owner_column.attname),
       COALESCE(dep.deptype::text,''))
FROM pg_catalog.pg_sequences s
JOIN pg_catalog.pg_namespace n ON n.nspname=s.schemaname
JOIN pg_catalog.pg_class c ON c.relnamespace=n.oid AND c.relname=s.sequencename AND c.relkind='S'
LEFT JOIN pg_catalog.pg_depend dep ON dep.classid='pg_catalog.pg_class'::regclass
 AND dep.objid=c.oid AND dep.refclassid='pg_catalog.pg_class'::regclass
 AND dep.refobjsubid>0 AND dep.deptype IN ('a','i')
LEFT JOIN pg_catalog.pg_class owner_table ON owner_table.oid=dep.refobjid
LEFT JOIN pg_catalog.pg_namespace owner_schema ON owner_schema.oid=owner_table.relnamespace
LEFT JOIN pg_catalog.pg_attribute owner_column ON owner_column.attrelid=dep.refobjid
 AND owner_column.attnum=dep.refobjsubid
WHERE s.schemaname='public'
ORDER BY s.sequencename;

SELECT pg_catalog.format('SELECT json_build_array(%L,last_value,is_called) FROM %I.%I',
                         sequencename,schemaname,sequencename)
FROM pg_catalog.pg_sequences
WHERE schemaname='public'
ORDER BY sequencename
\gexec
