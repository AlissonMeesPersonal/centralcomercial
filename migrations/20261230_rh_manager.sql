-- Additive migration. All existing users retain their configured departments.
-- A department manager is a company-scoped grant, never a general admin role.
CREATE TABLE IF NOT EXISTS cc_rh_manager_access (
  email text PRIMARY KEY REFERENCES cc_team_members(email),
  enabled boolean NOT NULL DEFAULT false,
  permissions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(permissions)='array'),
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (email=lower(email))
);
ALTER TABLE cc_team_members ADD COLUMN IF NOT EXISTS activation_pending boolean NOT NULL DEFAULT false;
