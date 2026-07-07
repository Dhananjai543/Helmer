import { useState } from 'react'
import { useApp } from '@/context/AppContext'
import { Badge } from './ui/badge'
import { Spinner } from './ui/spinner'
import { Button } from './ui/button'
import { PurgeDialog } from './PurgeDialog'
import { Package, ChevronRight, ArrowDownToLine, Plus, Trash2 } from 'lucide-react'

function statusVariant(status: string): 'success' | 'destructive' | 'warning' | 'secondary' {
  switch (status.toLowerCase()) {
    case 'deployed':
      return 'success'
    case 'failed':
      return 'destructive'
    case 'pending-install':
    case 'pending-upgrade':
    case 'pending-rollback':
      return 'warning'
    default:
      return 'secondary'
  }
}

function formatDate(dateStr: string): string {
  try {
    const d = new Date(dateStr)
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  } catch {
    return dateStr
  }
}

export function ReleasesTable(): JSX.Element {
  const { state, dispatch, viewRelease } = useApp()
  const [purgeOpen, setPurgeOpen] = useState(false)

  if (state.loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-center">
          <Spinner className="mb-4" />
          <p className="text-muted-foreground">Loading releases...</p>
        </div>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Helm Releases</h2>
          <p className="text-sm text-muted-foreground">
            {state.releases.length} release{state.releases.length !== 1 ? 's' : ''} in{' '}
            <span className="font-medium text-foreground">{state.selectedNamespace}</span>
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            className="gap-2"
            onClick={() => dispatch({ type: 'SET_VIEW', view: 'install-chart' })}
          >
            <Plus className="h-4 w-4" />
            Install Chart
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-2"
            onClick={() => dispatch({ type: 'SET_VIEW', view: 'deploy-from-namespace' })}
          >
            <ArrowDownToLine className="h-4 w-4" />
            Deploy same as
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-2"
            onClick={() => setPurgeOpen(true)}
          >
            <Trash2 className="h-4 w-4" />
            Purge Cache
          </Button>
        </div>
      </div>

      {state.releases.length === 0 ? (
        <div className="flex h-48 flex-col items-center justify-center rounded-lg border border-dashed">
          <Package className="mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-muted-foreground">No Helm releases found in this namespace.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <table className="w-full">
            <thead>
              <tr className="border-b bg-secondary/30">
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Name
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Chart
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Version
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Status
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Revision
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Updated
                </th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {state.releases.map((release) => (
                <tr
                  key={release.name}
                  onClick={() => viewRelease(release)}
                  className="cursor-pointer border-b transition-colors last:border-b-0 hover:bg-secondary/20"
                >
                  <td className="px-4 py-3">
                    <span className="font-medium">{release.name}</span>
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">{release.chart}</td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">
                    {release.app_version || '-'}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={statusVariant(release.status)}>{release.status}</Badge>
                  </td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">{release.revision}</td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">
                    {formatDate(release.updated)}
                  </td>
                  <td className="px-4 py-3">
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <PurgeDialog open={purgeOpen} onClose={() => setPurgeOpen(false)} />
    </div>
  )
}
