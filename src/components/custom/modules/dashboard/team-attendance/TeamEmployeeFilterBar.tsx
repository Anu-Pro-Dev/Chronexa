"use client";
import React, { useEffect, useMemo, useState } from "react";
import { useAuthGuard } from "@/src/hooks/useAuthGuard";
import { useLanguage } from "@/src/providers/LanguageProvider";
import { getTeamReportAttendance } from "@/src/lib/dashboardApiHandler";
import { useFetchAllEntity } from "@/src/hooks/useFetchAllEntity";
import { useDebounce } from "@/src/hooks/useDebounce";
import {
  useDashboardStore,
  type TeamEmployeeFilter,
} from "@/src/store/useDashboardStore";
import { Button } from "@/src/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/src/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/src/components/ui/command";
import { Check, ChevronDown, Users, X } from "lucide-react";
import { cn } from "@/src/lib/utils";

function toLocalDateStr(d: Date): string {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

export default function TeamEmployeeFilterBar() {
  const { employeeId } = useAuthGuard();
  const { language, translations } = useLanguage();
  const t = translations?.modules?.dashboard || {};

  const selectedTeamEmployee = useDashboardStore((s) => s.selectedTeamEmployee);
  const setSelectedTeamEmployee = useDashboardStore((s) => s.setSelectedTeamEmployee);

  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearch = useDebounce(searchTerm, 300);

  const [teamMembers, setTeamMembers] = useState<TeamEmployeeFilter[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(false);
  const [teamFetched, setTeamFetched] = useState(false);

  const yesterdayStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return toLocalDateStr(d);
  }, []);

  useEffect(() => {
    if (!employeeId) return;
    let cancelled = false;
    (async () => {
      setLoadingTeam(true);
      try {
        const res = await getTeamReportAttendance({
          manager_id: employeeId,
          from_date: yesterdayStr,
          to_date: yesterdayStr,
          limit: 1000,
          offset: 0,
        });
        const rows: any[] = Array.isArray(res?.data) ? res.data : [];
        const uniqueMap = new Map<number, TeamEmployeeFilter>();
        rows.forEach((r) => {
          const id = Number(r?.EmployeeID);
          if (!id) return;
          if (!uniqueMap.has(id)) {
            uniqueMap.set(id, {
              employee_id: id,
              emp_no: r?.EmployeeNo ? String(r.EmployeeNo) : undefined,
              name: String(r?.Name || `Employee #${id}`).trim(),
            });
          }
        });
        if (!cancelled) {
          setTeamMembers(
            Array.from(uniqueMap.values()).sort((a, b) => a.name.localeCompare(b.name))
          );
          setTeamFetched(true);
        }
      } catch (err) {
        console.error("Failed to fetch team employees for filter:", err);
        if (!cancelled) {
          setTeamMembers([]);
          setTeamFetched(true);
        }
      } finally {
        if (!cancelled) setLoadingTeam(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [employeeId, yesterdayStr]);

  // Fallback for admin accounts with no direct report rows in team report
  const shouldUseFallback = teamFetched && teamMembers.length === 0;
  const { data: fallbackEmpData, isLoading: loadingFallback } = useFetchAllEntity("employee", {
    enabled: shouldUseFallback,
    searchParams: {
      limit: "25",
      offset: "1",
      ...(debouncedSearch && { search: debouncedSearch }),
    },
  });

  const options: TeamEmployeeFilter[] = useMemo(() => {
    if (teamMembers.length > 0) {
      if (!searchTerm.trim()) return teamMembers;
      const q = searchTerm.toLowerCase();
      return teamMembers.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          (m.emp_no && m.emp_no.toLowerCase().includes(q)) ||
          String(m.employee_id).includes(q)
      );
    }

    const rows = Array.isArray(fallbackEmpData?.data) ? fallbackEmpData.data : [];
    return rows
      .filter((emp: any) => Boolean(emp?.employee_id))
      .map((emp: any) => ({
        employee_id: Number(emp.employee_id),
        emp_no: emp.emp_no ? String(emp.emp_no) : undefined,
        name:
          (language === "ar"
            ? emp.firstname_arb || emp.firstname_eng || emp.employee_name
            : emp.firstname_eng || emp.firstname_arb || emp.employee_name) ||
          `Employee #${emp.employee_id}`,
      }));
  }, [teamMembers, searchTerm, fallbackEmpData, language]);

  const formatLabel = (emp: TeamEmployeeFilter) =>
    emp.emp_no ? `${emp.emp_no} - ${emp.name}` : emp.name;

  return (
    <div className="bg-accent rounded-[10px] shadow-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <Users className="w-4 h-4" />
        </div>
        <div>
          <p className="text-sm font-semibold text-text-primary">
            {t?.team_scope_filter || "Team Filter"}
          </p>
          <p className="text-xs text-text-secondary">
            {selectedTeamEmployee
              ? `Showing dashboard metrics for ${formatLabel(selectedTeamEmployee)}`
              : "Showing metrics for your entire team"}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              role="combobox"
              aria-expanded={open}
              className={cn(
                "h-9 min-w-[240px] max-w-[320px] rounded-full border border-border-grey bg-background px-3.5 text-sm font-normal text-text-primary justify-between",
                !selectedTeamEmployee && "text-text-secondary"
              )}
            >
              <span className="truncate">
                {selectedTeamEmployee
                  ? formatLabel(selectedTeamEmployee)
                  : t?.all_team_employees || "All Team Employees"}
              </span>
              <ChevronDown className="ml-2 h-4 w-4 text-text-secondary shrink-0" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[300px] p-0 border-none shadow-dropdown bg-accent z-[100]" align="end">
            <Command shouldFilter={false}>
              <CommandInput
                value={searchTerm}
                onValueChange={setSearchTerm}
                placeholder="Search employee name or ID..."
                className="border-none"
              />
              <CommandList className="max-h-64 overflow-y-auto">
                <CommandEmpty className="p-4 text-xs text-center text-text-secondary">
                  {loadingTeam || loadingFallback ? "Loading employees..." : "No employees found."}
                </CommandEmpty>
                <CommandGroup>
                  <CommandItem
                    value="__all_team__"
                    onSelect={() => {
                      setSelectedTeamEmployee(null);
                      setOpen(false);
                    }}
                    className="cursor-pointer flex items-center gap-2 py-2 px-3"
                  >
                    <Check
                      className={cn(
                        "h-4 w-4 text-primary shrink-0",
                        !selectedTeamEmployee ? "opacity-100" : "opacity-0"
                      )}
                    />
                    <span className="font-medium text-sm">
                      {t?.all_team_employees || "All Team Employees"}
                    </span>
                  </CommandItem>
                  {options.map((emp) => {
                    const isSelected = selectedTeamEmployee?.employee_id === emp.employee_id;
                    return (
                      <CommandItem
                        key={emp.employee_id}
                        value={String(emp.employee_id)}
                        onSelect={() => {
                          setSelectedTeamEmployee(emp);
                          setOpen(false);
                        }}
                        className="cursor-pointer flex items-center gap-2 py-2 px-3"
                      >
                        <Check
                          className={cn(
                            "h-4 w-4 text-primary shrink-0",
                            isSelected ? "opacity-100" : "opacity-0"
                          )}
                        />
                        <span className="truncate text-sm">{formatLabel(emp)}</span>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        {selectedTeamEmployee && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSelectedTeamEmployee(null)}
            className="h-9 rounded-full px-3 text-xs font-semibold border-border-grey text-text-secondary hover:text-text-primary flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            Clear
          </Button>
        )}
      </div>
    </div>
  );
}
