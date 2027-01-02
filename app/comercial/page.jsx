import { redirect } from "next/navigation";
import { getPlatformAccess } from "../../lib/access";
import { grantedWorkspaceTabs } from "../../lib/workspace-tabs.mjs";
import CentralComercialApp from "../../components/CentralComercialApp";
import { AccessPending } from "../../components/AccessPending";
export const metadata = { title: "Gestão Comercial", alternates: { canonical: "/comercial" } };
export const dynamic = "force-dynamic";
export default async function ComercialPage() {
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
  if (!access.departments?.commercial) redirect(access.departments?.rh ? "/rh" : "/");
  return (
    <CentralComercialApp
      initialTabs={grantedWorkspaceTabs(access).filter((k) => k.startsWith("com_"))}
      accessRole={access.role}
      userEmail={access.email}
      leaderSupervisor={!!access.leaderSupervisor}
    />
  );
}
