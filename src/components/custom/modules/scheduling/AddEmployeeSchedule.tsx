"use client";
import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Input } from "@/src/components/ui/input";
import { Button } from "@/src/components/ui/button";
import { Checkbox } from "@/src/components/ui/checkbox";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/src/components/ui/form";
import Required from "@/src/components/ui/required";
import { Popover, PopoverContent, PopoverTrigger } from "@/src/components/ui/popover";
import { CalendarIcon } from "@/src/icons/icons";
import { Calendar } from "@/src/components/ui/calendar";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem } from "@/src/components/ui/command";
import { AlertCircle, Check, CheckCircle2, ChevronDown, X } from "lucide-react";
import { format } from "date-fns";
import { useLanguage } from "@/src/providers/LanguageProvider";
import { useQuery } from "@tanstack/react-query";
import { useFetchAllEntity } from "@/src/hooks/useFetchAllEntity";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { addEmpScheduleRequest, editEmpScheduleRequest, searchEmployees } from "@/src/lib/apiHandler";
import { useShowToast } from "@/src/utils/toastHelper";
import TranslatedError from "@/src/utils/translatedError";
import { cn } from "@/src/lib/utils";

const formSchema = z.object({
  from_date: z.date({ required_error: "from_date_required" }),
  to_date: z.date({ required_error: "to_date_required" }),
  
  employee_ids: z
    .array(z.coerce.number().positive())
    .min(1, { message: "employee_required" }),
  
  schedule_id: z.coerce
    .number({ 
      required_error: "schedule_required",
      invalid_type_error: "schedule_required"
    })
    .refine((val) => val > 0, { 
      message: "schedule_required" 
    }),
  
  sunday_schedule_id: z.coerce.number().nullable().optional(),
  monday_schedule_id: z.coerce.number().nullable().optional(),
  tuesday_schedule_id: z.coerce.number().nullable().optional(),
  wednesday_schedule_id: z.coerce.number().nullable().optional(),
  thursday_schedule_id: z.coerce.number().nullable().optional(),
  friday_schedule_id: z.coerce.number().nullable().optional(),
  saturday_schedule_id: z.coerce.number().nullable().optional(),
  
  attachment: z
    .custom<any>(
      (value) => {
        if (!value) return true;
        if (!(value instanceof File)) return false;
        const maxSize = 5 * 1024 * 1024;
        if (value.size > maxSize) return false;
        const allowedTypes = ["image/jpeg", "image/png"];
        if (!allowedTypes.includes(value.type)) return false;
        return true;
      },
      { message: "attachment_invalid" }
    )
    .optional(),
});

export default function AddEmployeeSchedule({
  selectedRowData,
  onSave,
}: {
  selectedRowData?: any;
  onSave: (id: string | null, newData: any) => void;
}) {

  const { language, translations } = useLanguage();
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const queryClient = useQueryClient();
  const [employeeSearchTerm, setEmployeeSearchTerm] = useState("");
  const [scheduleSearchTerm, setScheduleSearchTerm] = useState("");
  const [selectedEmployeeMap, setSelectedEmployeeMap] = useState<Record<number, any>>({});
  const [assignmentResult, setAssignmentResult] = useState<{
    succeededCount: number;
    failures: { employee_id: number; employee_name: string; reason: string }[];
  } | null>(null);
  const showToast = useShowToast();
  const t = translations?.modules?.scheduling || {};
  const errT = translations?.formErrors || {};
  
  const [popoverStates, setPopoverStates] = useState({
    fromDate: false,
    toDate: false,
    employee: false,
    schedule: false,
    monday: false,
    tuesday: false,
    wednesday: false,
    thursday: false,
    friday: false,
    saturday: false,
    sunday: false,
  });

  const closePopover = (key: string) => {
    setPopoverStates(prev => ({ ...prev, [key]: false }));
  };
  
  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      from_date: undefined,
      to_date: undefined,
      employee_ids: [],
      schedule_id: 0,
      sunday_schedule_id: undefined,
      monday_schedule_id: undefined,
      tuesday_schedule_id: undefined,
      wednesday_schedule_id: undefined,
      thursday_schedule_id: undefined,
      friday_schedule_id: undefined,
      saturday_schedule_id: undefined,
    },
  });

  const scheduleId = form.watch("schedule_id");

  const { data: employees } = useFetchAllEntity("employee", {
    searchParams: {
      ...(employeeSearchTerm && { search: employeeSearchTerm }),
    },
  });

  const { data: schedules, isLoading: isSearchingSchedules } = useFetchAllEntity("schedule", {
    searchParams: {
      ...(scheduleSearchTerm && { search: scheduleSearchTerm }),
    },
    removeAll: true,
  });

  const { data: searchedEmployees, isLoading: isSearchingEmployees } = useQuery({
    queryKey: ["employeeSearch", employeeSearchTerm],
    queryFn: () => searchEmployees(employeeSearchTerm),
    enabled: employeeSearchTerm.length > 0,
  });

  // Cache seen employee objects so multi-select labels persist across searches
  useEffect(() => {
    const merged = [...(employees?.data || []), ...(searchedEmployees?.data || [])];
    if (merged.length === 0) return;
    setSelectedEmployeeMap((prev) => {
      const next = { ...prev };
      merged.forEach((emp: any) => {
        if (emp?.employee_id) {
          next[Number(emp.employee_id)] = emp;
        }
      });
      return next;
    });
  }, [employees, searchedEmployees]);

  const getFilteredEmployees = () => {
    const baseData = employeeSearchTerm.length > 0 
      ? searchedEmployees?.data || []
      : employees?.data || [];
    
    return baseData.filter((item: any) => 
      item.employee_id && item.employee_id.toString().trim() !== ''
    );
  };

  const getFilteredSchedules = () => {
    return (schedules?.data || []).filter((item: any) => 
      item.schedule_id && item.schedule_id.toString().trim() !== ''
    );
  };

  // Fixed function to get employee name from all loaded/cached sources
  const getEmployeeName = (empId: number) => {
    let emp =
      selectedEmployeeMap[empId] ||
      employees?.data?.find((o: any) => Number(o.employee_id) === Number(empId));

    if (!emp && searchedEmployees?.data) {
      emp = searchedEmployees.data.find((o: any) => Number(o.employee_id) === Number(empId));
    }

    if (!emp) {
      if (selectedRowData && Number(selectedRowData.employee_id) === Number(empId)) {
        return selectedRowData.employee_name || `Employee #${empId}`;
      }
      return `Employee #${empId}`;
    }

    const name =
      language === "ar"
        ? emp.firstname_arb || emp.employee_arb || emp.employee_name
        : emp.firstname_eng || emp.employee_eng || emp.employee_name;
    return emp.emp_no ? `${emp.emp_no} - ${name}` : name;
  };

  const getScheduleCode = (schedId: number) => {
    const sched = schedules?.data?.find((s: any) => s.schedule_id === schedId);
    return sched?.schedule_code || "";
  };

  useEffect(() => {
    if (selectedRowData) {
      form.reset({
        from_date: selectedRowData.from_date ? new Date(selectedRowData.from_date) : undefined,
        to_date: selectedRowData.to_date ? new Date(selectedRowData.to_date) : undefined,
        employee_ids: selectedRowData.employee_id ? [Number(selectedRowData.employee_id)] : [],
        schedule_id: selectedRowData.schedule_id,
        monday_schedule_id: selectedRowData.monday_schedule_id,
        tuesday_schedule_id: selectedRowData.tuesday_schedule_id,
        wednesday_schedule_id: selectedRowData.wednesday_schedule_id,
        thursday_schedule_id: selectedRowData.thursday_schedule_id,
        friday_schedule_id: selectedRowData.friday_schedule_id,
        saturday_schedule_id: selectedRowData.saturday_schedule_id,
        sunday_schedule_id: selectedRowData.sunday_schedule_id,
      });
    }
  }, [selectedRowData]);

  useEffect(() => {
    if (!scheduleId || selectedRowData) return;

    const currentValues = form.getValues();
    const updatedFields: Partial<typeof currentValues> = {};
    const days: (keyof typeof currentValues)[] = [
      "monday_schedule_id",
      "tuesday_schedule_id",
      "wednesday_schedule_id",
      "thursday_schedule_id",
      "friday_schedule_id",
      "saturday_schedule_id",
      "sunday_schedule_id",
    ];

    let shouldUpdate = false;

    days.forEach((dayKey) => {
      if (currentValues[dayKey] === undefined) {
        updatedFields[dayKey] = scheduleId;
        shouldUpdate = true;
      }
    });

    if (shouldUpdate) {
      days.forEach((dayKey) => {
        if (updatedFields[dayKey] !== undefined) {
          form.setValue(dayKey, updatedFields[dayKey]);
        }
      });
    }
  }, [scheduleId, form, selectedRowData]);

  const editMutation = useMutation({
    mutationFn: editEmpScheduleRequest,
    onSuccess: (_data, variables) => {
      showToast("success", "updateempschedule_success");
      onSave(variables.employee_schedule_id?.toString() ?? null, variables);
      queryClient.invalidateQueries({ queryKey: ["employeeSchedule"] });
      router.push("/scheduling/weekly-schedule/employee-schedule");
    },
    onError: (error: any) => {
      if (error?.response?.status === 409) {
        showToast("error", "findduplicate_error");
      } else {
        showToast("error", "formsubmission_error"); 
      }
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (isSubmitting) return;

    setIsSubmitting(true);
    setAssignmentResult(null);

    try {
      const basePayload: any = {
        from_date: values.from_date
          ? format(values.from_date, "yyyy-MM-dd")
          : undefined,
        to_date: values.to_date
          ? format(values.to_date, "yyyy-MM-dd")
          : undefined,
        schedule_id: values.schedule_id,
      };

      if (values.sunday_schedule_id !== null) {
        basePayload.sunday_schedule_id = values.sunday_schedule_id;
      }
      if (values.monday_schedule_id !== null) {
        basePayload.monday_schedule_id = values.monday_schedule_id;
      }
      if (values.tuesday_schedule_id !== null) {
        basePayload.tuesday_schedule_id = values.tuesday_schedule_id;
      }
      if (values.wednesday_schedule_id !== null) {
        basePayload.wednesday_schedule_id = values.wednesday_schedule_id;
      }
      if (values.thursday_schedule_id !== null) {
        basePayload.thursday_schedule_id = values.thursday_schedule_id;
      }
      if (values.friday_schedule_id !== null) {
        basePayload.friday_schedule_id = values.friday_schedule_id;
      }
      if (values.saturday_schedule_id !== null) {
        basePayload.saturday_schedule_id = values.saturday_schedule_id;
      }

      if (values.attachment) {
        basePayload.attachment = values.attachment;
      }

      if (selectedRowData) {
        editMutation.mutate({
          employee_schedule_id: selectedRowData.id,
          ...basePayload,
          employee_id: values.employee_ids[0],
        });
      } else {
        const results = await Promise.allSettled(
          values.employee_ids.map((empId) =>
            addEmpScheduleRequest({ ...basePayload, employee_id: empId })
          )
        );

        const succeededIds: number[] = [];
        const failures: { employee_id: number; employee_name: string; reason: string }[] = [];

        results.forEach((result, idx) => {
          const empId = values.employee_ids[idx];
          if (result.status === "fulfilled") {
            succeededIds.push(empId);
          } else {
            const err: any = result.reason;
            const reason =
              err?.response?.data?.message ||
              (err?.response?.status === 409
                ? "Duplicate or overlapping schedule exists"
                : err?.message || "Assignment failed");
            failures.push({
              employee_id: empId,
              employee_name: getEmployeeName(empId),
              reason,
            });
          }
        });

        if (succeededIds.length > 0) {
          queryClient.invalidateQueries({ queryKey: ["employeeSchedule"] });
          onSave(null, { count: succeededIds.length });
        }

        if (failures.length === 0) {
          showToast("success", "addempschedule_success");
          router.push("/scheduling/weekly-schedule/employee-schedule");
        } else {
          setAssignmentResult({
            succeededCount: succeededIds.length,
            failures,
          });
          // Retain only the failed employee IDs so admin can resolve/retry them cleanly
          form.setValue(
            "employee_ids",
            failures.map((f) => f.employee_id)
          );
          showToast(
            "error",
            succeededIds.length > 0
              ? `Assigned ${succeededIds.length} employee(s), ${failures.length} failed`
              : `Failed to assign schedule for ${failures.length} employee(s)`
          );
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  }
  
  const isEditMode = !!selectedRowData;
  
  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="bg-accent p-6 rounded-2xl">
        <h1 className="text-primary text-lg font-medium mb-4">
          {isEditMode ? t.edit_employee_schedule || "Edit Employee Schedule" : t.employee_schedule || "Employee Schedule"}
        </h1>
        <div className="flex flex-col gap-6 px-5">
          <div className="p-5 grid grid-cols-2 gap-y-5 gap-x-20">
            <FormField
              control={form.control}
              name="from_date"
              render={({ field }) => (
                <FormItem className="">
                  <FormLabel>
                    {t.from_date || "From Date"} <Required />
                  </FormLabel>
                  <Popover open={popoverStates.fromDate} onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, fromDate: open }))}>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button size={"lg"} variant={"outline"}
                          className="w-full bg-accent px-3 flex justify-between text-text-primary max-w-[350px] 3xl:max-w-[450px] text-sm font-normal"
                        >
                          {field.value ? (
                            format(field.value, "dd/MM/yy")
                          ) : (
                            <span className="font-normal text-sm text-text-secondary">{t.placeholder_date || "Choose date"}</span>
                          )}
                          <CalendarIcon />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value ? field.value : undefined}
                        onSelect={(date) => {
                          field.onChange(date)
                          closePopover('fromDate')
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                  <TranslatedError
                    fieldError={form.formState.errors.from_date}
                    translations={errT}
                  />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="to_date"
              render={({ field }) => (
                <FormItem className="">
                  <FormLabel>
                    {t.to_date || "To Date"} <Required />
                  </FormLabel>
                  <Popover open={popoverStates.toDate} onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, toDate: open }))}>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button size={"lg"} variant={"outline"}
                          className="w-full bg-accent px-3 flex justify-between text-text-primary max-w-[350px] 3xl:max-w-[450px] text-sm font-normal"
                        >
                          {field.value ? (
                            format(field.value, "dd/MM/yy")
                          ) : (
                            <span className="font-normal text-sm text-text-secondary">{t.placeholder_date || "Choose date"}</span>
                          )}
                          <CalendarIcon />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value ? field.value : undefined}
                        onSelect={(date) => {
                          field.onChange(date)
                          closePopover('toDate')
                        }}
                        disabled={(date) => {
                          const empScheduleStartDate = form.getValues("from_date");
                          
                          if (!empScheduleStartDate) {
                            return true;
                          }
                          
                          const startDate = new Date(empScheduleStartDate);
                          startDate.setHours(0, 0, 0, 0);
                          
                          const compareDate = new Date(date);
                          compareDate.setHours(0, 0, 0, 0);
                          return compareDate < startDate;
                        }}
                      />
                    </PopoverContent>
                  </Popover>
                  <TranslatedError
                    fieldError={form.formState.errors.to_date}
                    translations={errT}
                  />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="employee_ids"
              render={({ field }) => {
                const selectedIds: number[] = Array.isArray(field.value) ? field.value : [];
                const visibleEmployees = getFilteredEmployees();

                let triggerLabel = t.placeholder_employee || "Choose employee(s)";
                if (selectedIds.length === 1) {
                  triggerLabel = getEmployeeName(selectedIds[0]);
                } else if (selectedIds.length > 1) {
                  triggerLabel = `${getEmployeeName(selectedIds[0])} (+${selectedIds.length - 1} more)`;
                }

                const toggleEmployee = (empId: number) => {
                  if (isEditMode) {
                    field.onChange([empId]);
                    closePopover("employee");
                    return;
                  }
                  if (selectedIds.includes(empId)) {
                    field.onChange(selectedIds.filter((id) => id !== empId));
                  } else {
                    field.onChange([...selectedIds, empId]);
                  }
                };

                const selectAllVisible = () => {
                  const visibleIds = visibleEmployees.map((e: any) => Number(e.employee_id));
                  const merged = Array.from(new Set([...selectedIds, ...visibleIds]));
                  field.onChange(merged);
                };

                return (
                  <FormItem className="flex flex-col">
                    <FormLabel className="flex items-center gap-1.5">
                      <span>{t.employee || "Employee"}</span>
                      <Required />
                      {!isEditMode && selectedIds.length > 0 && (
                        <span className="ml-1 inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                          {selectedIds.length} selected
                        </span>
                      )}
                    </FormLabel>
                    <Popover
                      open={popoverStates.employee}
                      onOpenChange={(open) =>
                        setPopoverStates((prev) => ({ ...prev, employee: open }))
                      }
                    >
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            role="combobox"
                            aria-expanded={popoverStates.employee}
                            className={cn(
                              "flex h-10 w-full rounded-full border border-border-grey bg-transparent px-3 text-sm font-normal shadow-none text-text-primary transition-colors hover:bg-transparent focus:outline-none focus:border-primary focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm max-w-[350px] 3xl:max-w-[450px] justify-between",
                              selectedIds.length === 0 && "text-text-secondary"
                            )}
                            disabled={isSearchingEmployees}
                          >
                            <span className="truncate">{triggerLabel}</span>
                            <ChevronDown className="ml-2 h-4 w-4 text-text-primary shrink-0" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-[360px] p-0 border-none shadow-dropdown bg-accent z-[100]" align="start">
                        <Command shouldFilter={false}>
                          <CommandInput
                            placeholder={t.search_employees || "Search employees..."}
                            className="border-none"
                            value={employeeSearchTerm}
                            onValueChange={setEmployeeSearchTerm}
                          />
                          {!isEditMode && visibleEmployees.length > 0 && (
                            <div className="flex items-center justify-between px-3 py-1.5 border-b border-border-accent text-xs">
                              <span className="text-text-secondary font-medium">
                                {selectedIds.length} selected
                              </span>
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={selectAllVisible}
                                  className="text-primary font-semibold hover:underline"
                                >
                                  Select visible ({visibleEmployees.length})
                                </button>
                                {selectedIds.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => field.onChange([])}
                                    className="text-red-500 font-semibold hover:underline"
                                  >
                                    Clear
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                          <CommandEmpty>
                            {isSearchingEmployees && employeeSearchTerm.length > 0
                              ? t.searching || "Searching..."
                              : t.no_employee_found || "No employee found"}
                          </CommandEmpty>
                          <CommandGroup className="max-h-64 overflow-auto">
                            {visibleEmployees.map((item: any) => {
                              const empId = Number(item.employee_id);
                              const rawName =
                                language === "ar"
                                  ? item.firstname_arb || item.employee_arb || item.employee_name
                                  : item.firstname_eng || item.employee_eng || item.employee_name;
                              const label = item.emp_no ? `${item.emp_no} - ${rawName}` : rawName;
                              const isSelected = selectedIds.includes(empId);
                              return (
                                <CommandItem
                                  key={empId}
                                  value={String(empId)}
                                  onSelect={() => toggleEmployee(empId)}
                                  className="cursor-pointer flex items-center gap-2.5 py-2 px-3"
                                >
                                  {isEditMode ? (
                                    <Check
                                      className={cn(
                                        "h-4 w-4 text-primary shrink-0",
                                        isSelected ? "opacity-100" : "opacity-0"
                                      )}
                                    />
                                  ) : (
                                    <Checkbox
                                      checked={isSelected}
                                      onCheckedChange={() => toggleEmployee(empId)}
                                    />
                                  )}
                                  <span className="truncate">{label}</span>
                                </CommandItem>
                              );
                            })}
                          </CommandGroup>
                        </Command>
                      </PopoverContent>
                    </Popover>
                    {!isEditMode && selectedIds.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1 max-w-[350px] 3xl:max-w-[450px]">
                        {selectedIds.slice(0, 6).map((empId) => (
                          <span
                            key={empId}
                            className="inline-flex items-center gap-1 rounded-full bg-background border border-border-accent px-2.5 py-0.5 text-xs text-text-primary"
                          >
                            <span className="truncate max-w-[160px]">{getEmployeeName(empId)}</span>
                            <button
                              type="button"
                              onClick={() => field.onChange(selectedIds.filter((id) => id !== empId))}
                              className="text-text-secondary hover:text-text-primary"
                              aria-label="Remove employee"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                        {selectedIds.length > 6 && (
                          <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                            +{selectedIds.length - 6} more
                          </span>
                        )}
                      </div>
                    )}
                    <TranslatedError
                      fieldError={form.formState.errors.employee_ids as any}
                      translations={errT}
                    />
                  </FormItem>
                );
              }}
            />
            {!isEditMode && (
              <FormField
                control={form.control}
                name="schedule_id"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel className="flex gap-1">
                      {t.schedule || "Schedule"} <Required />
                    </FormLabel>
                    <Popover open={popoverStates.schedule} onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, schedule: open }))}>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            role="combobox"
                            aria-expanded={popoverStates.schedule}
                            className={cn(
                              "flex h-10 w-full rounded-full border border-border-grey bg-transparent px-3 text-sm font-normal shadow-none text-text-primary transition-colors hover:bg-transparent focus:outline-none focus:border-primary focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm max-w-[350px] 3xl:max-w-[450px] justify-between",
                              !field.value && "text-text-secondary"
                            )}
                            disabled={isSearchingSchedules}
                          >
                            <span className="truncate">
                              {field.value
                                ? getScheduleCode(field.value)
                                : t.placeholder_schedule || "Choose schedule"}
                            </span>
                            <ChevronDown className="ml-2 h-4 w-4 text-text-primary" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-[350px] p-0 border-none shadow-dropdown">
                        <Command>
                          <CommandInput 
                            placeholder={t.search_schedules || "Search schedules..."} 
                            className="border-none"
                            onValueChange={setScheduleSearchTerm}
                          />
                          <CommandEmpty>
                            {isSearchingSchedules && scheduleSearchTerm.length > 0
                              ? t.searching || "Searching..."
                              : t.no_schedules_found || "No schedules found"}
                          </CommandEmpty>
                          <CommandGroup className="max-h-64 overflow-auto">
                            {getFilteredSchedules().map((item: any) => (
                              <CommandItem
                                key={item.schedule_id}
                                value={item.schedule_code}
                                onSelect={() => {
                                  field.onChange(item.schedule_id);
                                  closePopover('schedule');
                                }}
                              >
                                <Check
                                  className={cn(
                                    "mr-2 h-4 w-4",
                                    field.value === item.schedule_id ? "opacity-100" : "opacity-0"
                                  )}
                                />
                                {item.schedule_code}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </Command>
                      </PopoverContent>
                    </Popover>
                    <TranslatedError
                      fieldError={form.formState.errors.schedule_id}
                      translations={errT}
                    />
                  </FormItem>
                )}
              />
            )}
            <FormField
              control={form.control}
              name="monday_schedule_id"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel className="flex gap-1">{t.monday || "Monday"}</FormLabel>
                  <Popover open={popoverStates.monday} onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, monday: open }))}>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-expanded={popoverStates.monday}
                          className={cn(
                            "flex h-10 w-full rounded-full border border-border-grey bg-transparent px-3 text-sm font-normal shadow-none text-text-primary transition-colors hover:bg-transparent focus:outline-none focus:border-primary focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm max-w-[350px] 3xl:max-w-[450px] justify-between",
                            !field.value && "text-text-secondary"
                          )}
                        >
                          <span className="truncate">
                            {field.value === null
                              ? t.nil || "None"
                              : field.value
                              ? getScheduleCode(field.value)
                              : t.placeholder_schedule || "Choose schedule"}
                          </span>
                          <ChevronDown className="ml-2 h-4 w-4 text-text-primary" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-[350px] p-0 border-none shadow-dropdown">
                      <Command>
                        <CommandInput placeholder={t.search_schedules || "Search schedules..."} className="border-none" />
                        <CommandEmpty>{t.no_schedules_found || "No schedules found"}</CommandEmpty>
                        <CommandGroup className="max-h-64 overflow-auto">
                          <CommandItem
                            value="nil-option"
                            onSelect={() => {
                              field.onChange(null);
                              closePopover('monday');
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                field.value === null ? "opacity-100" : "opacity-0"
                              )}
                            />
                            {t.nil || "None"}
                          </CommandItem>
                          {getFilteredSchedules().map((item: any) => (
                            <CommandItem
                              key={item.schedule_id}
                              value={item.schedule_code}
                              onSelect={() => {
                                field.onChange(item.schedule_id);
                                closePopover('monday');
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  field.value === item.schedule_id ? "opacity-100" : "opacity-0"
                                )}
                              />
                              {item.schedule_code}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <TranslatedError
                    fieldError={form.formState.errors.monday_schedule_id}
                    translations={errT}
                  />
                </FormItem>
              )}
            />
            
            <FormField
              control={form.control}
              name="tuesday_schedule_id"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel className="flex gap-1">{t.tuesday || "Tuesday"}</FormLabel>
                  <Popover open={popoverStates.tuesday} onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, tuesday: open }))}>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-expanded={popoverStates.tuesday}
                          className={cn(
                            "flex h-10 w-full rounded-full border border-border-grey bg-transparent px-3 text-sm font-normal shadow-none text-text-primary transition-colors hover:bg-transparent focus:outline-none focus:border-primary focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm max-w-[350px] 3xl:max-w-[450px] justify-between",
                            !field.value && "text-text-secondary"
                          )}
                        >
                          <span className="truncate">
                            {field.value === null
                              ? t.nil || "None"
                              : field.value
                              ? getScheduleCode(field.value)
                              : t.placeholder_schedule || "Choose schedule"}
                          </span>
                          <ChevronDown className="ml-2 h-4 w-4 text-text-primary" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-[350px] p-0 border-none shadow-dropdown">
                      <Command>
                        <CommandInput placeholder={t.search_schedules || "Search schedules..."} className="border-none" />
                        <CommandEmpty>{t.no_schedules_found || "No schedules found"}</CommandEmpty>
                        <CommandGroup className="max-h-64 overflow-auto">
                          <CommandItem
                            value="nil-option"
                            onSelect={() => {
                              field.onChange(null);
                              closePopover('tuesday');
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                field.value === null ? "opacity-100" : "opacity-0"
                              )}
                            />
                            {t.nil || "None"}
                          </CommandItem>
                          {getFilteredSchedules().map((item: any) => (
                            <CommandItem
                              key={item.schedule_id}
                              value={item.schedule_code}
                              onSelect={() => {
                                field.onChange(item.schedule_id);
                                closePopover('tuesday');
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  field.value === item.schedule_id ? "opacity-100" : "opacity-0"
                                )}
                              />
                              {item.schedule_code}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <TranslatedError
                    fieldError={form.formState.errors.tuesday_schedule_id}
                    translations={errT}
                  />
                </FormItem>
              )}
            />
            
            <FormField
              control={form.control}
              name="wednesday_schedule_id"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel className="flex gap-1">{t.wednesday || "Wednesday"}</FormLabel>
                  <Popover open={popoverStates.wednesday} onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, wednesday: open }))}>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-expanded={popoverStates.wednesday}
                          className={cn(
                            "flex h-10 w-full rounded-full border border-border-grey bg-transparent px-3 text-sm font-normal shadow-none text-text-primary transition-colors hover:bg-transparent focus:outline-none focus:border-primary focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm max-w-[350px] 3xl:max-w-[450px] justify-between",
                            !field.value && "text-text-secondary"
                          )}
                        >
                          <span className="truncate">
                            {field.value === null
                              ? t.nil || "None"
                              : field.value
                              ? getScheduleCode(field.value)
                              : t.placeholder_schedule || "Choose schedule"}
                          </span>
                          <ChevronDown className="ml-2 h-4 w-4 text-text-primary" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-[350px] p-0 border-none shadow-dropdown">
                      <Command>
                        <CommandInput placeholder={t.search_schedules || "Search schedules..."} className="border-none" />
                        <CommandEmpty>{t.no_schedules_found || "No schedules found"}</CommandEmpty>
                        <CommandGroup className="max-h-64 overflow-auto">
                          <CommandItem
                            value="nil-option"
                            onSelect={() => {
                              field.onChange(null);
                              closePopover('wednesday');
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                field.value === null ? "opacity-100" : "opacity-0"
                              )}
                            />
                            {t.nil || "None"}
                          </CommandItem>
                          {getFilteredSchedules().map((item: any) => (
                            <CommandItem
                              key={item.schedule_id}
                              value={item.schedule_code}
                              onSelect={() => {
                                field.onChange(item.schedule_id);
                                closePopover('wednesday');
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  field.value === item.schedule_id ? "opacity-100" : "opacity-0"
                                )}
                              />
                              {item.schedule_code}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <TranslatedError
                    fieldError={form.formState.errors.wednesday_schedule_id}
                    translations={errT}
                  />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="thursday_schedule_id"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel className="flex gap-1">{t.thursday || "Thursday"}</FormLabel>
                  <Popover open={popoverStates.thursday} onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, thursday: open }))}>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-expanded={popoverStates.thursday}
                          className={cn(
                            "flex h-10 w-full rounded-full border border-border-grey bg-transparent px-3 text-sm font-normal shadow-none text-text-primary transition-colors hover:bg-transparent focus:outline-none focus:border-primary focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm max-w-[350px] 3xl:max-w-[450px] justify-between",
                            !field.value && "text-text-secondary"
                          )}
                        >
                          <span className="truncate">
                            {field.value === null
                              ? t.nil || "None"
                              : field.value
                              ? getScheduleCode(field.value)
                              : t.placeholder_schedule || "Choose schedule"}
                          </span>
                          <ChevronDown className="ml-2 h-4 w-4 text-text-primary" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-[350px] p-0 border-none shadow-dropdown">
                      <Command>
                        <CommandInput placeholder={t.search_schedules || "Search schedules..."} className="border-none" />
                        <CommandEmpty>{t.no_schedules_found || "No schedules found"}</CommandEmpty>
                        <CommandGroup className="max-h-64 overflow-auto">
                          <CommandItem
                            value="nil-option"
                            onSelect={() => {
                              field.onChange(null);
                              closePopover('thursday');
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                field.value === null ? "opacity-100" : "opacity-0"
                              )}
                            />
                            {t.nil || "None"}
                          </CommandItem>
                          {getFilteredSchedules().map((item: any) => (
                            <CommandItem
                              key={item.schedule_id}
                              value={item.schedule_code}
                              onSelect={() => {
                                field.onChange(item.schedule_id);
                                closePopover('thursday');
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  field.value === item.schedule_id ? "opacity-100" : "opacity-0"
                                )}
                              />
                              {item.schedule_code}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <TranslatedError
                    fieldError={form.formState.errors.thursday_schedule_id}
                    translations={errT}
                  />
                </FormItem>
              )}
            />
            
            <FormField
              control={form.control}
              name="friday_schedule_id"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel className="flex gap-1">{t.friday || "Friday"}</FormLabel>
                  <Popover open={popoverStates.friday} onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, friday: open }))}>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-expanded={popoverStates.friday}
                          className={cn(
                            "flex h-10 w-full rounded-full border border-border-grey bg-transparent px-3 text-sm font-normal shadow-none text-text-primary transition-colors hover:bg-transparent focus:outline-none focus:border-primary focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm max-w-[350px] 3xl:max-w-[450px] justify-between",
                            !field.value && "text-text-secondary"
                          )}
                        >
                          <span className="truncate">
                            {field.value === null
                              ? t.nil || "None"
                              : field.value
                              ? getScheduleCode(field.value)
                              : t.placeholder_schedule || "Choose schedule"}
                          </span>
                          <ChevronDown className="ml-2 h-4 w-4 text-text-primary" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-[350px] p-0 border-none shadow-dropdown">
                      <Command>
                        <CommandInput placeholder={t.search_schedules || "Search schedules..."} className="border-none" />
                        <CommandEmpty>{t.no_schedules_found || "No schedules found"}</CommandEmpty>
                        <CommandGroup className="max-h-64 overflow-auto">
                          <CommandItem
                            value="nil-option"
                            onSelect={() => {
                              field.onChange(null);
                              closePopover('friday');
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                field.value === null ? "opacity-100" : "opacity-0"
                              )}
                            />
                            {t.nil || "None"}
                          </CommandItem>
                          {getFilteredSchedules().map((item: any) => (
                            <CommandItem
                              key={item.schedule_id}
                              value={item.schedule_code}
                              onSelect={() => {
                                field.onChange(item.schedule_id);
                                closePopover('friday');
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  field.value === item.schedule_id ? "opacity-100" : "opacity-0"
                                )}
                              />
                              {item.schedule_code}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <TranslatedError
                    fieldError={form.formState.errors.friday_schedule_id}
                    translations={errT}
                  />
                </FormItem>
              )}
            />
            
            <FormField
              control={form.control}
              name="saturday_schedule_id"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel className="flex gap-1">{t.saturday || "Saturday"}</FormLabel>
                  <Popover open={popoverStates.saturday} onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, saturday: open }))}>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-expanded={popoverStates.saturday}
                          className={cn(
                            "flex h-10 w-full rounded-full border border-border-grey bg-transparent px-3 text-sm font-normal shadow-none text-text-primary transition-colors hover:bg-transparent focus:outline-none focus:border-primary focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm max-w-[350px] 3xl:max-w-[450px] justify-between",
                            !field.value && "text-text-secondary"
                          )}
                        >
                          <span className="truncate">
                            {field.value === null
                              ? t.nil || "None"
                              : field.value
                              ? getScheduleCode(field.value)
                              : t.placeholder_schedule || "Choose schedule"}
                          </span>
                          <ChevronDown className="ml-2 h-4 w-4 text-text-primary" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-[350px] p-0 border-none shadow-dropdown">
                      <Command>
                        <CommandInput placeholder={t.search_schedules || "Search schedules..."} className="border-none" />
                        <CommandEmpty>{t.no_schedules_found || "No schedules found"}</CommandEmpty>
                        <CommandGroup className="max-h-64 overflow-auto">
                          <CommandItem
                            value="nil-option"
                            onSelect={() => {
                              field.onChange(null);
                              closePopover('saturday');
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                field.value === null ? "opacity-100" : "opacity-0"
                              )}
                            />
                            {t.nil || "None"}
                          </CommandItem>
                          {getFilteredSchedules().map((item: any) => (
                            <CommandItem
                              key={item.schedule_id}
                              value={item.schedule_code}
                              onSelect={() => {
                                field.onChange(item.schedule_id);
                                closePopover('saturday');
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  field.value === item.schedule_id ? "opacity-100" : "opacity-0"
                                )}
                              />
                              {item.schedule_code}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <TranslatedError
                    fieldError={form.formState.errors.saturday_schedule_id}
                    translations={errT}
                  />
                </FormItem>
              )}
            />
            
            <FormField
              control={form.control}
              name="sunday_schedule_id"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel className="flex gap-1">{t.sunday || "Sunday"}</FormLabel>
                  <Popover open={popoverStates.sunday} onOpenChange={(open) => setPopoverStates(prev => ({ ...prev, sunday: open }))}>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-expanded={popoverStates.sunday}
                          className={cn(
                            "flex h-10 w-full rounded-full border border-border-grey bg-transparent px-3 text-sm font-normal shadow-none text-text-primary transition-colors hover:bg-transparent focus:outline-none focus:border-primary focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm max-w-[350px] 3xl:max-w-[450px] justify-between",
                            !field.value && "text-text-secondary"
                          )}
                        >
                          <span className="truncate">
                            {field.value === null
                              ? t.nil || "None"
                              : field.value
                              ? getScheduleCode(field.value)
                              : t.placeholder_schedule || "Choose schedule"}
                          </span>
                          <ChevronDown className="ml-2 h-4 w-4 text-text-primary" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-[350px] p-0 border-none shadow-dropdown">
                      <Command>
                        <CommandInput placeholder={t.search_schedules || "Search schedules..."} className="border-none" />
                        <CommandEmpty>{t.no_schedules_found || "No schedules found"}</CommandEmpty>
                        <CommandGroup className="max-h-64 overflow-auto">
                          <CommandItem
                            value="nil-option"
                            onSelect={() => {
                              field.onChange(null);
                              closePopover('sunday');
                            }}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                field.value === null ? "opacity-100" : "opacity-0"
                              )}
                            />
                            {t.nil || "None"}
                          </CommandItem>
                          {getFilteredSchedules().map((item: any) => (
                            <CommandItem
                              key={item.schedule_id}
                              value={item.schedule_code}
                              onSelect={() => {
                                field.onChange(item.schedule_id);
                                closePopover('sunday');
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  field.value === item.schedule_id ? "opacity-100" : "opacity-0"
                                )}
                              />
                              {item.schedule_code}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  <TranslatedError
                    fieldError={form.formState.errors.sunday_schedule_id}
                    translations={errT}
                  />
                </FormItem>
              )}
            />
            
            {/* Attachment field hidden for now; re-enable by uncommenting
            <FormField
              control={form.control}
              name="attachment"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    {t.attachment || "Attachment"}
                  </FormLabel>
                  <FormControl>
                    <Input
                      className="border-0 p-0 rounded-none h-auto text-text-secondary"
                      type="file"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        field.onChange(file);
                      }}
                    />
                  </FormControl>
                  <TranslatedError
                    fieldError={form.formState.errors.attachment}
                    translations={errT}
                  />
                </FormItem>
              )}
            />
            */}
          </div>
        </div>
        {assignmentResult && assignmentResult.failures.length > 0 && (
          <div className="mx-5 mb-4 rounded-xl border border-red-300 bg-red-50/70 dark:bg-red-950/30 dark:border-red-800 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-red-700 dark:text-red-400 font-semibold text-sm">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  {assignmentResult.succeededCount > 0 ? (
                    <>
                      <span className="inline-flex items-center gap-1 text-green-700 dark:text-green-400 mr-2">
                        <CheckCircle2 className="w-4 h-4" />
                        {assignmentResult.succeededCount} succeeded
                      </span>
                      ·{" "}
                    </>
                  ) : null}
                  {assignmentResult.failures.length} assignment(s) failed
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAssignmentResult(null)}
                className="text-red-500 hover:text-red-700"
                aria-label="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-text-secondary mt-1 mb-2">
              Only the failed employees remain selected below so you can adjust and retry without duplicating succeeded assignments.
            </p>
            <div className="max-h-40 overflow-y-auto rounded-lg border border-red-200 dark:border-red-900 bg-accent">
              <table className="w-full text-xs">
                <thead className="border-b border-border-accent text-text-secondary">
                  <tr>
                    <th className="px-3 py-1.5 text-left font-semibold">Employee</th>
                    <th className="px-3 py-1.5 text-left font-semibold">Failure Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {assignmentResult.failures.map((f) => (
                    <tr key={f.employee_id} className="border-b border-border-accent/50 last:border-0">
                      <td className="px-3 py-1.5 font-medium text-text-primary whitespace-nowrap">
                        {f.employee_name}
                      </td>
                      <td className="px-3 py-1.5 text-red-600 dark:text-red-400">{f.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <div className="flex justify-end gap-2 items-center pt-2 py-5 px-5">
          <div className="flex gap-4 px-5">
            <Button
              variant={"outline"}
              type="button"
              size={"lg"}
              className="w-full"
              onClick={() => router.push("/scheduling/weekly-schedule/employee-schedule")}
            >
              {translations.buttons.cancel}
            </Button>
            <Button 
              type="submit" 
              size={"lg"} 
              className="w-full"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? selectedRowData
                  ? translations.buttons.updating
                  : translations.buttons.saving
                : selectedRowData
                ? translations.buttons.update
                : translations.buttons.save}
            </Button>
          </div>
        </div>
      </form>
    </Form>
  );
}