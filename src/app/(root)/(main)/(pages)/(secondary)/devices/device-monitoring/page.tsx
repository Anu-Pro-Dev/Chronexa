"use client";
import PowerHeader from "@/src/components/custom/power-comps/power-header";
import DeviceMonitoringPage from "@/src/components/custom/modules/devices/DeviceMonitoringPage";
import { useLanguage } from "@/src/providers/LanguageProvider";

export default function Page() {
  const { modules } = useLanguage();
  return (
    <div className="flex flex-col gap-4">
      <PowerHeader disableAdd disableDelete disableSearch items={modules?.devices.items} />
      <DeviceMonitoringPage />
    </div>
  );
}
