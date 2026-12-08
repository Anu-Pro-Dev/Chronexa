"use client";
import React, { useState, useMemo, useEffect } from "react";
import { useLanguage } from "@/src/providers/LanguageProvider";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/src/components/ui/chart";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/src/components/ui/select";
import { Calendar1Icon } from "@/src/icons/icons";
import { useDashboardStore } from "@/src/store/useDashboardStore";
import { getReportAttendance } from "@/src/lib/dashboardApiHandler";
import { ExportButton } from "../export/ExportButton";
import type { ExportColumn } from "../export/DashboardExcelExporter";
import TeamDiscrepancyDetailModal, {
  type TeamDiscrepancyFilter,
} from "./TeamDiscrepancyDetailModal";
import { BarChart3, PieChart as PieChartIcon } from "lucide-react";

interface ViolationAnalytic {
  ViolationMnth: number;
  LeaveYear: number;
  LateCnt: number;
  EarlyCnt: number;
  MissedIn: number;
  MissedOut: number;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function nonZeroTime(v?: string | null): boolean {
  if (!v) return false;
  return /[1-9]/.test(String(v));
}

function ViolationsCard() {
  const { dir, translations } = useLanguage();
  const t = translations?.modules?.dashboard || {};
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [chartType, setChartType] = useState<"column" | "pie">("column");
  const [hoveredSlice, setHoveredSlice] = useState<number | null>(null);
  const [drillDown, setDrillDown] = useState<{
    filter: TeamDiscrepancyFilter;
    label: string;
    color: string;
    count: number;
    monthIndex?: number | null;
  } | null>(null);

  const fetchTeamViolations = useDashboardStore((s) => s.fetchTeamViolationAnalyticsForYear);
  const teamViolationAnalyticsCache = useDashboardStore((s) => s.teamViolationAnalyticsCache);
  const selectedTeamEmployee = useDashboardStore((s) => s.selectedTeamEmployee);

  // Client-side employee report records fallback when filtering by a specific employee
  const [empReportRecords, setEmpReportRecords] = useState<any[] | null>(null);

  const cacheKey = selectedTeamEmployee
    ? `${selectedYear}_emp-${selectedTeamEmployee.employee_id}`
    : String(selectedYear);

  useEffect(() => {
    if (!teamViolationAnalyticsCache[cacheKey]) {
      fetchTeamViolations(selectedYear, selectedTeamEmployee?.employee_id);
    }
  }, [selectedYear, selectedTeamEmployee, cacheKey, teamViolationAnalyticsCache, fetchTeamViolations]);

  useEffect(() => {
    if (!selectedTeamEmployee) {
      setEmpReportRecords(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await getReportAttendance({
          employee_ids: selectedTeamEmployee.employee_id,
          from_date: `${selectedYear}-01-01`,
          to_date: `${selectedYear}-12-31`,
          limit: 500,
          offset: 0,
        });
        if (!cancelled) {
          setEmpReportRecords(Array.isArray(res?.data) ? res.data : []);
        }
      } catch (err) {
        console.error("Failed to fetch employee discrepancies:", err);
        if (!cancelled) setEmpReportRecords([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedTeamEmployee, selectedYear]);

  const violationsData: ViolationAnalytic[] = teamViolationAnalyticsCache[cacheKey] || [];
  const teamBaselineData: ViolationAnalytic[] = teamViolationAnalyticsCache[String(selectedYear)] || [];

  const formatValue = (value: any): number => {
    if (value === null || value === undefined) return 0;
    return typeof value === "string" ? parseInt(value) || 0 : Number(value) || 0;
  };

  const monthTranslationsMap: Record<string, string> = {
    January: translations.january || "January",
    February: translations.february || "February",
    March: translations.march || "March",
    April: translations.april || "April",
    May: translations.may || "May",
    June: translations.june || "June",
    July: translations.july || "July",
    August: translations.august || "August",
    September: translations.september || "September",
    October: translations.october || "October",
    November: translations.november || "November",
    December: translations.december || "December",
  };

  const chartData = useMemo(() => {
    const monthDataMap = new Map<
      number,
      { missedin: number; missedout: number; latein: number; earlyout: number }
    >();

    // Check if backend actually filtered by employee or returned identical team totals
    const backendAppearsFiltered =
      !selectedTeamEmployee ||
      (violationsData.length > 0 &&
        JSON.stringify(violationsData) !== JSON.stringify(teamBaselineData));

    if (selectedTeamEmployee && !backendAppearsFiltered && empReportRecords) {
      empReportRecords.forEach((rec) => {
        if (!rec?.WorkDate) return;
        const m = new Date(rec.WorkDate).getMonth() + 1;
        const curr = monthDataMap.get(m) || { missedin: 0, missedout: 0, latein: 0, earlyout: 0 };
        const mp = String(rec?.MissedPunch ?? "");
        if (/missed\s*in/i.test(mp)) curr.missedin += 1;
        if (/missed\s*out/i.test(mp)) curr.missedout += 1;
        if (nonZeroTime(rec?.LateMinutes)) curr.latein += 1;
        if (nonZeroTime(rec?.EarlyOutMinutes)) curr.earlyout += 1;
        monthDataMap.set(m, curr);
      });
    } else {
      violationsData.forEach((item: ViolationAnalytic) => {
        monthDataMap.set(item.ViolationMnth, {
          missedin: formatValue(item.MissedIn),
          missedout: formatValue(item.MissedOut),
          latein: formatValue(item.LateCnt),
          earlyout: formatValue(item.EarlyCnt),
        });
      });
    }

    return MONTHS.map((month, index) => {
      const mData = monthDataMap.get(index + 1);
      const missedin = mData?.missedin || 0;
      const missedout = mData?.missedout || 0;
      const latein = mData?.latein || 0;
      const earlyout = mData?.earlyout || 0;
      return {
        month,
        monthIndex: index,
        shortMonth: (monthTranslationsMap[month] || month).slice(0, 3),
        missedin,
        missedout,
        latein,
        earlyout,
        total: missedin + missedout + latein + earlyout,
      };
    });
  }, [violationsData, teamBaselineData, selectedTeamEmployee, empReportRecords]);

  const chartConfig = {
    missedin: { label: t?.missed_in || "Missed In", color: "#0078D4" },
    missedout: { label: t?.missed_out || "Missed Out", color: "#1E9090" },
    latein: { label: t?.late_in || "Late In", color: "#FF6347" },
    earlyout: { label: t?.early_out || "Early Out", color: "#FFBF00" },
  } satisfies ChartConfig;

  const categoryTotals = useMemo(() => {
    const sums = chartData.reduce(
      (acc, d) => {
        acc.missedin += d.missedin;
        acc.missedout += d.missedout;
        acc.latein += d.latein;
        acc.earlyout += d.earlyout;
        return acc;
      },
      { missedin: 0, missedout: 0, latein: 0, earlyout: 0 }
    );
    const grandTotal = sums.missedin + sums.missedout + sums.latein + sums.earlyout;

    return {
      grandTotal,
      categories: [
        {
          key: "missedin" as TeamDiscrepancyFilter,
          label: chartConfig.missedin.label,
          value: sums.missedin,
          color: chartConfig.missedin.color,
          pct: grandTotal > 0 ? Math.round((sums.missedin / grandTotal) * 100) : 0,
        },
        {
          key: "missedout" as TeamDiscrepancyFilter,
          label: chartConfig.missedout.label,
          value: sums.missedout,
          color: chartConfig.missedout.color,
          pct: grandTotal > 0 ? Math.round((sums.missedout / grandTotal) * 100) : 0,
        },
        {
          key: "latein" as TeamDiscrepancyFilter,
          label: chartConfig.latein.label,
          value: sums.latein,
          color: chartConfig.latein.color,
          pct: grandTotal > 0 ? Math.round((sums.latein / grandTotal) * 100) : 0,
        },
        {
          key: "earlyout" as TeamDiscrepancyFilter,
          label: chartConfig.earlyout.label,
          value: sums.earlyout,
          color: chartConfig.earlyout.color,
          pct: grandTotal > 0 ? Math.round((sums.earlyout / grandTotal) * 100) : 0,
        },
      ],
    };
  }, [chartData]);

  const pieData = useMemo(() => {
    const nonZero = categoryTotals.categories.filter((c) => c.value > 0);
    return nonZero.length > 0
      ? nonZero
      : [{ key: "missedin" as TeamDiscrepancyFilter, label: "No Data", value: 1, color: "#e5e7eb", pct: 0 }];
  }, [categoryTotals]);

  const localizedChartData = dir === "rtl" ? [...chartData].reverse() : chartData;

  const years = useMemo(() => {
    const START_YEAR = 2025;
    const count = Math.max(currentYear - START_YEAR + 1, 1);
    return Array.from({ length: count }, (_, i) => currentYear - i);
  }, [currentYear]);

  const handleYearChange = (year: string) => {
    const newYear = Number(year);
    setSelectedYear(newYear);
    if (!teamViolationAnalyticsCache[selectedTeamEmployee ? `${newYear}_emp-${selectedTeamEmployee.employee_id}` : String(newYear)]) {
      fetchTeamViolations(newYear, selectedTeamEmployee?.employee_id);
    }
  };

  const openCategoryDrillDown = (
    filter: TeamDiscrepancyFilter,
    monthIndex?: number | null
  ) => {
    const cat = categoryTotals.categories.find((c) => c.key === filter);
    if (!cat) return;
    setDrillDown({
      filter,
      label: cat.label,
      color: cat.color,
      count: cat.value,
      monthIndex: monthIndex ?? null,
    });
  };

  const exportColumns: ExportColumn[] = [
    { header: "Month", key: "month", width: 15 },
    { header: chartConfig.missedin.label, key: "missedin", width: 14 },
    { header: chartConfig.missedout.label, key: "missedout", width: 14 },
    { header: chartConfig.latein.label, key: "latein", width: 14 },
    { header: chartConfig.earlyout.label, key: "earlyout", width: 14 },
    { header: "Total", key: "total", width: 12 },
  ];

  const exportData = chartData.map((d) => ({
    month: d.month,
    missedin: d.missedin,
    missedout: d.missedout,
    latein: d.latein,
    earlyout: d.earlyout,
    total: d.total,
  }));

  return (
    <div className="bg-accent rounded-[10px] shadow-card p-4 flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2">
          <h5 className="text-lg text-text-primary font-bold">
            {t?.discerpencies || "Discrepancies"}
          </h5>
          <ExportButton
            data={exportData}
            columns={exportColumns}
            meta={{
              title: `Discrepancies Summary (${selectedYear})`,
              filters: {
                Year: String(selectedYear),
                ...(selectedTeamEmployee ? { Employee: selectedTeamEmployee.name } : {}),
              },
            }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Chart View Switcher: Column vs Pie */}
          <div className="inline-flex items-center rounded-lg border border-border-accent bg-background p-0.5">
            <button
              type="button"
              onClick={() => setChartType("column")}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                chartType === "column"
                  ? "bg-primary text-white"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              Column
            </button>
            <button
              type="button"
              onClick={() => setChartType("pie")}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                chartType === "pie"
                  ? "bg-primary text-white"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              <PieChartIcon className="w-3.5 h-3.5" />
              Pie
            </button>
          </div>

          <Select value={selectedYear.toString()} onValueChange={handleYearChange}>
            <SelectTrigger className="w-auto h-9 border pl-3 border-border-accent shadow-button rounded-lg text-text-secondary font-semibold text-sm flex gap-2">
              <Calendar1Icon width="14" height="16" />
              <SelectValue placeholder={translations?.select_year || "Select Year"}>
                {selectedYear}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-accent rounded-md shadow-dropdown">
              {years.map((year) => (
                <SelectItem
                  key={year}
                  value={year.toString()}
                  className="text-text-primary bg-accent"
                >
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Category Summary Cards (Readable labels + counts + click to view affected records) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 px-1">
        {categoryTotals.categories.map((cat) => (
          <button
            key={cat.key}
            type="button"
            onClick={() => openCategoryDrillDown(cat.key)}
            className="bg-background rounded-[8px] p-3 flex items-center justify-between gap-2 text-left border border-border-accent/60 transition-all hover:ring-2 hover:ring-offset-1 hover:shadow-md cursor-pointer"
            style={{ "--tw-ring-color": cat.color } as React.CSSProperties}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: cat.color }}
                />
                <span className="text-xs font-semibold text-text-secondary truncate">
                  {cat.label}
                </span>
              </div>
              <p className="text-xl font-bold text-text-primary mt-1 tabular-nums">
                {cat.value.toLocaleString()}
              </p>
            </div>
            <div className="text-right shrink-0">
              <span
                className="text-xs font-semibold px-2 py-0.5 rounded-full"
                style={{ backgroundColor: `${cat.color}1A`, color: cat.color }}
              >
                {cat.pct}%
              </span>
              <p className="text-[10px] text-text-secondary mt-1">View records</p>
            </div>
          </button>
        ))}
      </div>

      {/* Chart Area */}
      {chartType === "column" ? (
        <ChartContainer
          config={chartConfig}
          dir={dir}
          className={`w-full h-[270px] relative ${dir === "rtl" ? "-right-[15px]" : "-left-[15px]"}`}
        >
          <BarChart
            accessibilityLayer
            data={localizedChartData}
            margin={{ left: 8, right: 8, top: 18, bottom: 0 }}
            barCategoryGap="22%"
          >
            <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--border)" opacity={0.4} />
            <XAxis
              dataKey="shortMonth"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              tick={{ fontSize: 11 }}
            />
            <YAxis
              type="number"
              tickLine={false}
              tickMargin={10}
              axisLine={false}
              tick={{ fontSize: 11 }}
              allowDecimals={false}
              orientation={dir === "rtl" ? "right" : "left"}
            />
            <ChartTooltip content={<ChartTooltipContent />} cursor={{ fill: "rgba(0,120,212,0.06)" }} />
            <Bar
              dataKey="missedin"
              fill="var(--color-missedin)"
              radius={[4, 4, 0, 0]}
              className="cursor-pointer"
              onClick={(data: any) => openCategoryDrillDown("missedin", data?.monthIndex)}
            >
              <LabelList
                dataKey="missedin"
                position="top"
                formatter={(v: number) => (v > 0 ? v : "")}
                style={{ fontSize: 9, fill: "var(--text-secondary)" }}
              />
            </Bar>
            <Bar
              dataKey="missedout"
              fill="var(--color-missedout)"
              radius={[4, 4, 0, 0]}
              className="cursor-pointer"
              onClick={(data: any) => openCategoryDrillDown("missedout", data?.monthIndex)}
            >
              <LabelList
                dataKey="missedout"
                position="top"
                formatter={(v: number) => (v > 0 ? v : "")}
                style={{ fontSize: 9, fill: "var(--text-secondary)" }}
              />
            </Bar>
            <Bar
              dataKey="latein"
              fill="var(--color-latein)"
              radius={[4, 4, 0, 0]}
              className="cursor-pointer"
              onClick={(data: any) => openCategoryDrillDown("latein", data?.monthIndex)}
            >
              <LabelList
                dataKey="latein"
                position="top"
                formatter={(v: number) => (v > 0 ? v : "")}
                style={{ fontSize: 9, fill: "var(--text-secondary)" }}
              />
            </Bar>
            <Bar
              dataKey="earlyout"
              fill="var(--color-earlyout)"
              radius={[4, 4, 0, 0]}
              className="cursor-pointer"
              onClick={(data: any) => openCategoryDrillDown("earlyout", data?.monthIndex)}
            >
              <LabelList
                dataKey="earlyout"
                position="top"
                formatter={(v: number) => (v > 0 ? v : "")}
                style={{ fontSize: 9, fill: "var(--text-secondary)" }}
              />
            </Bar>
          </BarChart>
        </ChartContainer>
      ) : (
        <div className="flex flex-col md:flex-row items-center justify-center gap-8 py-2">
          <div className="relative flex items-center justify-center w-[240px] h-[240px]">
            <PieChart width={240} height={240}>
              <Pie
                data={pieData}
                cx={120}
                cy={120}
                innerRadius={62}
                outerRadius={98}
                paddingAngle={categoryTotals.grandTotal > 0 ? 4 : 0}
                dataKey="value"
                cornerRadius={categoryTotals.grandTotal > 0 ? 6 : 0}
                onMouseEnter={(_, index) => setHoveredSlice(index)}
                onMouseLeave={() => setHoveredSlice(null)}
                onClick={(entry: any) => {
                  if (categoryTotals.grandTotal > 0 && entry?.key) {
                    openCategoryDrillDown(entry.key);
                  }
                }}
              >
                {pieData.map((entry, index) => (
                  <Cell
                    key={`cell-${entry.key}-${index}`}
                    fill={entry.color}
                    opacity={
                      categoryTotals.grandTotal > 0 &&
                      hoveredSlice !== null &&
                      hoveredSlice !== index
                        ? 0.5
                        : 1
                    }
                    style={{
                      transition: "opacity 0.2s ease",
                      cursor: categoryTotals.grandTotal > 0 ? "pointer" : "default",
                    }}
                  />
                ))}
              </Pie>
            </PieChart>
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="text-center">
                <p className="text-2xl font-bold text-text-primary tabular-nums">
                  {categoryTotals.grandTotal.toLocaleString()}
                </p>
                <p className="text-[10px] text-text-secondary font-semibold uppercase tracking-wider">
                  Total ({selectedYear})
                </p>
              </div>
            </div>
          </div>

          <div className="w-full max-w-md flex flex-col gap-2.5">
            {categoryTotals.categories.map((cat) => (
              <button
                key={cat.key}
                type="button"
                onClick={() => openCategoryDrillDown(cat.key)}
                className="flex items-center justify-between p-2.5 rounded-lg bg-background border border-border-accent/60 hover:border-primary/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span className="text-sm font-medium text-text-primary">{cat.label}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-bold text-text-primary tabular-nums">
                    {cat.value.toLocaleString()}
                  </span>
                  <span
                    className="text-xs font-semibold px-2 py-0.5 rounded-full min-w-[44px] text-center"
                    style={{ backgroundColor: `${cat.color}1A`, color: cat.color }}
                  >
                    {cat.pct}%
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <p className="text-[11px] text-text-secondary px-1">
        Click any category card, column bar, or pie slice to view the underlying employee discrepancy records.
      </p>

      <TeamDiscrepancyDetailModal
        open={!!drillDown}
        onOpenChange={(o) => {
          if (!o) setDrillDown(null);
        }}
        filter={drillDown?.filter ?? "missedin"}
        type={drillDown?.label ?? ""}
        color={drillDown?.color ?? "#0078D4"}
        count={drillDown?.count ?? 0}
        year={selectedYear}
        monthIndex={drillDown?.monthIndex}
      />
    </div>
  );
}

export default ViolationsCard;
