import { auth } from "./auth/server";
import { database } from "./db";
import { validGrants } from "./rh-permissions.mjs";
import { hasWorkspaceTab, validWorkspaceTabs } from "./workspace-tabs.mjs";
import { validLeaderTabs } from "./leader-tabs.mjs";

// Toda autorização é verificada no servidor, usando o email verificado
// do Neon Auth e o cadastro de membros no Neon PostgreSQL.
// O desenvolvedor NÃO é cadastrado como membro da equipe.
export async function getPlatformAccess() {
  const response = await auth.getSession();
  const session = response?.data ?? response;
  const user = session?.user;
  if (!user?.id || !user?.email) {
    return {
      signedIn: false,
      verified: false,
      allowed: false,
      canEdit: false,
      canManage: false,
      role: null,
    };
  }
  const email = String(user.email).trim().toLowerCase();
  if (user.emailVerified !== true || user.banned === true) {
    return {
      signedIn: true,
      verified: false,
      allowed: false,
      canEdit: false,
      canManage: false,
      role: null,
      email,
    };
  }
  const sql = database();
  // Never trust a cached auth identity after the provider marks it unverified or banned.
  const verifiedIdentity = await sql.query(
    'SELECT 1 FROM neon_auth."user" WHERE id::text=$1 AND lower(email)=$2 AND "emailVerified"=true AND banned IS DISTINCT FROM true LIMIT 1',
    [String(user.id), email],
  );
  if (!verifiedIdentity.length)
    return {
      signedIn: true,
      verified: false,
      allowed: false,
      canEdit: false,
      canManage: false,
      role: null,
      email,
    };
  const hidden = await sql.query(
    "SELECT 1 FROM cc_hidden_developers WHERE lower(email)=$1 LIMIT 1",
    [email],
  );
  if (hidden.length) {
    return {
      signedIn: true,
      verified: true,
      allowed: true,
      canEdit: true,
      canManage: true,
      role: "developer",
      email,
      departments: { commercial: true, rh: true, regional: true },
      leaderSupervisor: true,
    };
  }
  const users = await sql.query(
    "SELECT role,status,name,activation_pending,leader_tabs,workspace_tabs FROM cc_team_members WHERE lower(email)=$1 LIMIT 1",
    [email],
  );
  // Only a verified pre-registration with an assigned unit can activate itself.
  // A deliberate suspension clears activation_pending.
  if (
    users[0]?.role === "lider" &&
    users[0].status === "suspended" &&
    users[0].activation_pending
  ) {
    const activated = await sql.query(
      `WITH changed AS (
        UPDATE cc_team_members m SET status='active',activation_pending=false,updated_at=now()
        WHERE lower(m.email)=$1 AND m.role='lider' AND m.status='suspended' AND m.activation_pending
        AND EXISTS (SELECT 1 FROM cc_team_unit_assignments a WHERE lower(a.email)=$1)
        AND EXISTS (SELECT 1 FROM cc_department_access d WHERE lower(d.email)=$1 AND d.rh AND NOT d.commercial)
        RETURNING email
      ), audit AS (
        INSERT INTO cc_team_audit(actor_email,target_email,action,new_value)
        SELECT $1,email,'activate_verified_leader','{"status":"active"}'::jsonb FROM changed RETURNING target_email
      ) SELECT * FROM changed`,
      [email],
    );
    if (activated.length) users[0].status = "active";
  }
  if (users.length && users[0].status === "active") {
    const baseRole = users[0].role;
    const grants = await sql.query(
      "SELECT enabled,permissions FROM cc_rh_manager_access WHERE email=$1",
      [email],
    );
    const [delegated, departments] = await Promise.all([
      sql.query("SELECT 1 FROM cc_leader_supervisors WHERE lower(email)=$1 LIMIT 1", [email]),
      sql.query(
        "SELECT commercial,rh,regional FROM cc_department_access WHERE lower(email)=$1 LIMIT 1",
        [email],
      ),
    ]);
    const isRegional = departments[0]?.regional === true;
    const role = isRegional
      ? "regional"
      : baseRole === "colaborador" && grants[0]?.enabled === true
        ? "rh_admin"
        : baseRole;
    const leaderSupervisor =
      role === "rh_admin" ||
      (!grants.length && !["lider", "regional"].includes(role) && delegated.length > 0);
    // A ausência de registro preserva apenas o acesso comercial legado.
    // Convidados do RH recebem o registro específico ao serem convidados.
    const permissions = departments[0]
      ? { commercial: departments[0].commercial === true, rh: departments[0].rh === true }
      : { commercial: true, rh: leaderSupervisor || role === "admin" };
    return {
      departments:
        role === "regional"
          ? { commercial: false, rh: false, regional: baseRole === "colaborador" }
          : role === "rh_admin"
            ? { commercial: false, rh: permissions.rh, regional: false }
            : { ...permissions, regional: false },
      rhPermissions:
        role === "rh_admin" && validGrants(grants[0].permissions) ? grants[0].permissions : [],
      leaderSupervisor,
      workspaceTabs:
        users[0].workspace_tabs === null
          ? null
          : validWorkspaceTabs(users[0].workspace_tabs)
            ? users[0].workspace_tabs
            : [],
      signedIn: true,
      verified: true,
      allowed: true,
      role,
      leaderTabs:
        role === "lider" && validLeaderTabs(users[0].leader_tabs) ? users[0].leader_tabs : [],
      email,
      name: users[0].name,
      canEdit: ["admin", "gestor"].includes(role),
      canManage: ["admin", "gestor"].includes(role),
    };
  }
  const pending = await sql.query(
    "SELECT role FROM cc_team_invitations WHERE lower(email)=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now() ORDER BY created_at DESC LIMIT 1",
    [email],
  );
  return {
    signedIn: true,
    verified: true,
    allowed: false,
    canEdit: false,
    canManage: false,
    role: null,
    email,
    hasInvitation: pending.length > 0,
    invitationRole: pending[0]?.role || null,
    suspended: users[0]?.status === "suspended",
  };
}
// As rotas comerciais existentes continuam utilizando getAccess e, portanto,
// NÃO aceitam sessões com acesso exclusivo ao RH.
export async function getAccess(feature) {
  const access = await getPlatformAccess();
  const allowed =
    !!access.allowed &&
    !!access.departments?.commercial &&
    (!feature || hasWorkspaceTab(access, feature));
  return {
    ...access,
    allowed,
    canEdit: allowed && access.canEdit,
    canManage: allowed && access.canManage,
  };
}
export async function getRhAccess() {
  const access = await getPlatformAccess();
  return { ...access, allowed: !!access.allowed && !!access.departments?.rh };
}
export async function getEditor(feature) {
  return getAccess(feature);
}
export const canInviteRole = (editorRole, targetRole) => {
  const options = {
    developer: ["admin", "gestor", "lider", "colaborador"],
    admin: ["gestor", "lider", "colaborador"],
    gestor: ["lider", "colaborador"],
  };
  return (options[editorRole] || []).includes(targetRole);
};
