import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { getPageNumbers } from "@/utils/pagination";

const PAGE_SIZES = [10, 20, 30, 40, 50] as const;

/**
 * 表格分页（shadcn-admin 的 DataTablePagination）：左侧每页条数，右侧“第 x / y 页”、
 * 首页 / 上一页 / 页码 / 下一页 / 末页。页码从 1 开始。
 */
function DataTablePagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  className,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  className?: string;
}) {
  const { t } = useTranslation("admin");
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const pageNumbers = getPageNumbers(page, totalPages);
  const canPrev = page > 1;
  const canNext = page < totalPages;

  return (
    <div
      data-slot="data-table-pagination"
      className={cn(
        "flex flex-col-reverse items-center justify-between gap-4 px-2 sm:flex-row",
        className,
      )}
    >
      <div className="flex w-full items-center justify-between sm:w-auto sm:justify-start sm:gap-6">
        <div className="flex items-center gap-2">
          <Select
            value={String(pageSize)}
            onValueChange={(value) => value && onPageSizeChange(Number(value))}
          >
            <SelectTrigger className="h-8 w-[4.5rem]" aria-label={t("shared.pageSize")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent side="top" alignItemWithTrigger={false}>
              {PAGE_SIZES.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="hidden text-sm font-medium sm:block">{t("shared.pageSize")}</p>
        </div>
        <span className="text-muted-foreground text-sm tabular-nums">
          {t("shared.totalItems", { total })}
        </span>
      </div>

      <div className="flex items-center gap-4 lg:gap-8">
        <div className="flex min-w-24 items-center justify-center text-sm font-medium tabular-nums">
          {t("shared.pageOf", { page, totalPages })}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="size-8 p-0 max-md:hidden"
            onClick={() => onPageChange(1)}
            disabled={!canPrev}
          >
            <span className="sr-only">{t("shared.firstPage")}</span>
            <ChevronsLeft />
          </Button>
          <Button
            variant="outline"
            className="size-8 p-0"
            onClick={() => onPageChange(page - 1)}
            disabled={!canPrev}
          >
            <span className="sr-only">{t("shared.previousPage")}</span>
            <ChevronLeft />
          </Button>
          {pageNumbers.map((number, index) =>
            number === "..." ? (
              <span
                key={`dots-${index}`}
                className="text-muted-foreground px-1 text-sm max-sm:hidden"
              >
                …
              </span>
            ) : (
              <Button
                key={number}
                variant={page === number ? "default" : "outline"}
                className="h-8 min-w-8 px-2 max-sm:hidden"
                onClick={() => onPageChange(number)}
              >
                <span className="sr-only">{t("shared.pageOf", { page: number, totalPages })}</span>
                {number}
              </Button>
            ),
          )}
          <Button
            variant="outline"
            className="size-8 p-0"
            onClick={() => onPageChange(page + 1)}
            disabled={!canNext}
          >
            <span className="sr-only">{t("shared.nextPage")}</span>
            <ChevronRight />
          </Button>
          <Button
            variant="outline"
            className="size-8 p-0 max-md:hidden"
            onClick={() => onPageChange(totalPages)}
            disabled={!canNext}
          >
            <span className="sr-only">{t("shared.lastPage")}</span>
            <ChevronsRight />
          </Button>
        </div>
      </div>
    </div>
  );
}

export { DataTablePagination, getPageNumbers, PAGE_SIZES };
