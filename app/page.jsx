import { redirect } from "next/navigation";
import { getPlatformAccess } from "../lib/access";
import { AccessPending } from "../components/AccessPending";
export const dynamic = "force-dynamic";
export default async function Page() {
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
  if (
    (["developer", "admin"].includes(access.role) && access.departments?.commercial) ||
    (access.departments?.commercial && access.departments?.rh)
  )
    redirect("/departamentos");
  if (access.departments?.rh) redirect("/rh");
  if (access.departments?.commercial) redirect("/comercial");
  return <AccessPending state="pending" />;
}
