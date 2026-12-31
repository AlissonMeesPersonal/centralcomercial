import { redirect } from "next/navigation";
import "./leader-workspace.css";
import { getPlatformAccess } from "../../lib/access";
import { AccessPending } from "../../components/AccessPending";
import RhShell from "../../components/RhShell";
import LeaderWorkspace from "../../components/LeaderWorkspace";
import { utilityRole } from "../../lib/regional-permissions.mjs";
export const metadata = { title: "Gestão de Unidades", alternates: { canonical: "/lider" } };
export const dynamic = "force-dynamic";
export default async function UnitLeaderPage() {
  let access;
  try {
    access = await getPlatformAccess();
  } catch {
    return <AccessPending state="unavailable" />;
  }
  if (!access.signedIn) redirect("/auth/sign-in");
  if (!access.allowed)
    return (
      <AccessPending
        state={
          access.suspended
            ? "suspended"
            : !access.verified
              ? "unverified"
              : access.hasInvitation
                ? "invited"
                : "pending"
        }
      />
    );
  if (!access.departments?.rh || !["lider", "admin", "developer"].includes(access.role))
    redirect(access.departments?.commercial ? "/comercial" : "/");
  return (
    <RhShell
      email={access.email}
      name={access.name || "Liderança"}
      canSwitch={access.role !== "lider" && !!access.departments?.commercial}
      title="Gestão da Unidade"
      subtitle="Velora One • Operações"
    >
      <LeaderWorkspace leaderName={access.name || ""} canUtilities={!!utilityRole(access)} />
    </RhShell>
  );
}
