"use client";
import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { usePrivileges } from "@/src/providers/PrivilegeProvider";
import { useLanguage } from "@/src/providers/LanguageProvider";
import { createTabPathMapper } from "@/src/utils/tabPathMapper";

const normalize = (str: string) => str.replace(/\s+/g, "-").toLowerCase();

/**
 * Keeps a user off a tab page they have no view privilege for. When the tab is
 * not viewable they are sent to the first tab of the same sub-module that is,
 * or to the first other viewable sub-module of the module.
 * Returns true while the page should not render its content.
 */
export function useTabViewGuard(subModulePath: string, tabName: string): boolean {
  const router = useRouter();
  const { privilegeMap, isLoading } = usePrivileges();
  const { translations } = useLanguage();
  const getTabPath = useMemo(() => createTabPathMapper(translations), [translations]);

  const target = useMemo(() => {
    if (isLoading) return { blocked: false, redirectTo: null as string | null };

    const moduleKey = Object.keys(privilegeMap || {}).find((key) =>
      privilegeMap[key]?.subModules?.some((sm: any) => sm.path === subModulePath)
    );
    if (!moduleKey) return { blocked: false, redirectTo: null };

    const moduleData = privilegeMap[moduleKey];
    const modulePath = normalize(moduleKey);
    const subModule = moduleData.subModules.find((sm: any) => sm.path === subModulePath);
    if (!subModule) return { blocked: false, redirectTo: null };
    const currentTab = subModule.tabs?.find((t: any) => t.tab_name === tabName);

    if (currentTab?.privileges?.view === true) return { blocked: false, redirectTo: null };

    const firstViewableTab = subModule.tabs?.find((t: any) => t.privileges?.view === true);
    if (firstViewableTab) {
      return {
        blocked: true,
        redirectTo: `/${modulePath}/${subModulePath}/${getTabPath(firstViewableTab.tab_name)}`,
      };
    }

    const otherSubModule = moduleData.subModules.find(
      (sm: any) => sm.path !== subModulePath && sm.privileges?.view === true
    );
    return {
      blocked: true,
      redirectTo: otherSubModule
        ? `/${modulePath}/${otherSubModule.path}`
        : "/dashboard/user-insights",
    };
  }, [privilegeMap, isLoading, subModulePath, tabName, getTabPath]);

  useEffect(() => {
    if (target.redirectTo) router.replace(target.redirectTo);
  }, [target.redirectTo, router]);

  return target.blocked;
}
