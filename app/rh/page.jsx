import { redirect } from "next/navigation";
import { getPlatformAccess } from "../../lib/access";
import { RH_KEYS, hasRhPermission } from "../../lib/rh-permissions.mjs";
import LeaderManagement from "../../components/LeaderManagement";
import RhShell from "../../components/RhShell";
import { AccessPending } from "../../components/AccessPending";
export const metadata = { title: "Gestão de RH", alternates: { canonical: "/rh" } };
export const dynamic = "force-dynamic";
export default async function RhPage() {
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
  if (access.role === "lider" && access.departments?.rh) redirect("/lider");
  if (!access.departments?.rh) redirect(access.departments?.commercial ? "/comercial" : "/");
  return (
    <RhShell
      email={access.email}
      name={access.name || "Equipe RH"}
      canSwitch={!!access.departments?.commercial}
    >
      <LeaderManagement
        accessRole={access.role}
        initialPermissions={RH_KEYS.filter((key) => hasRhPermission(access, key))}
      />
    </RhShell>
  );
}
