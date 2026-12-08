"use client";
import React, { useState, useEffect } from "react";
import { Button } from "@/src/components/ui/button";
import { Checkbox } from "@/src/components/ui/checkbox";
import { Input } from "@/src/components/ui/input";
import { useFetchAllEntity } from "@/src/hooks/useFetchAllEntity";
import { useDebounce } from "@/src/hooks/useDebounce";
import { useLanguage } from "@/src/providers/LanguageProvider";
import { Search } from "lucide-react";

export default function FilterCostCenterMapping({
  modal_props,
  selectedCostCode,
  onApplyFilter,
}: {
  modal_props?: { open?: boolean; on_open_change?: (open: boolean) => void };
  selectedCostCode: string;
  onApplyFilter: (costCode: string) => void;
}) {
  const { translations } = useLanguage();
  const t = translations?.modules?.workload || {};

  const [tempSelected, setTempSelected] = useState<string>(selectedCostCode || "");
  const [searchValue, setSearchValue] = useState<string>("");
  const debouncedSearchValue = useDebounce(searchValue, 300);

  useEffect(() => {
    setTempSelected(selectedCostCode || "");
  }, [selectedCostCode]);

  const { data: costCodesResponse, isLoading } = useFetchAllEntity("cost-code-master", {
    searchParams: {
      limit: "10",
      offset: "1",
      ...(debouncedSearchValue && { search: debouncedSearchValue }),
    },
  });

  const costCodes = Array.isArray(costCodesResponse?.data) ? costCodesResponse.data : [];

  const handleToggle = (code: string) => {
    setTempSelected((prev) => (prev === code ? "" : code));
  };

  const handleClear = () => {
    setTempSelected("");
  };

  const handleApply = () => {
    onApplyFilter(tempSelected);
    modal_props?.on_open_change?.(false);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="text-sm font-medium text-text-primary">
        {t.filter_by_cost_code || "Filter by Cost Code"}
      </div>

      {/* Search Filter Input */}
      <div className="relative w-full">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-text-secondary" />
        <Input
          type="text"
          value={searchValue}
          onChange={(e) => setSearchValue(e.target.value)}
          placeholder={t.placeholder_search_cost_code || "Search cost code or cost center..."}
          className="pl-9 h-9 rounded-full border border-border-grey bg-transparent text-sm text-text-primary focus:outline-none focus:border-primary"
        />
      </div>

      {/* Cost Code options list */}
      {isLoading ? (
        <div className="py-6 text-center text-sm text-text-secondary">Searching cost codes...</div>
      ) : costCodes.length === 0 ? (
        <div className="py-6 text-center text-sm text-text-secondary">No cost codes found</div>
      ) : (
        <div
          className="max-h-60 overflow-y-auto [scrollbar-width:auto] pr-2 flex flex-col gap-1 border border-border-grey p-2 rounded-xl"
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
        >
          {costCodes
            .filter((cc: any) => Boolean(cc.cost_code))
            .map((cc: any) => {
              const code = String(cc.cost_code);
              const isChecked = tempSelected === code;
              return (
                <label
                  key={cc.id || code}
                  className="flex items-center gap-3 cursor-pointer hover:bg-backdrop p-2 rounded-lg transition text-text-primary"
                >
                  <Checkbox
                    checked={isChecked}
                    onCheckedChange={() => handleToggle(code)}
                  />
                  <span className="text-sm font-medium truncate">
                    {cc.cost_center ? `${cc.cost_code} - ${cc.cost_center}` : cc.cost_code}
                  </span>
                </label>
              );
            })}
        </div>
      )}

      {/* Footer Actions */}
      <div className="flex justify-end gap-3 pt-2 border-t border-border-grey">
        <Button
          type="button"
          variant="outline"
          onClick={handleClear}
          disabled={!tempSelected}
        >
          {translations?.buttons?.clear_filters || "Clear Filters"}
        </Button>
        <Button type="button" onClick={handleApply}>
          {translations?.buttons?.apply_filters || "Apply Filters"}
        </Button>
      </div>
    </div>
  );
}
