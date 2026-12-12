import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DatePickerProps {
  readonly id?: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly required?: boolean;
  readonly min?: string;
  readonly max?: string;
  readonly className?: string;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const SHORT_MONTH_NAMES_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const WEEKDAYS_ID = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function parseIsoDate(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

function toIsoDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDisplayDate(iso: string): string {
  const dt = parseIsoDate(iso);
  if (!dt) return '';
  return `${dt.getDate()} ${MONTH_NAMES_ID[dt.getMonth()]} ${dt.getFullYear()}`;
}

export function DatePicker({
  id,
  value,
  onChange,
  placeholder = 'Pilih tanggal',
  disabled = false,
  required = false,
  min,
  max,
  className,
}: DatePickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'days' | 'months'>('days');
  const [popoverPos, setPopoverPos] = useState<{
    top: number;
    left: number;
    width: number;
  }>({ top: 0, left: 0, width: 280 });

  const selectedDate = useMemo(() => parseIsoDate(value), [value]);
  const todayIso = useMemo(() => toIsoDate(new Date()), []);

  const [viewYear, setViewYear] = useState<number>(
    () => selectedDate?.getFullYear() ?? new Date().getFullYear(),
  );
  const [viewMonth, setViewMonth] = useState<number>(
    () => selectedDate?.getMonth() ?? new Date().getMonth(),
  );

  // Sync calendar view when value changes externally (e.g. quick duration buttons)
  useEffect(() => {
    if (selectedDate) {
      setViewYear(selectedDate.getFullYear());
      setViewMonth(selectedDate.getMonth());
    }
  }, [selectedDate]);

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const panelWidth = Math.max(276, Math.min(312, rect.width));
      const panelHeight = 312;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUpward = spaceBelow < panelHeight && rect.top > panelHeight;
      const top = openUpward
        ? Math.max(8, rect.top - panelHeight - 6)
        : Math.min(window.innerHeight - panelHeight - 8, rect.bottom + 6);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - panelWidth - 8));
      setPopoverPos({ top, left, width: panelWidth });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setMode('days');
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        setMode('days');
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    // Monday = 0 ... Sunday = 6
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const gridStart = new Date(viewYear, viewMonth, 1 - startOffset);

    return Array.from({ length: 42 }, (_, idx) => {
      const cellDate = new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + idx,
      );
      const iso = toIsoDate(cellDate);
      const inCurrentMonth = cellDate.getMonth() === viewMonth;
      const isDisabled = Boolean((min && iso < min) || (max && iso > max));
      return {
        iso,
        day: cellDate.getDate(),
        inCurrentMonth,
        isToday: iso === todayIso,
        isSelected: iso === value,
        isDisabled,
      };
    });
  }, [viewYear, viewMonth, todayIso, value, min, max]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectIso = (iso: string) => {
    onChange(iso);
    setOpen(false);
    setMode('days');
  };

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      <input
        type="text"
        tabIndex={-1}
        aria-hidden="true"
        required={required}
        value={value}
        onChange={() => {}}
        className="pointer-events-none absolute inset-x-0 bottom-0 h-0 w-full opacity-0"
      />
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => !prev);
          setMode('days');
        }}
        className={cn(
          'flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-1 text-left text-xs text-foreground shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          !value && 'text-muted-foreground',
        )}
      >
        <span className="flex items-center gap-2 truncate">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{value ? formatDisplayDate(value) : placeholder}</span>
        </span>
        {value && !required && !disabled ? (
          <span
            role="button"
            tabIndex={0}
            aria-label="Hapus tanggal"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onChange('');
              }
            }}
            className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-3 w-3" />
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Pilih tanggal"
          style={{
            position: 'fixed',
            top: popoverPos.top,
            left: popoverPos.left,
            width: popoverPos.width,
            zIndex: 100,
          }}
          className="rounded-lg border border-border bg-card p-3 text-card-foreground shadow-2xl"
        >
          {/* Calendar Header */}
          <div className="mb-2.5 flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={mode === 'days' ? handlePrevMonth : () => setViewYear((y) => y - 1)}
              aria-label={mode === 'days' ? 'Bulan sebelumnya' : 'Tahun sebelumnya'}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setMode((m) => (m === 'days' ? 'months' : 'days'))}
              className="rounded-md px-2 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
            >
              {mode === 'days' ? `${MONTH_NAMES_ID[viewMonth]} ${viewYear}` : `Tahun ${viewYear}`}
            </button>

            <button
              type="button"
              onClick={mode === 'days' ? handleNextMonth : () => setViewYear((y) => y + 1)}
              aria-label={mode === 'days' ? 'Bulan berikutnya' : 'Tahun berikutnya'}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {mode === 'months' ? (
            <div className="grid grid-cols-3 gap-1.5 py-1">
              {SHORT_MONTH_NAMES_ID.map((mName, idx) => {
                const active = idx === viewMonth;
                return (
                  <button
                    key={mName}
                    type="button"
                    onClick={() => {
                      setViewMonth(idx);
                      setMode('days');
                    }}
                    className={cn(
                      'rounded-md py-2 text-xs font-medium transition-colors',
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground hover:bg-muted',
                    )}
                  >
                    {mName}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <div className="mb-1 grid grid-cols-7 gap-0.5 text-center">
                {WEEKDAYS_ID.map((day) => (
                  <div key={day} className="py-1 text-[10px] font-medium text-muted-foreground">
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-0.5">
                {calendarCells.map((cell) => (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={cell.isDisabled}
                    onClick={() => handleSelectIso(cell.iso)}
                    className={cn(
                      'flex h-7 w-full items-center justify-center rounded-md text-[11px] transition-colors',
                      cell.isSelected
                        ? 'bg-primary font-semibold text-primary-foreground'
                        : cell.isToday
                          ? 'border border-primary/50 font-semibold text-primary hover:bg-muted'
                          : cell.inCurrentMonth
                            ? 'text-foreground hover:bg-muted'
                            : 'text-muted-foreground/45 hover:bg-muted/50',
                      cell.isDisabled && 'cursor-not-allowed opacity-35 hover:bg-transparent',
                    )}
                  >
                    {cell.day}
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Footer */}
          <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2 text-[11px]">
            <button
              type="button"
              onClick={() => handleSelectIso(todayIso)}
              className="font-medium text-primary hover:underline"
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setMode('days');
              }}
              className="text-muted-foreground hover:text-foreground"
            >
              Tutup
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
