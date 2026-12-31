import { redirect } from "next/navigation";
import "./department-regional.css";
import { getPlatformAccess } from "../../lib/access";
import DepartmentHub from "../../components/DepartmentHub";
import { AccessPending } from "../../components/AccessPending";
export const metadata = { title: "Departamentos", alternates: { canonical: "/departamentos" } };
export const dynamic = "force-dynamic";
export default async function DepartmentsPage() {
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
  if (access.role === "regional" && access.departments?.regional) redirect("/regional");
  if (access.role === "lider" && access.departments?.rh) redirect("/lider");
  if (!access.departments?.commercial && !access.departments?.rh)
    return <AccessPending state="pending" />;
  if (!access.departments.commercial) redirect("/rh");
  const canManage = access.role === "developer";
  if (!access.departments.rh && !canManage) redirect("/comercial");
  return (
    <DepartmentHub
      canManage={canManage}
      canCommercial={!!access.departments.commercial}
      canRh={!!access.departments.rh}
      canRegional={!!access.departments.regional}
    />
  );
}
