"use client";
import { useState, useEffect, useCallback, useRef, createContext, useContext } from "react";
import { useDashboardStore } from "@/src/store/useDashboardStore";
import { useSelectedDate } from "@/src/store/useSelectedDate";
import { useAuthGuard } from "@/src/hooks/useAuthGuard";
import { getReportAttendance } from "@/src/lib/dashboardApiHandler";

interface TeamAttendanceDetails {
  [key: string]: any;
}

interface TeamDashboardData {
  teamAttendanceDetails: TeamAttendanceDetails | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

const TeamAttendanceDataContext = createContext<TeamDashboardData | undefined>(undefined);

export const useTeamAttendanceData = () => {
  const context = useContext(TeamAttendanceDataContext);
  if (!context) throw new Error("useTeamAttendanceData must be used within TeamAttendanceDataProvider");
  return context;
};

const pad = (n: number) => (n < 10 ? `0${n}` : n);
const formatLocalDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const formatHHMM = (val?: string | null): string => {
  if (!val) return "0:00";
  const parts = String(val).split(":");
  if (parts.length >= 2) {
    return `${Number(parts[0]) || 0}:${pad(Number(parts[1]) || 0)}`;
  }
  return "0:00";
};

interface ProviderProps {
  children: React.ReactNode;
}

export const TeamAttendanceDataProvider = ({ children }: ProviderProps) => {
  const { userInfo, userRole } = useAuthGuard();
  const selectedDate = useSelectedDate((s) => s.date);

  const setRole = useDashboardStore((s) => s.setRole);
  const fetchTeamAttendance = useDashboardStore((s) => s.fetchTeamAttendance);
  const teamAttendanceCache = useDashboardStore((s) => s.teamAttendanceCache);
  const loadingTeamAttendance = useDashboardStore((s) => s.loadingTeamAttendance);
  const errorTeamDashboard = useDashboardStore((s) => s.errorTeamDashboard);
  const selectedTeamEmployee = useDashboardStore((s) => s.selectedTeamEmployee);

  const [teamAttendanceDetails, setTeamAttendanceDetails] = useState<TeamAttendanceDetails | null>(null);
  const [empOverrideLoading, setEmpOverrideLoading] = useState(false);
  const mountedRef = useRef(false);
  const didInit = useRef(false);
  const prevKeyRef = useRef<string>("");

  useEffect(() => {
    if (!userInfo) return;

    mountedRef.current = true;

    if (!didInit.current) {
      didInit.current = true;
      const roleId = userInfo.roleId ?? userInfo.role_id ?? (userRole ? Number(userRole) : null);
      if (roleId) {
        setRole(roleId);
      }
    }

    return () => {
      mountedRef.current = false;
    };
  }, [userInfo, userRole, setRole]);

  const getCacheKey = useCallback(() => {
    const formattedDate = formatLocalDate(selectedDate);
    const base = `date-${formattedDate}`;
    return selectedTeamEmployee ? `${base}_emp-${selectedTeamEmployee.employee_id}` : base;
  }, [selectedDate, selectedTeamEmployee]);

  useEffect(() => {
    if (!mountedRef.current) return;

    const cacheKey = getCacheKey();
    const cachedData = teamAttendanceCache[cacheKey];
    const apiData = Array.isArray(cachedData) ? cachedData[0] : cachedData;

    // If an employee filter is active and backend didn't filter (WorkForce > 1 or missing),
    // compute single-employee overview directly from /report/attendance for that date.
    if (selectedTeamEmployee && (!apiData || Number(apiData.WorkForce) > 1)) {
      let cancelled = false;
      const formattedDate = formatLocalDate(selectedDate);
      setEmpOverrideLoading(true);
      (async () => {
        try {
          const res = await getReportAttendance({
            employee_ids: selectedTeamEmployee.employee_id,
            from_date: formattedDate,
            to_date: formattedDate,
            limit: 10,
            offset: 0,
          });
          const rec = Array.isArray(res?.data) ? res.data[0] : null;
          if (!cancelled) {
            if (rec) {
              const hasIn = Boolean(rec.PunchIn && String(rec.PunchIn).trim() !== "");
              const hasOut = Boolean(rec.PunchOut && String(rec.PunchOut).trim() !== "");
              const mp = String(rec.MissedPunch ?? "");
              const isMissedIn = /missed\s*in/i.test(mp);
              const isMissedOut = /missed\s*out/i.test(mp);
              const isAbsentFlag = String(rec.AttendanceStatus ?? "") === "❌" || /absent/i.test(String(rec.IsAbsent ?? ""));
              const isLeave = Boolean(rec.IsAbsent && !/absent/i.test(String(rec.IsAbsent)));
              setTeamAttendanceDetails({
                CheckInCount: hasIn ? 1 : 0,
                CheckOutCount: hasOut ? 1 : 0,
                MissedCheckIn: isMissedIn ? 1 : 0,
                MissedCheckOut: isMissedOut ? 1 : 0,
                MissingHours: formatHHMM(rec.DailyMissedHrs),
                Overtime: formatHHMM(rec.DailyExtraWork),
                Workforce: 1,
                ProjectManagers: 0,
                ApprovedLeaves: isLeave ? 1 : 0,
                AbsentCount: isAbsentFlag && !isLeave ? 1 : 0,
                TotalMissedIn: isMissedIn ? 1 : 0,
                TotalMissedOut: isMissedOut ? 1 : 0,
                MonthlyLate: /[1-9]/.test(String(rec.LateMinutes ?? "")) ? 1 : 0,
                MonthlyEarly: /[1-9]/.test(String(rec.EarlyOutMinutes ?? "")) ? 1 : 0,
              });
            } else {
              setTeamAttendanceDetails({
                CheckInCount: 0,
                CheckOutCount: 0,
                MissedCheckIn: 0,
                MissedCheckOut: 0,
                MissingHours: "0:00",
                Overtime: "0:00",
                Workforce: 1,
                ProjectManagers: 0,
                ApprovedLeaves: 0,
                AbsentCount: 0,
                TotalMissedIn: 0,
                TotalMissedOut: 0,
                MonthlyLate: 0,
                MonthlyEarly: 0,
              });
            }
          }
        } catch (err) {
          console.error("Failed to fetch employee overview override:", err);
        } finally {
          if (!cancelled) setEmpOverrideLoading(false);
        }
      })();
      return () => {
        cancelled = true;
      };
    }

    if (apiData) {
      setTeamAttendanceDetails({
        CheckInCount: apiData.CheckedIn || 0,
        CheckOutCount: apiData.CheckedOut || 0,
        MissedCheckIn: apiData.MissedCheckIn || 0,
        MissedCheckOut: apiData.MissedCheckOut || 0,
        MissingHours: apiData.MissedHrs || "0:00",
        Overtime: apiData.OvertimeHrs || "0:00",
        Workforce: apiData.WorkForce || 0,
        ProjectManagers: apiData.ProjectManagers || 0,
        ApprovedLeaves: apiData.ApprovedLeaves ?? 0,
        AbsentCount: apiData.AbsentCount || 0,
        TotalMissedIn: apiData.MissedCheckIn || 0,
        TotalMissedOut: apiData.MissedCheckOut || 0,
        MonthlyLate: apiData.MonthlyLate || 0,
        MonthlyEarly: apiData.MonthlyEarly || 0,
      });
    } else {
      setTeamAttendanceDetails(null);
    }
  }, [teamAttendanceCache, selectedDate, selectedTeamEmployee, getCacheKey]);

  useEffect(() => {
    if (!didInit.current || !mountedRef.current) return;

    const cacheKey = getCacheKey();
    if (prevKeyRef.current === cacheKey) return;
    prevKeyRef.current = cacheKey;

    const formattedDate = formatLocalDate(selectedDate);
    const month = selectedDate.getMonth() + 1;
    const year = selectedDate.getFullYear();

    fetchTeamAttendance(formattedDate, month, year, selectedTeamEmployee?.employee_id);
  }, [selectedDate, selectedTeamEmployee, fetchTeamAttendance, getCacheKey]);

  const refetch = useCallback(async () => {
    if (!mountedRef.current) return;

    const formattedDate = formatLocalDate(selectedDate);
    const month = selectedDate.getMonth() + 1;
    const year = selectedDate.getFullYear();

    await fetchTeamAttendance(formattedDate, month, year, selectedTeamEmployee?.employee_id);
  }, [selectedDate, selectedTeamEmployee, fetchTeamAttendance]);

  return (
    <TeamAttendanceDataContext.Provider
      value={{
        teamAttendanceDetails,
        loading: loadingTeamAttendance || empOverrideLoading,
        error: errorTeamDashboard,
        refetch,
      }}
    >
      {children}
    </TeamAttendanceDataContext.Provider>
  );
};
