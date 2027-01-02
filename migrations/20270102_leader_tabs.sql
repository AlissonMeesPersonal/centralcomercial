-- Non-destructive: NULL marks records from before the migration only.
ALTER TABLE cc_team_members ADD COLUMN IF NOT EXISTS leader_tabs text[];
-- Preserve access of current users. Newly registered leaders get no optional tabs.
UPDATE cc_team_members SET leader_tabs=CASE WHEN role='lider' AND NOT activation_pending THEN ARRAY['demandas','manutencao','orcamentos','compras','medidores','ponto','aulas','atestados','ferias','documentos']::text[] ELSE '{}'::text[] END WHERE leader_tabs IS NULL;
ALTER TABLE cc_team_members ALTER COLUMN leader_tabs SET DEFAULT '{}'::text[];
ALTER TABLE cc_team_members ALTER COLUMN leader_tabs SET NOT NULL;
-- Application validation prevents duplicates. The DB rejects unknown or null grants.
ALTER TABLE cc_team_members ADD CONSTRAINT cc_team_members_leader_tabs_valid CHECK (leader_tabs <@ ARRAY['demandas','manutencao','orcamentos','compras','medidores','ponto','aulas','atestados','ferias','documentos']::text[] AND array_position(leader_tabs,NULL) IS NULL);
