import type { InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export interface CurrencyInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'onChange'
> {
  readonly value: number;
  readonly onChange: (value: number) => void;
}

const idrNumberFormatter = new Intl.NumberFormat('id-ID');

export function CurrencyInput({
  value,
  onChange,
  className,
  disabled,
  placeholder = '0',
  ...props
}: CurrencyInputProps) {
  const formatted = Number.isFinite(value) && value >= 0 ? idrNumberFormatter.format(value) : '0';

  return (
    <div
      className={cn(
        'flex h-9 w-full items-center overflow-hidden rounded-md border border-input bg-background text-xs text-foreground shadow-xs transition-colors focus-within:ring-2 focus-within:ring-ring',
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      <span className="flex h-full select-none items-center border-r border-input bg-muted/40 px-2.5 text-[11px] font-semibold text-muted-foreground">
        Rp
      </span>
      <input
        type="text"
        inputMode="numeric"
        disabled={disabled}
        placeholder={placeholder}
        value={formatted}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '');
          const next = digits.length > 0 ? Number.parseInt(digits, 10) : 0;
          onChange(Number.isFinite(next) ? next : 0);
        }}
        className="h-full w-full bg-transparent px-3 py-1 text-xs font-medium tabular-nums text-foreground placeholder:text-[11px] placeholder:text-muted-foreground focus:outline-none disabled:cursor-not-allowed"
        {...props}
      />
    </div>
  );
}
