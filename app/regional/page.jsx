import { redirect } from "next/navigation";
import { getPlatformAccess } from "../../lib/access";
import { managesUtilities } from "../../lib/regional-permissions.mjs";
import { AccessPending } from "../../components/AccessPending";
import RhShell from "../../components/RhShell";
import RhUtilityReadings from "../../components/RhUtilityReadings";
import "./regional.css";

export const metadata = { title: "Coordenação Regional", alternates: { canonical: "/regional" } };
export const dynamic = "force-dynamic";
export default async function RegionalPage() {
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
  if (!(
    access.role === "developer" ||
    (access.role === "regional" && access.departments?.regional)
  ))
    redirect("/");
  return (
    <RhShell
      email={access.email}
      name={access.name || "Coordenação Regional"}
      canSwitch={access.role === "developer"}
      title="Coordenação Regional"
      subtitle="Velora One • Gestão operacional"
    >
      <div className="regional-workspace">
        <header className="regional-heading">
          <div>
            <h1>Controle de água e energia</h1>
            <p>Gerencie medidores, consumo e evidências das unidades autorizadas.</p>
          </div>
        </header>
        {managesUtilities(access) ? (
          <RhUtilityReadings supervisor />
        ) : (
          <p className="panel" style={{ padding: 24 }}>
            Nenhuma ferramenta liberada. Aguarde a administração liberar o controle de água e
            energia.
          </p>
        )}
      </div>
    </RhShell>
  );
}
