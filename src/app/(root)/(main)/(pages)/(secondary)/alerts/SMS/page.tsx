"use client";
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { usePrivileges } from "@/src/providers/PrivilegeProvider";
import PowerHeader from "@/src/components/custom/power-comps/power-header";
import PowerTable from "@/src/components/custom/power-comps/power-table";
import { useLanguage } from "@/src/providers/LanguageProvider";
import { Popover, PopoverContent, PopoverTrigger } from "@/src/components/ui/popover";
import { CalendarIcon } from "@/src/icons/icons";
import { Calendar } from "@/src/components/ui/calendar";
import { format } from "date-fns";
import { Label } from "@/src/components/ui/label";
import { Button } from "@/src/components/ui/button";

export default function Page() {
  const { modules } = useLanguage();
  const router = useRouter();
  const { privilegeMap, isLoading: isPrivilegeLoading } = usePrivileges();

  const alertsKey = Object.keys(privilegeMap || {}).find(
    (key) => key.toLowerCase() === "alerts"
  );
  const alertsModule = alertsKey ? privilegeMap[alertsKey] : null;
  const smsSub = alertsModule?.subModules?.find(
    (s: any) =>
      s.path?.toLowerCase() === "sms" ||
      s.sub_module_name?.toLowerCase() === "sms"
  );
  const canViewAlerts = Boolean(
    alertsModule?.hasView &&
      (smsSub
        ? smsSub.hasView
        : alertsModule?.subModules?.some((s: any) => s.hasView))
  );

  useEffect(() => {
    if (!isPrivilegeLoading && !canViewAlerts) {
      router.replace("/no-access");
    }
  }, [isPrivilegeLoading, canViewAlerts, router]);

  const [Columns, setColumns] = useState([
    { field: "mobile_number", headerName: "Mobile Number" },
    { field: "employee_id", headerName: "Employee ID" },
    { field: "subject" },
    { field: "sms_content", headerName: "Content" },
    { field: "status" },
  ]);

  const [fromDate, setFromDate] = useState<Date | undefined>(undefined);
  const [toDate, setToDate] = useState<Date | undefined>(undefined);
  const [Data, SetData] = useState<any>([]);
  const [CurrentPage, SetCurrentPage] = useState<number>(1);
  const [SortField, SetSortField] = useState<string>("");
  const [SortDirection, SetSortDirection] = useState<string>("asc");
  const [open, on_open_change] = useState<boolean>(false);
  const [selectedRows, setSelectedRows] = useState<any[]>([]);

  const [popoverStates, setPopoverStates] = useState({
    fromDate: false,
    toDate: false,
  });

  const closePopover = (key: string) => {
    setPopoverStates(prev => ({ ...prev, [key]: false }));
  };

  const props = {
    Data,
    SetData,
    open,
    on_open_change,
    Columns,
    SortField,
    CurrentPage,
    SetCurrentPage,
    SetSortField,
    SortDirection,
    SetSortDirection,
    EnableBorders: true,
  };

  return (
    <div className="flex flex-col gap-4">
      <PowerHeader
        props={props}
        selectedRows={selectedRows}
        items={modules?.alerts?.items}
        isExport
        enableExcel
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 md:max-w-[700px]">
        <div>
          <Popover open={popoverStates.fromDate} onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, fromDate: open }))}>
            <PopoverTrigger asChild>
              <Button size={"lg"} variant={"outline"}
                className="w-full bg-accent px-4 flex justify-between border-grey"
              >
                <p>
                  <Label className="font-normal text-secondary">
                    From Date :
                  </Label>
                  <span className="px-1 text-sm text-text-primary"> {fromDate ? format(fromDate, "dd/MM/yy") : "Choose date"}</span>
                </p>
                <CalendarIcon />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={fromDate}
                onSelect={(date) => {
                  setFromDate(date);
                  closePopover('fromDate');
                }}
              />
            </PopoverContent>
          </Popover>
        </div>
        <div>
          <Popover open={popoverStates.toDate} onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, toDate: open }))}>
          <PopoverTrigger asChild>
              <Button size={"lg"} variant={"outline"}
                className="w-full bg-accent px-4 flex justify-between border-grey"
              >
                <p>
                  <Label className="font-normal text-secondary">
                    To Date :
                  </Label>
                  <span className="px-1 text-sm text-text-primary"> {toDate ? format(toDate, "dd/MM/yy") : "Choose date"}</span>
                </p>
                <CalendarIcon />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar 
                mode="single" 
                selected={toDate} 
                onSelect={(date) => {
                  setToDate(date);
                  closePopover('toDate');
                }}
              />
            </PopoverContent>
          </Popover>
        </div>
      </div>
      <PowerTable 
        props={props}
        api={"/alerts/sms"}
        onRowSelection={setSelectedRows}
        customColDef={{
          flex: 0,
        }}
      />
    </div>
  );
}
