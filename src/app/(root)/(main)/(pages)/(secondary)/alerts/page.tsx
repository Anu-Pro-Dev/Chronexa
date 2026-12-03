"use client";

import { useEffect } from "react";
import { useLanguage } from "@/src/providers/LanguageProvider";
import { usePrivileges } from "@/src/providers/PrivilegeProvider";
import { redirect, useRouter } from "next/navigation";

export default function Page() {
  const { modules } = useLanguage();
  const router = useRouter();
  const { privilegeMap, isLoading: isPrivilegeLoading } = usePrivileges();

  const alertsKey = Object.keys(privilegeMap || {}).find(
    (key) => key.toLowerCase() === "alerts"
  );
  const alertsModule = alertsKey ? privilegeMap[alertsKey] : null;
  const hasAlertsAccess = Boolean(
    alertsModule?.hasView &&
      alertsModule?.subModules?.some((sub: any) => sub.hasView)
  );

  useEffect(() => {
    if (isPrivilegeLoading) return;
    if (!hasAlertsAccess) {
      router.replace("/no-access");
    }
  }, [isPrivilegeLoading, hasAlertsAccess, router]);

  if (isPrivilegeLoading || !hasAlertsAccess) return null;

  return redirect(modules?.alerts.items[0].path);
}
