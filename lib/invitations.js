import { createHash } from "node:crypto";
import { database } from "./db";
export const hashToken = (token) => createHash("sha256").update(token).digest("hex");
export const normalizeEmail = (email) =>
  String(email || "")
    .trim()
    .toLowerCase();
export async function findInvite(token) {
  if (typeof token !== "string" || !/^[a-zA-Z0-9_-]{30,100}$/.test(token)) return null;
  const rows = await database().query(
    "SELECT email,name,role,expires_at FROM cc_team_invitations WHERE token_hash=$1 AND expires_at>now() AND accepted_at IS NULL AND revoked_at IS NULL LIMIT 1",
    [hashToken(token)],
  );
  return rows[0] || null;
}
export async function hasPendingInviteEmail(email) {
  const rows = await database().query(
    "SELECT 1 FROM cc_team_invitations WHERE lower(email)=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now() LIMIT 1",
    [normalizeEmail(email)],
  );
  return rows.length > 0;
}

// Pre-approved RH identity; the app still requires verified email on every access.
export async function hasPreRegisteredEmail(email) {
  const rows = await database().query(
    `SELECT 1 FROM cc_team_members m JOIN cc_department_access d ON lower(d.email)=lower(m.email)
  LEFT JOIN cc_rh_manager_access g ON g.email=lower(m.email)
  WHERE lower(m.email)=$1 AND NOT d.commercial AND
  ((d.rh AND ((m.role='lider' AND m.status='suspended' AND m.activation_pending) OR
  (m.role='colaborador' AND m.status='active' AND g.enabled))) OR
  (d.regional AND NOT d.rh AND m.role='colaborador' AND m.status='active' AND cardinality(d.regional_unit_ids)>0)) LIMIT 1`,
    [normalizeEmail(email)],
  );
  return rows.length > 0;
}
