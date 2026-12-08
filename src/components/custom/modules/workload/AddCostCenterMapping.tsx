"use client";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Button } from "@/src/components/ui/button";
import { Checkbox } from "@/src/components/ui/checkbox";
import { Calendar } from "@/src/components/ui/calendar";
import { CalendarIcon } from "@/src/icons/icons";
import { format } from "date-fns";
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
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
} from "@/src/components/ui/form";
import Required from "@/src/components/ui/required";
import { useLanguage } from "@/src/providers/LanguageProvider";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  addBasatinEmployeeLocationMappingRequest,
  addBulkBasatinEmployeeLocationMappingRequest,
  editBasatinEmployeeLocationMappingRequest,
} from "@/src/lib/apiHandler";
import { useFetchAllEntity } from "@/src/hooks/useFetchAllEntity";
import { useDebounce } from "@/src/hooks/useDebounce";
import { useShowToast } from "@/src/utils/toastHelper";
import TranslatedError from "@/src/utils/translatedError";
import { ChevronDown, Check } from "lucide-react";
import { cn } from "@/src/lib/utils";

const formSchema = z
  .object({
    employee_number: z.string().min(1, { message: "employee_number_required" }),
    cost_codes: z.array(z.string()).min(1, { message: "cost_code_required" }),
    from_date: z.string().optional(),
    to_date: z.string().optional(),
    active_flag: z.boolean().default(true),
  })
  .refine(
    (data) => {
      if (data.from_date && data.to_date) {
        return new Date(data.to_date) >= new Date(data.from_date);
      }
      return true;
    },
    {
      message: "to_date_invalid",
      path: ["to_date"],
    }
  );

type FormValues = z.infer<typeof formSchema>;

function getEmployeeFirstName(emp: any, language: string) {
  if (!emp) return "";
  if (language === "ar") {
    return (emp.name_arb || emp.firstname_arb || emp.name_eng || emp.firstname_eng || "").trim();
  }
  return (emp.name_eng || emp.firstname_eng || emp.name_arb || emp.firstname_arb || "").trim();
}

function getEmployeeDisplay(emp: any, language: string) {
  if (!emp) return "";
  const empNo = emp.emp_no || emp.employee_number || "";
  const firstName = getEmployeeFirstName(emp, language);
  if (empNo && firstName) return `${empNo} - ${firstName}`;
  return firstName || empNo;
}

const parseDateString = (dateVal: string | null | undefined): Date | undefined => {
  if (!dateVal) return undefined;
  try {
    const str = String(dateVal).trim();
    if (!str || str === "-") return undefined;

    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
      const parts = str.split("T")[0].split("-").map(Number);
      const d = new Date(parts[0], parts[1] - 1, parts[2]);
      return isNaN(d.getTime()) ? undefined : d;
    }

    const d = new Date(str);
    return isNaN(d.getTime()) ? undefined : d;
  } catch {
    return undefined;
  }
};

const formatDateForInput = (dateVal: string | null | undefined) => {
  const d = parseDateString(dateVal);
  if (!d) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const formatDateDisplay = (dateVal: string | null | undefined): string | null => {
  const d = parseDateString(dateVal);
  if (!d) return null;
  try {
    return format(d, "dd/MM/yyyy");
  } catch {
    return null;
  }
};

export default function AddCostCenterMapping({
  on_open_change,
  selectedRowData,
  onSave,
}: {
  on_open_change: (open: boolean) => void;
  selectedRowData?: any;
  onSave: (id: string | null, newData: any) => void;
}) {
  const { language, translations } = useLanguage();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [empOpen, setEmpOpen] = useState(false);
  const [costCodeOpen, setCostCodeOpen] = useState(false);
  const [popoverStates, setPopoverStates] = useState({
    fromDate: false,
    toDate: false,
  });

  const [empSearch, setEmpSearch] = useState("");
  const debouncedEmpSearch = useDebounce(empSearch, 300);

  const [costCodeSearch, setCostCodeSearch] = useState("");
  const debouncedCostCodeSearch = useDebounce(costCodeSearch, 300);

  const [selectedCostCodeMap, setSelectedCostCodeMap] = useState<Record<string, any>>({});

  const queryClient = useQueryClient();
  const showToast = useShowToast();
  const t = translations?.modules?.workload || {};
  const errT = translations?.formErrors || {};

  // Fetch cost codes with limit=10 and search term
  const { data: costCodesResponse, isLoading: isLoadingCostCodes } = useFetchAllEntity(
    "cost-code-master",
    {
      searchParams: {
        limit: "10",
        offset: "1",
        ...(debouncedCostCodeSearch && { search: debouncedCostCodeSearch }),
      },
    }
  );

  const costCodesList = Array.isArray(costCodesResponse?.data) ? costCodesResponse.data : [];

  // Cache cost codes so selected labels persist across searches
  useEffect(() => {
    if (costCodesList.length > 0) {
      setSelectedCostCodeMap((prev) => {
        const next = { ...prev };
        costCodesList.forEach((cc: any) => {
          if (cc.cost_code) {
            next[String(cc.cost_code)] = cc;
          }
        });
        return next;
      });
    }
  }, [costCodesList]);

  // Fetch employees with limit=10, organization_id=25, and search term
  const { data: employeesResponse, isLoading: isLoadingEmployees } = useFetchAllEntity("employee", {
    searchParams: {
      limit: "10",
      offset: "1",
      organization_id: "25",
      ...(debouncedEmpSearch && { search: debouncedEmpSearch }),
    },
  });

  const employeesList = Array.isArray(employeesResponse?.data) ? employeesResponse.data : [];

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      employee_number: "",
      cost_codes: [],
      from_date: "",
      to_date: "",
      active_flag: true,
    },
  });

  useEffect(() => {
    if (selectedRowData) {
      const costCodeStr = selectedRowData.cost_code ? String(selectedRowData.cost_code) : "";
      form.reset({
        employee_number: selectedRowData.employee_number ?? selectedRowData.employee?.emp_no ?? "",
        cost_codes: costCodeStr ? [costCodeStr] : [],
        from_date: formatDateForInput(selectedRowData.from_date),
        to_date: formatDateForInput(selectedRowData.to_date),
        active_flag: selectedRowData.active_flag ?? true,
      });
    } else {
      form.reset({
        employee_number: "",
        cost_codes: [],
        from_date: "",
        to_date: "",
        active_flag: true,
      });
    }
  }, [selectedRowData, form]);

  const handleMutationError = (error: any) => {
    if (error?.response?.status === 409) {
      showToast("error", error?.response?.data?.message || "Mapping already exists");
    } else {
      showToast("error", error?.response?.data?.message || "formsubmission_error");
    }
  };

  const addSingleMutation = useMutation({
    mutationFn: addBasatinEmployeeLocationMappingRequest,
    onSuccess: (res) => {
      showToast("success", "add_ifm_mapping_success");
      queryClient.invalidateQueries({ queryKey: ["basatin-employee-location-mapping"] });
      onSave(null, res.data);
      on_open_change(false);
    },
    onError: handleMutationError,
  });

  const addBulkMutation = useMutation({
    mutationFn: addBulkBasatinEmployeeLocationMappingRequest,
    onSuccess: (res) => {
      showToast("success", "add_ifm_mapping_success");
      queryClient.invalidateQueries({ queryKey: ["basatin-employee-location-mapping"] });
      onSave(null, res.data);
      on_open_change(false);
    },
    onError: handleMutationError,
  });

  const editMutation = useMutation({
    mutationFn: editBasatinEmployeeLocationMappingRequest,
    onSuccess: (res, variables) => {
      showToast("success", "update_ifm_mapping_success");
      queryClient.invalidateQueries({ queryKey: ["basatin-employee-location-mapping"] });
      onSave(variables.mapping_id.toString(), res.data || variables);
      on_open_change(false);
    },
    onError: handleMutationError,
  });

  async function onSubmit(values: FormValues) {
    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      const empNumber = values.employee_number.trim();
      const fromDate = values.from_date ? values.from_date : undefined;
      const toDate = values.to_date ? values.to_date : undefined;

      if (selectedRowData) {
        const id = selectedRowData.mapping_id || selectedRowData.id;
        editMutation.mutate({
          mapping_id: Number(id),
          employee_number: empNumber,
          cost_code: values.cost_codes[0].trim(),
          from_date: values.from_date ? values.from_date : null,
          to_date: values.to_date ? values.to_date : null,
          active_flag: values.active_flag,
        });
      } else if (values.cost_codes.length === 1) {
        addSingleMutation.mutate({
          employee_number: empNumber,
          cost_code: values.cost_codes[0].trim(),
          from_date: fromDate,
          to_date: toDate,
          active_flag: values.active_flag,
        });
      } else {
        addBulkMutation.mutate({
          items: values.cost_codes.map((cc) => ({
            employee_number: empNumber,
            cost_code: cc.trim(),
            from_date: fromDate,
            to_date: toDate,
            active_flag: values.active_flag,
          })),
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)}>
        <div className="flex flex-col gap-6 pt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 min-w-0">
            {/* Searchable Employee Combobox */}
            <FormField
              control={form.control}
              name="employee_number"
              render={({ field }) => {
                const selectedEmp = employeesList.find(
                  (e: any) => (e.emp_no || e.employee_number) === field.value
                );
                let triggerLabel = field.value || (t.placeholder_employee_number || "Select employee");
                if (selectedEmp) {
                  triggerLabel = getEmployeeDisplay(selectedEmp, language);
                } else if (
                  selectedRowData?.employee &&
                  (selectedRowData.employee.emp_no === field.value ||
                    selectedRowData.employee_number === field.value)
                ) {
                  triggerLabel = getEmployeeDisplay(
                    {
                      ...selectedRowData.employee,
                      employee_number: selectedRowData.employee_number,
                    },
                    language
                  );
                }

                return (
                  <FormItem className="flex flex-col min-w-0">
                    <FormLabel>
                      {t.employee_number || "Employee Number"}
                      <Required />
                    </FormLabel>
                    <Popover open={empOpen} onOpenChange={setEmpOpen}>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            role="combobox"
                            aria-expanded={empOpen}
                            disabled={isLoadingEmployees}
                            className={cn(
                              "flex h-10 w-full rounded-full border border-border-grey bg-transparent px-3 text-sm font-normal shadow-none text-text-primary transition-colors hover:bg-transparent focus:outline-none focus:border-primary focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50 justify-between",
                              !field.value && "text-text-secondary"
                            )}
                          >
                            <span className="truncate">{triggerLabel}</span>
                            <ChevronDown className="ml-2 h-4 w-4 text-text-primary shrink-0" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent
                        className="w-[300px] sm:w-[380px] p-0 border-none shadow-dropdown bg-accent z-[100]"
                        align="start"
                        onWheel={(e) => e.stopPropagation()}
                        onTouchMove={(e) => e.stopPropagation()}
                      >
                        <Command shouldFilter={false} className="w-full">
                          <CommandInput
                            value={empSearch}
                            onValueChange={(val) => setEmpSearch(val)}
                            placeholder={
                              t.placeholder_search_employee || "Search employee name or number..."
                            }
                            className="border-none"
                          />
                          <CommandList
                            className="max-h-60 overflow-y-auto [scrollbar-width:auto] pr-1"
                            onWheel={(e) => e.stopPropagation()}
                            onTouchMove={(e) => e.stopPropagation()}
                          >
                            <CommandEmpty className="p-4 text-sm text-text-secondary text-center">
                              {isLoadingEmployees
                                ? "Searching..."
                                : t.no_employees_found || "No employees found."}
                            </CommandEmpty>
                            <CommandGroup>
                              {employeesList.map((emp: any) => {
                                const empNo = emp.emp_no || emp.employee_number || "";
                                const displayLabel = getEmployeeDisplay(emp, language);
                                const isSelected = field.value === empNo;
                                return (
                                  <CommandItem
                                    key={emp.employee_id || empNo}
                                    value={empNo}
                                    onSelect={() => {
                                      field.onChange(empNo);
                                      setEmpOpen(false);
                                    }}
                                    className="cursor-pointer flex items-center justify-between py-2 px-3 hover:bg-backdrop"
                                  >
                                    <div className="flex items-center gap-2 truncate">
                                      <Check
                                        className={cn(
                                          "h-4 w-4 text-primary shrink-0",
                                          isSelected ? "opacity-100" : "opacity-0"
                                        )}
                                      />
                                      <span className="truncate font-medium">{displayLabel}</span>
                                    </div>
                                  </CommandItem>
                                );
                              })}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                    <TranslatedError
                      fieldError={form.formState.errors.employee_number}
                      translations={errT}
                    />
                  </FormItem>
                );
              }}
            />

            {/* Searchable Cost Code Combobox (Multi-select on create, single-select on edit) */}
            <FormField
              control={form.control}
              name="cost_codes"
              render={({ field }) => {
                const selectedCodes = field.value || [];
                const getCostCodeLabel = (code: string) => {
                  const cc =
                    selectedCostCodeMap[code] ||
                    costCodesList.find((c: any) => String(c.cost_code) === code);
                  if (!cc) return code;
                  return cc.cost_center ? `${cc.cost_code} - ${cc.cost_center}` : cc.cost_code;
                };

                let triggerLabel = t.placeholder_cost_code || "Select cost code(s)";
                if (selectedCodes.length === 1) {
                  triggerLabel = getCostCodeLabel(selectedCodes[0]);
                } else if (selectedCodes.length > 1) {
                  const firstLabel = getCostCodeLabel(selectedCodes[0]);
                  triggerLabel = `${firstLabel} (+${selectedCodes.length - 1} more)`;
                }

                const toggleCostCode = (codeStr: string) => {
                  if (selectedRowData) {
                    field.onChange([codeStr]);
                    setCostCodeOpen(false);
                    return;
                  }
                  if (selectedCodes.includes(codeStr)) {
                    field.onChange(selectedCodes.filter((item) => item !== codeStr));
                  } else {
                    field.onChange([...selectedCodes, codeStr]);
                  }
                };

                return (
                  <FormItem className="flex flex-col min-w-0">
                    <FormLabel>
                      {t.cost_code || "Cost Code"}
                      <Required />
                    </FormLabel>
                    <Popover open={costCodeOpen} onOpenChange={setCostCodeOpen}>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            role="combobox"
                            aria-expanded={costCodeOpen}
                            disabled={isLoadingCostCodes}
                            className={cn(
                              "flex h-10 w-full rounded-full border border-border-grey bg-transparent px-3 text-sm font-normal shadow-none text-text-primary transition-colors hover:bg-transparent focus:outline-none focus:border-primary focus:ring-0 disabled:cursor-not-allowed disabled:opacity-50 justify-between",
                              selectedCodes.length === 0 && "text-text-secondary"
                            )}
                          >
                            <span className="truncate">{triggerLabel}</span>
                            <ChevronDown className="ml-2 h-4 w-4 text-text-primary shrink-0" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent
                        className="w-[300px] sm:w-[380px] p-0 border-none shadow-dropdown bg-accent z-[100]"
                        align="start"
                        onWheel={(e) => e.stopPropagation()}
                        onTouchMove={(e) => e.stopPropagation()}
                      >
                        <Command shouldFilter={false} className="w-full">
                          <CommandInput
                            value={costCodeSearch}
                            onValueChange={(val) => setCostCodeSearch(val)}
                            placeholder={
                              t.placeholder_search_cost_code || "Search cost code or cost center..."
                            }
                            className="border-none"
                          />
                          <CommandList
                            className="max-h-60 overflow-y-auto [scrollbar-width:auto] pr-1"
                            onWheel={(e) => e.stopPropagation()}
                            onTouchMove={(e) => e.stopPropagation()}
                          >
                            <CommandEmpty className="p-4 text-sm text-text-secondary text-center">
                              {isLoadingCostCodes
                                ? "Searching..."
                                : t.no_cost_codes_found || "No cost codes found."}
                            </CommandEmpty>
                            <CommandGroup>
                              {costCodesList
                                .filter((cc: any) => Boolean(cc.cost_code))
                                .map((cc: any) => {
                                  const codeStr = String(cc.cost_code);
                                  const label = cc.cost_center
                                    ? `${cc.cost_code} - ${cc.cost_center}`
                                    : cc.cost_code;
                                  const isSelected = selectedCodes.includes(codeStr);
                                  return (
                                    <CommandItem
                                      key={cc.id || codeStr}
                                      value={codeStr}
                                      onSelect={() => toggleCostCode(codeStr)}
                                      className="cursor-pointer flex items-center gap-3 py-2 px-3 hover:bg-backdrop"
                                    >
                                      {selectedRowData ? (
                                        <Check
                                          className={cn(
                                            "h-4 w-4 text-primary shrink-0",
                                            isSelected ? "opacity-100" : "opacity-0"
                                          )}
                                        />
                                      ) : (
                                        <Checkbox
                                          checked={isSelected}
                                          onCheckedChange={() => toggleCostCode(codeStr)}
                                        />
                                      )}
                                      <span className="truncate font-medium">{label}</span>
                                    </CommandItem>
                                  );
                                })}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                    <TranslatedError
                      fieldError={form.formState.errors.cost_codes}
                      translations={errT}
                    />
                  </FormItem>
                );
              }}
            />

            {/* From Date (Calendar Component) */}
            <FormField
              control={form.control}
              name="from_date"
              render={({ field }) => {
                const formattedDate = formatDateDisplay(field.value);
                const selectedDate = parseDateString(field.value);

                return (
                  <FormItem className="min-w-0">
                    <FormLabel>{t.from_date || "From Date"}</FormLabel>
                    <Popover
                      open={popoverStates.fromDate}
                      onOpenChange={(open) =>
                        setPopoverStates((prev) => ({ ...prev, fromDate: open }))
                      }
                    >
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            size="lg"
                            className={cn(
                              "w-full bg-accent px-3 flex justify-between items-center text-text-primary text-sm font-normal overflow-hidden",
                              !field.value && "text-muted-foreground"
                            )}
                          >
                            <span className="truncate">
                              {formattedDate ? formattedDate : (t.placeholder_date || "Choose date")}
                            </span>
                            <CalendarIcon className="shrink-0" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0 z-[100]" align="start">
                        <Calendar
                          mode="single"
                          selected={selectedDate}
                          onSelect={(date) => {
                            if (date) {
                              const yyyy = date.getFullYear();
                              const mm = String(date.getMonth() + 1).padStart(2, "0");
                              const dd = String(date.getDate()).padStart(2, "0");
                              field.onChange(`${yyyy}-${mm}-${dd}`);
                            } else {
                              field.onChange("");
                            }
                            setPopoverStates((prev) => ({ ...prev, fromDate: false }));
                          }}
                        />
                      </PopoverContent>
                    </Popover>
                  </FormItem>
                );
              }}
            />

            {/* To Date (Calendar Component) */}
            <FormField
              control={form.control}
              name="to_date"
              render={({ field }) => {
                const formattedDate = formatDateDisplay(field.value);
                const selectedDate = parseDateString(field.value);

                return (
                  <FormItem className="min-w-0">
                    <FormLabel>{t.to_date || "To Date"}</FormLabel>
                    <Popover
                      open={popoverStates.toDate}
                      onOpenChange={(open) =>
                        setPopoverStates((prev) => ({ ...prev, toDate: open }))
                      }
                    >
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            size="lg"
                            className={cn(
                              "w-full bg-accent px-3 flex justify-between items-center text-text-primary text-sm font-normal overflow-hidden",
                              !field.value && "text-muted-foreground"
                            )}
                          >
                            <span className="truncate">
                              {formattedDate ? formattedDate : (t.placeholder_date || "Choose date")}
                            </span>
                            <CalendarIcon className="shrink-0" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0 z-[100]" align="start">
                        <Calendar
                          mode="single"
                          selected={selectedDate}
                          onSelect={(date) => {
                            if (date) {
                              const yyyy = date.getFullYear();
                              const mm = String(date.getMonth() + 1).padStart(2, "0");
                              const dd = String(date.getDate()).padStart(2, "0");
                              field.onChange(`${yyyy}-${mm}-${dd}`);
                            } else {
                              field.onChange("");
                            }
                            setPopoverStates((prev) => ({ ...prev, toDate: false }));
                          }}
                        />
                      </PopoverContent>
                    </Popover>
                    <TranslatedError
                      fieldError={form.formState.errors.to_date}
                      translations={errT}
                    />
                  </FormItem>
                );
              }}
            />

            {/* Active Flag */}
            <FormField
              control={form.control}
              name="active_flag"
              render={({ field }) => (
                <FormItem className="flex items-center gap-3 space-y-0 pt-6">
                  <FormControl>
                    <Checkbox
                      checked={field.value}
                      onCheckedChange={(checked) => field.onChange(!!checked)}
                    />
                  </FormControl>
                  <FormLabel className="cursor-pointer font-normal">
                    {t.active_flag || "Active"}
                  </FormLabel>
                </FormItem>
              )}
            />
          </div>

          <div className="flex justify-end gap-2 items-center py-2">
            <div className="flex gap-4">
              <Button
                variant="outline"
                type="button"
                size="lg"
                className="w-full"
                onClick={() => on_open_change(false)}
              >
                {translations?.buttons?.cancel || "Cancel"}
              </Button>
              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? selectedRowData
                    ? translations?.buttons?.updating || "Updating..."
                    : translations?.buttons?.saving || "Saving..."
                  : selectedRowData
                  ? translations?.buttons?.update || "Update"
                  : translations?.buttons?.save || "Save"}
              </Button>
            </div>
          </div>
        </div>
      </form>
    </Form>
  );
}
