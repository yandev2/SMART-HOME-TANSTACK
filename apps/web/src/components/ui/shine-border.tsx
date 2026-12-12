import * as React from 'react';
import { cn } from '@/lib/utils';

type ShineBorderVariant = 'sweep' | 'beam' | 'aurora' | 'dashed';

type ShineBorderProps = Omit<React.ComponentProps<'div'>, 'color'> & {
  variant?: ShineBorderVariant;
  borderWidth?: number;
  duration?: number;
  color?: string | string[];
  glow?: boolean;
  reverse?: boolean;
  paused?: boolean;
};

const keyframes = `@property --shine-angle{syntax:"<angle>";inherits:false;initial-value:0deg}@keyframes shine-sweep{0%{background-position:0% 0%}50%{background-position:100% 100%}to{background-position:0% 0%}}@keyframes shine-spin{to{--shine-angle:360deg}}@keyframes shine-dash{to{background-position:var(--shine-dash) 0,calc(var(--shine-dash) * -1) 100%,0 calc(var(--shine-dash) * -1),100% var(--shine-dash)}}`;

function toList(color: string | string[]) {
  return Array.isArray(color) ? color : [color];
}

function backgroundFor(variant: ShineBorderVariant, colors: string[]) {
  const stops = colors.join(',');
  switch (variant) {
    case 'beam':
      return `conic-gradient(from var(--shine-angle),transparent 0deg 250deg,${stops},transparent 340deg 360deg)`;
    case 'aurora':
      return `conic-gradient(from var(--shine-angle),${stops},${colors[0] ?? 'var(--primary)'})`;
    case 'dashed': {
      const c = colors[0] ?? 'var(--primary)';
      const dash = `${c} 0 50%,transparent 50% 100%`;
      return `linear-gradient(90deg,${dash}),linear-gradient(90deg,${dash}),linear-gradient(0deg,${dash}),linear-gradient(0deg,${dash})`;
    }
    default:
      return `radial-gradient(transparent,transparent,${stops},transparent,transparent)`;
  }
}

export function ShineBorder({
  variant = 'sweep',
  borderWidth = 1,
  duration = 8,
  color = 'var(--primary)',
  glow = false,
  reverse = false,
  paused = false,
  className,
  style,
  ...props
}: ShineBorderProps) {
  const colors = toList(color);
  const background = backgroundFor(variant, colors);
  const dashed = variant === 'dashed';

  const animation = {
    sweep: `shine-sweep ${String(duration)}s linear infinite`,
    beam: `shine-spin ${String(duration)}s linear infinite`,
    aurora: `shine-spin ${String(duration)}s linear infinite`,
    dashed: `shine-dash ${String(duration)}s linear infinite`,
  }[variant];

  const shared: React.CSSProperties = {
    backgroundImage: background,
    animation,
    ...(reverse ? { animationDirection: 'reverse' as const } : {}),
    ...(paused ? { animationPlayState: 'paused' as const } : {}),
    ...(variant === 'sweep' ? { backgroundSize: '300% 300%' } : {}),
    ...(dashed
      ? {
          ['--shine-dash' as string]: '16px',
          backgroundSize: '16px 100%,16px 100%,100% 16px,100% 16px',
          backgroundRepeat: 'repeat-x,repeat-x,repeat-y,repeat-y',
          backgroundPosition: '0 0,0 100%,0 0,100% 0',
        }
      : {}),
  };

  return (
    <>
      <style href="ui-shine-border-keyframes" precedence="default">
        {keyframes}
      </style>
      {glow ? (
        <div
          aria-hidden="true"
          data-slot="shine-border-glow"
          className="pointer-events-none absolute -inset-px -z-10 rounded-[inherit] opacity-60 blur-md will-change-[background] motion-reduce:animate-none!"
          style={shared}
        />
      ) : null}
      <div
        aria-hidden="true"
        data-slot="shine-border"
        data-variant={variant}
        className={cn(
          'pointer-events-none absolute inset-0 z-[1] rounded-[inherit] will-change-[background] motion-reduce:animate-none!',
          className,
        )}
        style={{
          ...shared,
          padding: borderWidth,
          mask: 'linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)',
          WebkitMask: 'linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0)',
          WebkitMaskComposite: 'xor',
          ...(dashed
            ? {
                backgroundSize: `16px ${String(borderWidth)}px,16px ${String(borderWidth)}px,${String(borderWidth)}px 16px,${String(borderWidth)}px 16px`,
              }
            : {}),
          ...style,
        }}
        {...props}
      />
    </>
  );
}
