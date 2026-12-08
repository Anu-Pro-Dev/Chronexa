"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { usePrivileges } from "@/src/providers/PrivilegeProvider";
import { InlineLoading } from "@/src/app/loading";

export default function Page() {
  const router = useRouter();
  const { privilegeMap, isLoading } = usePrivileges();

  useEffect(() => {
    if (isLoading) return;

    const workloadKey = Object.keys(privilegeMap || {}).find(
      (k) => k.toLowerCase() === "workload"
    );
    const workloadModule = workloadKey ? privilegeMap[workloadKey] : null;

    if (!workloadModule || workloadModule.allowed === false) {
      router.replace("/no-access");
      return;
    }

    const subModules = workloadModule.subModules || [];

    const isSubAllowed = (sm: any) =>
      sm.allowed !== false && sm.privileges?.view !== false && sm.hasView !== false;

    const projLocSub = subModules.find(
      (sm: any) => sm.path === "project-location" || sm.sub_module_name?.toLowerCase().includes("project location")
    );
    const userMapSub = subModules.find(
      (sm: any) => sm.path === "user-mapping" || sm.sub_module_name?.toLowerCase().includes("user mapping")
    );
    const costCenterSub = subModules.find(
      (sm: any) =>
        sm.path === "cost-center-location" ||
        sm.path === "cost-code-master" ||
        sm.sub_module_name?.toLowerCase().includes("cost center") ||
        sm.sub_module_name?.toLowerCase().includes("cost code")
    );
    const pcpLocationSub = subModules.find(
      (sm: any) =>
        sm.path === "pcp-location-master" ||
        sm.path === "pcp_location_master" ||
        sm.sub_module_name?.toLowerCase().includes("pcp location")
    );
<<<<<<< HEAD
    const costCenterMappingSub = subModules.find(
      (sm: any) =>
        sm.path === "cost-center-mapping" ||
        sm.path === "cost_center_mapping" ||
        sm.sub_module_name?.toLowerCase().includes("cost center mapping")
=======
    const sparkLocationSub = subModules.find(
      (sm: any) =>
        sm.path === "spark-location" ||
        sm.path === "spark-employee-location" ||
        sm.sub_module_name?.toLowerCase().includes("spark")
    );
    const openLocationSub = subModules.find(
      (sm: any) =>
        sm.path === "open-location" ||
        sm.sub_module_name?.toLowerCase().includes("open location")
>>>>>>> d58253ea9e23ffca0230bc80a1471f2834f405a8
    );

    if (projLocSub && isSubAllowed(projLocSub)) {
      router.replace("/workload/project-location/");
    } else if (userMapSub && isSubAllowed(userMapSub)) {
      router.replace("/workload/user-mapping/");
    } else if (costCenterSub && isSubAllowed(costCenterSub)) {
      router.replace("/workload/cost-center-location/");
    } else if (pcpLocationSub && isSubAllowed(pcpLocationSub)) {
      router.replace("/workload/pcp-location-master/");
<<<<<<< HEAD
    } else if (costCenterMappingSub && isSubAllowed(costCenterMappingSub)) {
      router.replace("/workload/cost-center-mapping/");
=======
    } else if (sparkLocationSub && isSubAllowed(sparkLocationSub)) {
      router.replace("/workload/spark-location/");
    } else if (openLocationSub && isSubAllowed(openLocationSub)) {
      router.replace("/workload/open-location/");
>>>>>>> d58253ea9e23ffca0230bc80a1471f2834f405a8
    } else {
      const firstAllowed = subModules.find(isSubAllowed);
      if (firstAllowed) {
        router.replace(`/workload/${firstAllowed.path}/`);
      } else {
        router.replace("/no-access");
      }
    }
  }, [privilegeMap, isLoading, router]);

  return (
    <div className="flex justify-center items-center min-h-screen">
      <div className="text-center">
        <InlineLoading message="Loading..." />
      </div>
    </div>
  );
}
