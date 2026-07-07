import { useState, useMemo } from 'react'
import { Button } from './ui/button'
import { Trash2, Calendar, Clock } from 'lucide-react'
import { useToast } from './ui/toast'
import { useApp } from '@/context/AppContext'

interface PurgeDialogProps {
  open: boolean
  onClose: () => void
}

type QuickOption = { label: string; days: number }

const quickOptions: QuickOption[] = [
  { label: '2 days', days: 2 },
  { label: '1 week', days: 7 },
  { label: '2 weeks', days: 14 },
  { label: '1 month', days: 30 }
]

function parseRelativeTime(input: string): Date | null {
  const match = input.trim().match(/^(\d+)\s*(hour|hours|day|days|week|weeks|month|months)$/i)
  if (!match) return null

  const amount = parseInt(match[1], 10)
  const unit = match[2].toLowerCase()
  const now = new Date()

  if (unit.startsWith('hour')) {
    now.setHours(now.getHours() - amount)
  } else if (unit.startsWith('day')) {
    now.setDate(now.getDate() - amount)
  } else if (unit.startsWith('week')) {
    now.setDate(now.getDate() - amount * 7)
  } else if (unit.startsWith('month')) {
    now.setMonth(now.getMonth() - amount)
  }

  return now
}

function formatDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function PurgeDialog({ open, onClose }: PurgeDialogProps): JSX.Element | null {
  const { refreshCacheSize } = useApp()
  const { showToast } = useToast()
  const [selectedQuick, setSelectedQuick] = useState<number | null>(null)
  const [relativeInput, setRelativeInput] = useState('')
  const [dateInput, setDateInput] = useState('')
  const [purging, setPurging] = useState(false)

  const cutoffDate = useMemo<Date | null>(() => {
    if (selectedQuick !== null) {
      const d = new Date()
      d.setDate(d.getDate() - quickOptions[selectedQuick].days)
      return d
    }
    if (relativeInput.trim()) {
      return parseRelativeTime(relativeInput)
    }
    if (dateInput) {
      const d = new Date(dateInput)
      return isNaN(d.getTime()) ? null : d
    }
    return null
  }, [selectedQuick, relativeInput, dateInput])

  const handleQuickSelect = (index: number) => {
    setSelectedQuick(index)
    setRelativeInput('')
    setDateInput('')
  }

  const handleRelativeChange = (value: string) => {
    setRelativeInput(value)
    setSelectedQuick(null)
    setDateInput('')
  }

  const handleDateChange = (value: string) => {
    setDateInput(value)
    setSelectedQuick(null)
    setRelativeInput('')
  }

  const handlePurge = async () => {
    if (!cutoffDate) return
    setPurging(true)
    setSelectedQuick(null)
    setRelativeInput('')
    setDateInput('')
    onClose()

    try {
      const result = await window.api.helm.purgeCache(cutoffDate.toISOString())
      if (result.success && result.data) {
        const { deletedCount, freedBytes } = result.data
        if (deletedCount > 0) {
          showToast(
            `Purge complete: ${deletedCount} chart${deletedCount !== 1 ? 's' : ''} removed, ${formatBytes(freedBytes)} freed`,
            'success'
          )
        } else {
          showToast('Purge complete: no charts matched the criteria', 'info')
        }
      } else {
        showToast(`Purge failed: ${result.error || 'Unknown error'}`, 'error')
      }
    } catch (err) {
      showToast(`Purge failed: ${String(err)}`, 'error')
    } finally {
      setPurging(false)
      refreshCacheSize()
    }
  }

  const handleClose = () => {
    if (!purging) {
      setSelectedQuick(null)
      setRelativeInput('')
      setDateInput('')
      onClose()
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="fixed inset-0 bg-black/50" onClick={handleClose} />
      <div className="relative z-50 w-full max-w-lg rounded-lg border bg-background p-6 shadow-lg">
        <div className="flex items-center gap-2 mb-4">
          <Trash2 className="h-5 w-5 text-destructive" />
          <h3 className="text-lg font-semibold">Purge Chart Cache</h3>
        </div>

        <p className="text-sm text-muted-foreground mb-4">
          Delete cached charts older than the specified date. This frees disk space by removing
          charts that haven&apos;t been modified since the cutoff date.
        </p>

        <div className="space-y-4">
          {/* Quick selection */}
          <div>
            <label className="text-sm font-medium flex items-center gap-1.5 mb-2">
              <Clock className="h-3.5 w-3.5" />
              Quick select
            </label>
            <div className="flex flex-wrap gap-2">
              {quickOptions.map((opt, i) => (
                <Button
                  key={opt.label}
                  size="sm"
                  variant={selectedQuick === i ? 'default' : 'outline'}
                  onClick={() => handleQuickSelect(i)}
                >
                  {opt.label}
                </Button>
              ))}
            </div>
          </div>

          {/* Relative time input */}
          <div>
            <label className="text-sm font-medium mb-1.5 block">
              Or enter relative time
            </label>
            <input
              type="text"
              value={relativeInput}
              onChange={(e) => handleRelativeChange(e.target.value)}
              placeholder="e.g. 3 days, 2 weeks, 1 month"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
          </div>

          {/* Date picker */}
          <div>
            <label className="text-sm font-medium flex items-center gap-1.5 mb-1.5">
              <Calendar className="h-3.5 w-3.5" />
              Or pick a specific date
            </label>
            <input
              type="datetime-local"
              value={dateInput}
              onChange={(e) => handleDateChange(e.target.value)}
              max={new Date().toISOString().slice(0, 16)}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
          </div>

          {/* Preview */}
          {cutoffDate && (
            <div className="rounded-md bg-secondary/50 px-3 py-2 text-sm">
              Charts older than <span className="font-medium">{formatDate(cutoffDate)}</span> will
              be purged from all namespace caches.
            </div>
          )}
          {relativeInput.trim() && !cutoffDate && (
            <div className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Invalid format. Use patterns like &quot;3 days&quot;, &quot;2 weeks&quot;, or &quot;1 month&quot;.
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <Button variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={handlePurge}
            disabled={!cutoffDate}
          >
            <Trash2 className="h-4 w-4 mr-1.5" />
            Purge
          </Button>
        </div>
      </div>
    </div>
  )
}
