"use client";
import React, { useEffect, useState, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import PowerHeader from "@/src/components/custom/power-comps/power-header";
import PowerTable from "@/src/components/custom/power-comps/power-table";
import AddCostCenterMapping from "@/src/components/custom/modules/workload/AddCostCenterMapping";
import { useLanguage } from "@/src/providers/LanguageProvider";
import { usePrivileges } from "@/src/providers/PrivilegeProvider";
import { useQueryClient } from "@tanstack/react-query";
import { useFetchAllEntity } from "@/src/hooks/useFetchAllEntity";
import { useDebounce } from "@/src/hooks/useDebounce";
import { InlineLoading } from "@/src/app/loading";

export default function Page() {
  const router = useRouter();
  const { privilegeMap, isLoading: isPrivilegeLoading } = usePrivileges();
  const { modules, language, translations } = useLanguage();

  const [hasPermission, setHasPermission] = useState<boolean | null>(null);

  const [columns, setColumns] = useState<{ field: string; headerName: string }[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [sortField, setSortField] = useState<string>("");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [searchValue, setSearchValue] = useState<string>("");
  const [open, setOpen] = useState<boolean>(false);
  const [selectedRowData, setSelectedRowData] = useState<any>(null);
  const [selectedRows, setSelectedRows] = useState<any[]>([]);
  const [rowsPerPage, setRowsPerPage] = useState<number>(10);

  const queryClient = useQueryClient();
  const debouncedSearchValue = useDebounce(searchValue, 300);
  const t = translations?.modules?.workload || {};

  // Check view privilege and redirect to accessible submodule or /no-access if false
  useEffect(() => {
    if (isPrivilegeLoading) return;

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

    const currentSub = subModules.find(
      (sm: any) =>
        sm.path === "cost-center-mapping" ||
        sm.path === "cost_center_mapping" ||
        sm.sub_module_name?.toLowerCase().includes("cost center mapping")
    );

    if (currentSub && isSubAllowed(currentSub)) {
      setHasPermission(true);
    } else {
      const projLocSub = subModules.find(
        (sm: any) => sm.path === "project-location" || sm.sub_module_name?.toLowerCase().includes("project location")
      );
      const userMapSub = subModules.find(
        (sm: any) => sm.path === "user-mapping" || sm.sub_module_name?.toLowerCase().includes("user mapping")
      );
      if (projLocSub && isSubAllowed(projLocSub)) {
        router.replace("/workload/project-location/");
      } else if (userMapSub && isSubAllowed(userMapSub)) {
        router.replace("/workload/user-mapping/");
      } else {
        const otherAllowed = subModules.find(
          (sm: any) => sm.path !== "cost-center-mapping" && isSubAllowed(sm)
        );
        if (otherAllowed) {
          router.replace(`/workload/${otherAllowed.path}/`);
        } else {
          router.replace("/no-access");
        }
      }
    }
  }, [privilegeMap, isPrivilegeLoading, router]);

  const offset = useMemo(() => currentPage, [currentPage]);

  useEffect(() => {
    setColumns([
      {
        field: "employee_number",
        headerName: t.employee_number || "Employee Number",
      },
      {
        field: "employee_name",
        headerName: t.employee || "Employee Name",
      },
      {
        field: "cost_code",
        headerName: t.cost_code || "Cost Code",
      },
      {
        field: "active_status_text",
        headerName: t.active_flag || "Active Status",
      },
    ]);
  }, [t, language]);

  const { data: mappingsData, isLoading, refetch } = useFetchAllEntity(
    "basatin-employee-location-mapping",
    {
      enabled: hasPermission === true,
      searchParams: {
        limit: String(rowsPerPage),
        offset: String(offset),
        ...(debouncedSearchValue && { search: debouncedSearchValue }),
      },
    }
  );

  const data = useMemo(() => {
    if (Array.isArray(mappingsData?.data)) {
      return mappingsData.data.map((row: any) => {
        const empName =
          language === "ar"
            ? row.name_arb || row.employee?.name_arb || row.name_eng || row.employee?.name_eng || "-"
            : row.name_eng || row.employee?.name_eng || row.name_arb || row.employee?.name_arb || "-";

        return {
          ...row,
          id: row.mapping_id,
          employee_name: empName,
          active_status_text: row.active_flag ? "Active" : "Inactive",
        };
      });
    }
    return [];
  }, [mappingsData, language]);

  useEffect(() => {
    if (!open) {
      setSelectedRowData(null);
    }
  }, [open]);

  const handlePageChange = useCallback(
    (newPage: number) => {
      setCurrentPage(newPage);
      if (refetch) {
        setTimeout(() => refetch(), 100);
      }
    },
    [refetch]
  );

  const handleRowsPerPageChange = useCallback(
    (newRowsPerPage: number) => {
      setRowsPerPage(newRowsPerPage);
      setCurrentPage(1);
      if (refetch) {
        setTimeout(() => refetch(), 100);
      }
    },
    [refetch]
  );

  const handleSearchChange = useCallback((newSearchValue: string) => {
    setSearchValue(newSearchValue);
    setCurrentPage(1);
  }, []);

  const props = {
    Data: data,
    Columns: columns,
    open,
    on_open_change: setOpen,
    selectedRows,
    setSelectedRows,
    isLoading,
    SortField: sortField,
    CurrentPage: currentPage,
    SetCurrentPage: handlePageChange,
    SetSortField: setSortField,
    SortDirection: sortDirection,
    SetSortDirection: setSortDirection,
    SearchValue: searchValue,
    SetSearchValue: handleSearchChange,
    total: mappingsData?.total || 0,
    hasNext: mappingsData?.hasNext,
    rowsPerPage,
    setRowsPerPage: handleRowsPerPageChange,
  };

  const handleSave = () => {
    queryClient.invalidateQueries({ queryKey: ["basatin-employee-location-mapping"] });
  };

  const handleEditClick = useCallback((row: any) => {
    setSelectedRowData(row);
    setOpen(true);
  }, []);

  const handleRowSelection = useCallback((rows: any[]) => {
    setSelectedRows(rows);
  }, []);

  if (isPrivilegeLoading || hasPermission === null) {
    return (
      <div className="flex justify-center items-center min-h-[400px]">
        <InlineLoading message="Loading..." />
      </div>
    );
  }

  if (!hasPermission) return null;

  return (
    <div className="flex flex-col gap-4">
      <PowerHeader
        props={props}
        selectedRows={selectedRows}
        items={modules?.workload?.items}
        entityName="basatin-employee-location-mapping"
        modal_title={t.cost_center_mapping || "Cost Center Mapping"}
        modal_component={
          <AddCostCenterMapping
            on_open_change={setOpen}
            selectedRowData={selectedRowData}
            onSave={handleSave}
          />
        }
        size="large"
      />
      <PowerTable
        props={props}
        onEditClick={handleEditClick}
        onRowSelection={handleRowSelection}
        isLoading={isLoading}
      />
    </div>
  );
}
