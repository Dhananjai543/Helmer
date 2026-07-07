import { cn } from '@/lib/utils'

interface ProgressBarProps {
  current: number
  total: number
  label?: string
  className?: string
}

export function ProgressBar({ current, total, label, className }: ProgressBarProps): JSX.Element {
  const percent = total > 0 ? Math.round((current / total) * 100) : 0

  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-center justify-between text-sm">
        {label && (
          <span className="truncate text-muted-foreground">{label}</span>
        )}
        <span className="ml-auto shrink-0 tabular-nums font-medium">
          {current}/{total} chart{total !== 1 ? 's' : ''}
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-all duration-500 ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  )
}
