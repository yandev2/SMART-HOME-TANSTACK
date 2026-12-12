import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { ShineBorder } from '@/components/ui/shine-border';
import { cn } from '@/lib/utils';

export interface ShineStatCardProps {
  children: ReactNode;
  className?: string;
  primaryColor?: string;
  secondaryColor?: string;
  duration?: number;
  borderWidth?: number;
}

export function ShineStatCard({
  children,
  className,
  primaryColor = '#2563eb',
  secondaryColor = '#0ea5e9',
  duration = 7,
  borderWidth = 1.5,
}: ShineStatCardProps) {
  return (
    <Card className={cn('relative overflow-hidden', className)}>
      <ShineBorder
        variant="beam"
        borderWidth={borderWidth}
        duration={duration}
        color={primaryColor}
        className="opacity-85"
      />
      <ShineBorder
        variant="beam"
        borderWidth={borderWidth}
        duration={duration}
        reverse
        color={secondaryColor}
        className="opacity-85"
      />
      {children}
    </Card>
  );
}
