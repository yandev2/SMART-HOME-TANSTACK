import { useState, type ReactNode } from 'react';
import { Filter, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { FormDialog } from '@/components/shared/form-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface TableFilterBarProps {
  searchValue?: string | undefined;
  onSearchChange?: ((value: string) => void) | undefined;
  searchPlaceholder?: string | undefined;
  activeFilterCount: number;
  onReset: () => void;
  resultSummary?: string | undefined;
  children?: ReactNode;
  filterModalContent?: ReactNode;
  filterModalTitle?: string | undefined;
  filterModalDescription?: string | undefined;
  filterModalCount?: number | undefined;
  filterModalWidthClassName?: string | undefined;
  onResetModalFilters?: (() => void) | undefined;
  className?: string | undefined;
}

export function TableFilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Cari data...',
  activeFilterCount,
  onReset,
  resultSummary,
  children,
  filterModalContent,
  filterModalTitle = 'Filter Data',
  filterModalDescription = 'Sesuaikan kriteria penyaringan data pada tabel.',
  filterModalCount = 0,
  filterModalWidthClassName = 'max-w-2xl',
  onResetModalFilters,
  className,
}: TableFilterBarProps) {
  const [modalOpen, setModalOpen] = useState(false);

  return (
    <>
      <div
        role="search"
        aria-label="Filter tabel"
        className={cn('rounded-lg border border-border bg-card/80 p-3 shadow-2xs', className)}
      >
        <div className="flex flex-wrap items-center gap-2">
          {onSearchChange !== undefined ? (
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                type="text"
                inputMode="search"
                name="table-search"
                aria-label={searchPlaceholder}
                value={searchValue ?? ''}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="h-9 pl-8 pr-8 text-xs"
              />
              {searchValue ? (
                <button
                  type="button"
                  aria-label="Hapus kata kunci pencarian"
                  onClick={() => onSearchChange('')}
                  className="absolute right-2 top-2 rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          ) : null}

          {filterModalContent ? (
            <Button
              type="button"
              variant={filterModalCount > 0 ? 'default' : 'outline'}
              size="sm"
              className="h-9 gap-1.5"
              onClick={() => setModalOpen(true)}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filter</span>
              {filterModalCount > 0 ? (
                <span className="ml-0.5 inline-flex min-w-[18px] items-center justify-center rounded bg-background/20 px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums">
                  {filterModalCount}
                </span>
              ) : null}
            </Button>
          ) : null}

          {children}

          <div className="ml-auto flex items-center gap-2">
            {resultSummary ? (
              <span className="hidden text-[11px] text-muted-foreground md:inline">
                {resultSummary}
              </span>
            ) : null}

            {activeFilterCount > 0 ? (
              <>
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  <Filter className="h-3 w-3" />
                  {activeFilterCount} filter aktif
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                  onClick={onReset}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {filterModalContent ? (
        <FormDialog
          open={modalOpen}
          onOpenChange={setModalOpen}
          title={filterModalTitle}
          description={filterModalDescription}
          widthClassName={filterModalWidthClassName}
        >
          <div className="space-y-4">
            {filterModalContent}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => (onResetModalFilters ?? onReset)()}
                disabled={filterModalCount === 0}
              >
                Reset Semua Filter
              </Button>
              <Button type="button" size="sm" onClick={() => setModalOpen(false)}>
                Terapkan Filter{resultSummary ? ` (${resultSummary})` : ''}
              </Button>
            </div>
          </div>
        </FormDialog>
      ) : null}
    </>
  );
}
