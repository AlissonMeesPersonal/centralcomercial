import { redirect } from "next/navigation";
import { getPlatformAccess } from "../../lib/access";
import DepartmentHub from "../../components/DepartmentHub";
import { AccessPending } from "../../components/AccessPending";
export const dynamic="force-dynamic";
export default async function DepartmentsPage(){
 let access;
 try{access=await getPlatformAccess()}catch{return <AccessPending state="unavailable"/>}
 if(!access.signedIn)redirect("/auth/sign-in");
 if(!access.allowed)return <AccessPending state={access.suspended?"suspended":!access.verified?"unverified":access.hasInvitation?"invited":"pending"}/>;
 if(!access.departments?.commercial&&!access.departments?.rh)return <AccessPending state="pending"/>;
 if(!access.departments.commercial)redirect("/rh");
 if(!access.departments.rh)redirect("/comercial");
 return <DepartmentHub canManage={["developer","admin"].includes(access.role)} />;
}