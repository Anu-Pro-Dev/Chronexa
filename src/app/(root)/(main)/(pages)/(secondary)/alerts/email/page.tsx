"use client";
import React, { useEffect, useState, useCallback, useMemo } from "react";
import PowerHeader from "@/src/components/custom/power-comps/power-header";
import PowerTable from "@/src/components/custom/power-comps/power-table";
import { Popover, PopoverContent, PopoverTrigger } from "@/src/components/ui/popover";
import { CalendarIcon } from "@/src/icons/icons";
import { Calendar } from "@/src/components/ui/calendar";
import { Label } from "@/src/components/ui/label";
import { Button } from "@/src/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/src/components/ui/select";
import { Input } from "@/src/components/ui/input";
import { useLanguage } from "@/src/providers/LanguageProvider";
import { useQueryClient } from "@tanstack/react-query";
import { useFetchAllEntity } from "@/src/hooks/useFetchAllEntity";
import { useAuthGuard } from "@/src/hooks/useAuthGuard";
import { useDebounce } from "@/src/hooks/useDebounce";
import { format } from "date-fns";
import { useRouter } from "next/navigation";
import { usePrivileges } from "@/src/providers/PrivilegeProvider";

export default function Page() {
  const { modules, language, translations } = useLanguage();
  const { isAuthenticated, isChecking, employeeId, userInfo } = useAuthGuard();
  const router = useRouter();
  const { privilegeMap, isLoading: isPrivilegeLoading } = usePrivileges();

  const alertsKey = Object.keys(privilegeMap || {}).find(
    (key) => key.toLowerCase() === "alerts"
  );
  const alertsModule = alertsKey ? privilegeMap[alertsKey] : null;
  const emailSub = alertsModule?.subModules?.find(
    (s: any) =>
      s.path?.toLowerCase() === "email" ||
      s.sub_module_name?.toLowerCase() === "email"
  );
  const canViewAlerts = Boolean(
    alertsModule?.hasView &&
      (emailSub
        ? emailSub.hasView
        : alertsModule?.subModules?.some((s: any) => s.hasView))
  );

  useEffect(() => {
    if (!isPrivilegeLoading && !canViewAlerts) {
      router.replace("/no-access");
    }
  }, [isPrivilegeLoading, canViewAlerts, router]);
  const [columns, setColumns] = useState<{ field: string; headerName: string }[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [sortField, setSortField] = useState<string>("");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [searchValue, setSearchValue] = useState<string>("");
  const [open, setOpen] = useState<boolean>(false);
  const [selectedRowData, setSelectedRowData] = useState<any>(null);
  const [fromDate, setFromDate] = useState<Date | undefined>(undefined);
  const [toDate, setToDate] = useState<Date | undefined>(undefined);
  const [selectedRows, setSelectedRows] = useState<any[]>([]);
  const [status, setStatus] = useState<string>("all");
  const [recipient, setRecipient] = useState<string>("");
  const queryClient = useQueryClient();
  const [rowsPerPage, setRowsPerPage] = useState<number>(10);
  const debouncedSearchValue = useDebounce(searchValue, 300);
  const debouncedRecipient = useDebounce(recipient, 300);
  const t = translations?.modules?.alerts || {};
  const [popoverStates, setPopoverStates] = useState({
    fromDate: false,
    toDate: false,
  });

  const formatDateForAPI = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const formatDateForDisplay = (dateString: string) => {
    if (!dateString) return '';
    try {
      const date = new Date(dateString);
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    } catch {
      return dateString;
    }
  };

  const closePopover = (key: string) => {
    setPopoverStates(prev => ({ ...prev, [key]: false }));
  };

  const offset = useMemo(() => {
    return currentPage;
  }, [currentPage]);

  const stripHtmlTags = useCallback((html: string): string => {
    if (!html) return "";

    try {
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = html;

      const cleanText = tempDiv.textContent || tempDiv.innerText || "";

      return cleanText.replace(/\s+/g, ' ').trim();
    } catch (error) {
      return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    }
  }, []);

  const truncateText = useCallback((text: string, maxLength: number = 100): string => {
    if (!text || text.length <= maxLength) return text;
    return text.substring(0, maxLength).trim() + "...";
  }, []);

  useEffect(() => {
    setColumns([
      { field: "to_text", headerName: t.email || "Email" },
      { field: "subject_text", headerName: t.subject || "Subject" },
      { field: "body_text", headerName: t.body || "Body" },
      { field: "email_status_display", headerName: t.status || "Status" },
      { field: "processed_date", headerName: t.sent_at || "Sent At" },
      { field: "cc_email", headerName: t.cc_email || "CC Email" },
    ]);
  }, [language, t]);

  const { apiEndpoint, searchParams } = useMemo(() => {
    const userRole = userInfo?.role?.toLowerCase();
    
    const commonParams = {
      limit: String(rowsPerPage),
      offset: String(offset),
      ...(debouncedSearchValue && { search: debouncedSearchValue }),
      ...(status && status !== "all" && { status: status }),
      ...(debouncedRecipient && { recipient: debouncedRecipient }),
      ...(fromDate && { from_date: formatDateForAPI(fromDate) }),
      ...(toDate && { to_date: formatDateForAPI(toDate) }),
    };

    if (userRole === "admin") {
      return {
        apiEndpoint: "/ta-emails/all",
        searchParams: commonParams,
      };
    } else {
      return {
        apiEndpoint: "/ta-emails/myemails",
        searchParams: commonParams,
      };
    }
  }, [
    userInfo?.role,
    rowsPerPage,
    offset,
    debouncedSearchValue,
    status,
    debouncedRecipient,
    fromDate,
    toDate,
  ]);

  const { data: taEmailData, isLoading, refetch } = useFetchAllEntity("ta-emails", {
    searchParams,
    enabled: isAuthenticated && !isChecking && !!userInfo?.role,
    endpoint: apiEndpoint,
  });

  const getStatusDisplay = useCallback((status: number) => {
    const statusMap: { [key: number]: { label: string; color: string; bgColor: string } } = {
      0: { label: "Pending", color: "text-yellow-700", bgColor: "bg-yellow-100" },
      1: { label: "Processed", color: "text-green-700", bgColor: "bg-green-100" },
      2: { label: "Failed", color: "text-red-700", bgColor: "bg-red-100" },
    };
    return statusMap[status] || { label: "Unknown", color: "text-gray-700", bgColor: "bg-gray-100" };
  }, []);

  const data = useMemo(() => {
    if (Array.isArray(taEmailData?.data)) {
      return taEmailData.data.map((taEmail: any) => {
        const cleanBodyText = stripHtmlTags(taEmail.body_text || "");
        const truncatedBodyText = truncateText(cleanBodyText, 150);
        const statusInfo = getStatusDisplay(taEmail.email_status);

        return {
          ...taEmail,
          id: taEmail.ta_email_id,
          body_text: truncatedBodyText,
          body_text_full: cleanBodyText,
          subject_text: stripHtmlTags(taEmail.subject_text || ""),
          to_text: stripHtmlTags(taEmail.to_text || ""),
          cc_email: stripHtmlTags(taEmail.cc_email || ""),
          bcc_email: stripHtmlTags(taEmail.bcc_email || ""),
          processed_date: formatDateForDisplay(taEmail.processed_date),
          email_status_display: statusInfo.label,
          email_status_color: statusInfo.color,
          email_status_bg: statusInfo.bgColor,
          email_status_raw: taEmail.email_status,
        };
      });
    }
    return [];
  }, [taEmailData, stripHtmlTags, truncateText, getStatusDisplay]);

  useEffect(() => {
    if (!open) {
      setSelectedRowData(null);
    }
  }, [open]);

  const handlePageChange = useCallback((newPage: number) => {
    setCurrentPage(newPage);
    if (refetch) {
      setTimeout(() => refetch(), 100);
    }
  }, [refetch]);

  const handleRowsPerPageChange = useCallback((newRowsPerPage: number) => {
    setRowsPerPage(newRowsPerPage);
    setCurrentPage(1);
    if (refetch) {
      setTimeout(() => refetch(), 100);
    }
  }, [refetch]);

  const handleSearchChange = useCallback((newSearchValue: string) => {
    setSearchValue(newSearchValue);
    setCurrentPage(1);
  }, []);

  const handleFilterChange = useCallback(() => {
    setCurrentPage(1);
    if (refetch) {
      setTimeout(() => refetch(), 100);
    }
  }, [refetch]);

  const handleStatusChange = useCallback((newStatus: string) => {
    setStatus(newStatus);
    handleFilterChange();
  }, [handleFilterChange]);

  const handleRecipientChange = useCallback((newRecipient: string) => {
    setRecipient(newRecipient);
    setCurrentPage(1);
  }, []);

  const handleFromDateChange = (date: Date | undefined) => {
    setFromDate(date);
    handleFilterChange();
  };

  const handleToDateChange = (date: Date | undefined) => {
    setToDate(date);
    handleFilterChange();
  };

  const handleClearFilters = useCallback(() => {
    setStatus("all");
    setRecipient("");
    setFromDate(undefined);
    setToDate(undefined);
    setCurrentPage(1);
  }, []);

  const customColDef = useMemo(() => ({
    cellStyle: {
      display: "flex",
      alignItems: "center",
      justifyContent: "start",
      whiteSpace: "normal",
      wordBreak: "break-word",
      lineHeight: "1.5",
      fontSize: "13px", 
      borderBottom: "1px solid #EEEEEE",
      padding: "8px",
    },
  }), []);

  const props = {
    Data: data,
    Columns: columns,
    open,
    on_open_change: setOpen,
    selectedRows,
    setSelectedRows,
    isLoading: isLoading || isChecking,
    SortField: sortField,
    CurrentPage: currentPage,
    SetCurrentPage: handlePageChange,
    SetSortField: setSortField,
    SortDirection: sortDirection,
    SetSortDirection: setSortDirection,
    SearchValue: searchValue,
    SetSearchValue: handleSearchChange,
    total: taEmailData?.total || 0,
    hasNext: taEmailData?.hasNext,
    rowsPerPage,
    setRowsPerPage: handleRowsPerPageChange,
    filterValues: {
      status,
      recipient,
    },
    filterHandlers: {
      setStatus: handleStatusChange,
      setRecipient: handleRecipientChange,
    },
    filterOptions: {
      status: [
        { label: "All Status", value: "all" },
        { label: "Pending", value: "0" },
        { label: "Processed", value: "1" },
        { label: "Failed", value: "2" },
      ],
    },
    customCellRenderers: {
      email_status_display: (params: any) => {
        const { email_status_display, email_status_color, email_status_bg } = params.data;
        return (
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-regular ${email_status_bg} ${email_status_color}`}
          >
            {email_status_display}
          </span>
        );
      },
    },

  };

  const handleSave = () => {
    queryClient.invalidateQueries({ queryKey: ["taEmail"] });
  };

  const handleEditClick = useCallback((row: any) => {
    setSelectedRowData(row);
    setOpen(true);
  }, []);

  const handleRowSelection = useCallback((rows: any[]) => {
    setSelectedRows(rows);
  }, []);

  const propsWithFullBodyText = useMemo(() => {
    const dataForExport = data.map((item: any) => ({
      ...item,
      body_text: item.body_text_full,
      email_status: item.email_status_display,
    }));

    const selectedRowsForExport = selectedRows.map((item: any) => ({
      ...item,
      body_text: item.body_text_full,
      email_status: item.email_status_display,
    }));

    return {
      ...props,
      Data: dataForExport,
      selectedRows: selectedRowsForExport,
      exportEndpoint: apiEndpoint,
    };
  }, [props, data, selectedRows, apiEndpoint]);

  return (
    <div className="flex flex-col gap-4">
      <PowerHeader
        props={propsWithFullBodyText}
        selectedRows={propsWithFullBodyText.selectedRows}
        items={modules?.alerts.items}
        entityName="ta-emails"
        isExport
        enableExcel
        disableAdd
        disableDelete
      />

      {/* Filter Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 xl:max-w-[1050px]">
        <div>
          <Select onValueChange={handleStatusChange} value={status}>
            <SelectTrigger className="bg-accent border-grey">
              <p className={`truncate w-64 ${language === "ar" ? "text-right" : "text-left"}`}>
                <Label className="font-normal text-secondary">
                  {t.status} :
                </Label>
                <span className="px-1 text-sm text-text-primary">
                  <SelectValue placeholder={t.status} />
                </span>
              </p>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{translations?.buttons?.show_all || "All Status"}</SelectItem>
              <SelectItem value="0">{translations?.dashboard?.pending || "Pending"}</SelectItem>
              <SelectItem value="1">{translations?.dashboard?.completed || "Processed"}</SelectItem>
              <SelectItem value="2">Failed</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <Popover
            open={popoverStates.fromDate}
            onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, fromDate: open }))}
          >
            <PopoverTrigger asChild>
              <Button
                size="lg"
                variant="outline"
                className={`w-full bg-accent px-4 flex justify-between border-grey ${language === "ar" ? "flex-row-reverse" : ""}`}
              >
                {language === "ar" && <CalendarIcon />}
                <p className={`truncate w-64 ${language === "ar" ? "text-right" : "text-left"}`}>
                  <Label className="font-normal text-secondary">
                    {t.from_date} :
                  </Label>
                  <span className="px-1 text-sm text-text-primary">
                    {fromDate ? format(fromDate, "dd/MM/yy") : t.placeholder_date}
                  </span>
                </p>
                {language !== "ar" && <CalendarIcon />}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={fromDate}
                onSelect={(date) => {
                  handleFromDateChange(date);
                  closePopover('fromDate');
                }}
              />
            </PopoverContent>
          </Popover>
        </div>

        <div>
          <Popover
            open={popoverStates.toDate}
            onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, toDate: open }))}
          >
            <PopoverTrigger asChild>
              <Button
                size="lg"
                variant="outline"
                className={`w-full bg-accent px-4 flex justify-between border-grey ${language === "ar" ? "flex-row-reverse" : ""}`}
              >
                {language === "ar" && <CalendarIcon />}
                <p className={`truncate w-64 ${language === "ar" ? "text-right" : "text-left"}`}>
                  <Label className="font-normal text-secondary">
                    {t.to_date} :
                  </Label>
                  <span className="px-1 text-sm text-text-primary">
                    {toDate ? format(toDate, "dd/MM/yy") : t.placeholder_date}
                  </span>
                </p>
                {language !== "ar" && <CalendarIcon />}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={toDate}
                onSelect={(date) => {
                  handleToDateChange(date);
                  closePopover('toDate');
                }}
                disabled={(date) => {
                  if (!fromDate) return false;

                  const from = new Date(fromDate);
                  from.setHours(0, 0, 0, 0);

                  const current = new Date(date);
                  current.setHours(0, 0, 0, 0);

                  return current < from;
                }}
              />
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <PowerTable
        props={props}
        onEditClick={handleEditClick}
        onRowSelection={handleRowSelection}
        isLoading={isLoading || isChecking}
        overrideCheckbox={true}
        customColDef={customColDef}
      />
    </div>
  );
}