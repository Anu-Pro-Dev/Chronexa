"use client";
import PowerHeader from "@/src/components/custom/power-comps/power-header";
import AuditLogPage from "@/src/components/custom/modules/settings/AuditLogPage";
import { useLanguage } from "@/src/providers/LanguageProvider";

export default function Page() {
  const { modules } = useLanguage();
  return (
    <div className="flex flex-col gap-4">
      <PowerHeader disableAdd disableDelete disableSearch items={modules?.settings.items} />
      <AuditLogPage />
    </div>
  );
}
