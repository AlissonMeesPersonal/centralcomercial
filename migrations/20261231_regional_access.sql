-- Run as a transaction. No operational readings, photos or meters are changed.
ALTER TABLE cc_department_access ADD COLUMN IF NOT EXISTS regional boolean NOT NULL DEFAULT false;
ALTER TABLE cc_department_access ADD COLUMN IF NOT EXISTS regional_unit_ids text[] NOT NULL DEFAULT '{}';
ALTER TABLE cc_department_access DROP CONSTRAINT IF EXISTS cc_department_at_least_one;
ALTER TABLE cc_department_access ADD CONSTRAINT cc_department_at_least_one CHECK (
  (commercial OR rh OR regional)
  AND (NOT regional OR (NOT commercial AND NOT rh AND cardinality(regional_unit_ids) BETWEEN 1 AND 200))
  AND (regional OR cardinality(regional_unit_ids)=0)
);
-- Revoke only the former RH utility grant, retaining all other grants and history.
WITH previous AS MATERIALIZED (
  SELECT email,permissions FROM cc_rh_manager_access WHERE permissions ? 'utilities'
), changed AS (
  UPDATE cc_rh_manager_access g SET permissions=g.permissions-'utilities',
    updated_by='system:regional-migration',updated_at=now()
  FROM previous p WHERE g.email=p.email RETURNING g.email,g.permissions
)
INSERT INTO cc_team_audit(actor_email,target_email,action,old_value,new_value)
SELECT 'system:regional-migration',c.email,'move_utilities_to_regional',
  jsonb_build_object('permissions',p.permissions),jsonb_build_object('permissions',c.permissions)
FROM changed c JOIN previous p USING(email);
