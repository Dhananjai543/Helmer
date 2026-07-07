import { useState, useEffect, useCallback } from 'react'
import { useApp } from '@/context/AppContext'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Spinner } from './ui/spinner'
import { ConfirmDialog } from './ui/confirm-dialog'
import { YamlEditor } from './YamlEditor'
import { ChartBrowser } from './ChartBrowser'
import { FileText, Settings, StickyNote, ScrollText, FolderOpen, Trash2, RefreshCw, Link, Clock, RotateCcw, Download } from 'lucide-react'

type TabId = 'status' | 'values' | 'chart-browser' | 'notes' | 'manifest' | 'history'

interface Tab {
  id: TabId
  label: string
  icon: JSX.Element
}

const tabs: Tab[] = [
  { id: 'status', label: 'Status', icon: <FileText className="h-4 w-4" /> },
  { id: 'values', label: 'Values', icon: <Settings className="h-4 w-4" /> },
  { id: 'chart-browser', label: 'Chart Browser', icon: <FolderOpen className="h-4 w-4" /> },
  { id: 'history', label: 'History', icon: <Clock className="h-4 w-4" /> },
  { id: 'notes', label: 'Notes', icon: <StickyNote className="h-4 w-4" /> },
  { id: 'manifest', label: 'Manifest', icon: <ScrollText className="h-4 w-4" /> }
]

export function ReleaseDetail(): JSX.Element {
  const { state, dispatch, goBack, loadReleases } = useApp()
  const release = state.selectedRelease!
  const namespace = state.selectedNamespace

  const [activeTab, setActiveTab] = useState<TabId>('status')
  const [tabData, setTabData] = useState<Record<string, string | null>>({})
  const [tabLoading, setTabLoading] = useState(false)

  const [showUninstallDialog, setShowUninstallDialog] = useState(false)
  const [uninstalling, setUninstalling] = useState(false)

  const [statusData, setStatusData] = useState<ReleaseStatus | null>(null)
  const [statusLoading, setStatusLoading] = useState(false)
  const [statusError, setStatusError] = useState<string | null>(null)

  const [historyData, setHistoryData] = useState<HelmHistoryEntry[] | null>(null)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [rollbackTarget, setRollbackTarget] = useState<number | null>(null)
  const [rollingBack, setRollingBack] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historySuccess, setHistorySuccess] = useState<string | null>(null)

  const [showUrlDialog, setShowUrlDialog] = useState(false)
  const [urlInput, setUrlInput] = useState('')
  const [urlChartName, setUrlChartName] = useState(release.chart_name || '')
  const [urlChartVersion, setUrlChartVersion] = useState('')
  const [urlDownloading, setUrlDownloading] = useState(false)
  const [urlError, setUrlError] = useState<string | null>(null)

  const fetchTabData = useCallback(
    async (tab: TabId): Promise<void> => {
      if (tab === 'chart-browser' || tab === 'history' || tab === 'status') return
      if (tabData[tab] !== undefined) return
      setTabLoading(true)
      try {
        let result: IpcResult<string | unknown[]>
        switch (tab) {
          case 'values':
            result = await window.api.helm.getReleaseValues(release.name, namespace)
            break
          case 'notes':
            result = await window.api.helm.getReleaseNotes(release.name, namespace)
            break
          case 'manifest':
            result = await window.api.helm.getReleaseManifest(release.name, namespace)
            break
          default:
            return
        }
        if (result.success) {
          setTabData((prev) => ({ ...prev, [tab]: result.data ?? 'No data available.' }))
        } else {
          setTabData((prev) => ({ ...prev, [tab]: `Error: ${result.error}` }))
        }
      } catch (err) {
        setTabData((prev) => ({ ...prev, [tab]: `Error: ${String(err)}` }))
      } finally {
        setTabLoading(false)
      }
    },
    [release.name, namespace, tabData]
  )

  useEffect(() => {
    fetchTabData(activeTab)
  }, [activeTab, fetchTabData])

  const fetchStatus = useCallback(async () => {
    setStatusLoading(true)
    setStatusError(null)
    try {
      const result = await window.api.helm.getReleaseStatus(release.name, namespace)
      if (result.success && result.data) {
        setStatusData(result.data)
      } else {
        setStatusError(result.error || 'Failed to fetch status')
      }
    } catch (err) {
      setStatusError(String(err))
    } finally {
      setStatusLoading(false)
    }
  }, [release.name, namespace])

  useEffect(() => {
    if (activeTab === 'status' && !statusData && !statusLoading) {
      fetchStatus()
    }
  }, [activeTab, statusData, statusLoading, fetchStatus])

  const handleUninstall = useCallback(async () => {
    setUninstalling(true)
    try {
      const result = await window.api.helm.uninstallRelease(release.name, namespace)
      if (result.success) {
        setShowUninstallDialog(false)
        await loadReleases()
        goBack()
      }
    } catch {
      // error handled silently, dialog stays open
    } finally {
      setUninstalling(false)
    }
  }, [release.name, namespace, loadReleases, goBack])

  const handleUrlDownload = useCallback(async () => {
    if (!urlInput || !urlChartName) return
    setUrlDownloading(true)
    setUrlError(null)
    try {
      const ver = urlChartVersion || 'latest'
      const result = await window.api.helm.downloadChart(
        urlChartName,
        ver,
        namespace,
        urlInput,
        undefined,
        true
      )
      if (!result.success) {
        setUrlError(result.error || 'Download failed')
        return
      }
      const data = result.data as ChartDownloadResult
      // Store chartId for UrlUpgrade component to pick up
      window.__urlUpgradeChartId = data.chartId
      window.__urlUpgradeChartName = urlChartName
      window.__urlUpgradeChartVersion = ver
      setShowUrlDialog(false)
      dispatch({ type: 'SET_VIEW', view: 'url-upgrade' })
    } catch (err) {
      setUrlError(String(err))
    } finally {
      setUrlDownloading(false)
    }
  }, [urlInput, urlChartName, urlChartVersion, namespace, dispatch])

  const handleUpgrade = useCallback(
    async (values: string, additionalValues?: string[]) => {
      const result = await window.api.helm.upgradeRelease(release.name, namespace, values, additionalValues)
      if (!result.success) {
        throw new Error(result.error || 'Upgrade failed')
      }
      setStatusData(null)
      setTabData((prev) => {
        const next = { ...prev }
        delete next['values']
        return next
      })
    },
    [release.name, namespace]
  )

  const fetchHistory = useCallback(async () => {
    setHistoryLoading(true)
    setHistoryError(null)
    try {
      const result = await window.api.helm.getReleaseHistory(release.name, namespace)
      if (result.success && result.data) {
        setHistoryData(result.data.sort((a, b) => b.revision - a.revision))
      } else {
        setHistoryError(result.error || 'Failed to fetch history')
      }
    } catch (err) {
      setHistoryError(String(err))
    } finally {
      setHistoryLoading(false)
    }
  }, [release.name, namespace])

  useEffect(() => {
    if (activeTab === 'history' && !historyData && !historyLoading) {
      fetchHistory()
    }
  }, [activeTab, historyData, historyLoading, fetchHistory])

  const handleRollback = useCallback(async () => {
    if (rollbackTarget === null) return
    setRollingBack(true)
    setHistoryError(null)
    setHistorySuccess(null)
    try {
      const result = await window.api.helm.rollbackRelease(release.name, namespace, rollbackTarget)
      if (result.success) {
        setHistorySuccess(`Rolled back to revision ${rollbackTarget}`)
        setRollbackTarget(null)
        setHistoryData(null)
        setStatusData(null)
        const freshReleases = await window.api.helm.listReleases(namespace)
        if (freshReleases.success && freshReleases.data) {
          dispatch({ type: 'SET_RELEASES', releases: freshReleases.data })
          const updated = freshReleases.data.find((r) => r.name === release.name)
          if (updated) {
            dispatch({ type: 'SET_SELECTED_RELEASE', release: updated })
          }
        }
        setTabData({})
        fetchHistory()
      } else {
        setHistoryError(result.error || 'Rollback failed')
        setRollbackTarget(null)
      }
    } catch (err) {
      setHistoryError(String(err))
      setRollbackTarget(null)
    } finally {
      setRollingBack(false)
    }
  }, [rollbackTarget, release.name, namespace, dispatch, fetchHistory])

  const formatDateTime = (dateStr: string): string => {
    if (!dateStr) return '—'
    try {
      return new Date(dateStr).toLocaleString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      })
    } catch {
      return dateStr
    }
  }

  const renderContent = (): JSX.Element => {
    if (activeTab === 'status') {
      if (statusLoading && !statusData) {
        return (
          <div className="flex h-48 items-center justify-center">
            <Spinner />
          </div>
        )
      }
      if (statusError) {
        return <p className="text-destructive">{statusError}</p>
      }
      if (!statusData) {
        return <p className="text-muted-foreground">No status data available.</p>
      }
      const s = statusData
      const statusColor =
        s.status === 'deployed'
          ? 'text-success'
          : s.status === 'failed'
            ? 'text-destructive'
            : 'text-warning'
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
            <div className="rounded-lg border bg-secondary/10 p-4">
              <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Status
              </p>
              <p className={`text-lg font-semibold capitalize ${statusColor}`}>{s.status}</p>
            </div>
            <div className="rounded-lg border bg-secondary/10 p-4">
              <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Revision
              </p>
              <p className="text-lg font-semibold">{s.revision}</p>
            </div>
            <div className="rounded-lg border bg-secondary/10 p-4">
              <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Chart
              </p>
              <p className="text-lg font-semibold">{s.chart}</p>
            </div>
            <div className="rounded-lg border bg-secondary/10 p-4">
              <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                App Version
              </p>
              <p className="text-lg font-semibold">{s.appVersion || '—'}</p>
            </div>
            <div className="rounded-lg border bg-secondary/10 p-4">
              <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Last Deployed
              </p>
              <p className="text-sm font-medium">{formatDateTime(s.lastDeployed)}</p>
            </div>
            <div className="rounded-lg border bg-secondary/10 p-4">
              <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                First Deployed
              </p>
              <p className="text-sm font-medium">{formatDateTime(s.firstDeployed)}</p>
            </div>
          </div>

          {s.description && (
            <div className="rounded-lg border bg-secondary/10 p-4">
              <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Description
              </p>
              <p className="text-sm">{s.description}</p>
            </div>
          )}

          <div className="rounded-lg border bg-secondary/10 p-4">
            <p className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Details
            </p>
            <div className="mt-2 grid grid-cols-2 gap-x-8 gap-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Name</span>
                <span className="font-medium">{s.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Namespace</span>
                <span className="font-medium">{s.namespace}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Chart Name</span>
                <span className="font-medium">{s.chartName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Chart Version</span>
                <span className="font-medium">{s.chartVersion}</span>
              </div>
            </div>
          </div>
        </div>
      )
    }

    if (activeTab === 'chart-browser') {
      return (
        <ChartBrowser
          releaseName={release.name}
          namespace={namespace}
          chartName={release.chart_name}
          chartVersion={release.chart_version}
        />
      )
    }

    if (activeTab === 'history') {
      if (historyLoading && !historyData) {
        return (
          <div className="flex h-48 items-center justify-center">
            <Spinner />
          </div>
        )
      }
      if (historyError && !historyData) {
        return <p className="text-destructive">{historyError}</p>
      }
      if (!historyData || historyData.length === 0) {
        return <p className="text-muted-foreground">No history available.</p>
      }
      const currentRevision = parseInt(release.revision, 10)
      return (
        <div>
          {historySuccess && (
            <div className="mb-3 rounded-md bg-success/20 px-4 py-2 text-sm text-success">
              {historySuccess}
            </div>
          )}
          {historyError && (
            <div className="mb-3 rounded-md bg-destructive/20 px-4 py-2 text-sm text-destructive">
              {historyError}
            </div>
          )}
          <div className="overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50 text-left">
                  <th className="px-4 py-2.5 font-medium">Revision</th>
                  <th className="px-4 py-2.5 font-medium">Updated</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium">Chart</th>
                  <th className="px-4 py-2.5 font-medium">App Version</th>
                  <th className="px-4 py-2.5 font-medium">Description</th>
                  <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {historyData.map((entry) => {
                  const isCurrent = entry.revision === currentRevision
                  return (
                    <tr
                      key={entry.revision}
                      className={`border-b transition-colors ${isCurrent ? 'bg-primary/10' : 'hover:bg-muted/30'}`}
                    >
                      <td className="px-4 py-2.5 font-mono">
                        {entry.revision}
                        {isCurrent && (
                          <Badge variant="secondary" className="ml-2 text-xs">
                            current
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {entry.updated ? new Date(entry.updated).toLocaleString() : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant={entry.status === 'deployed' ? 'success' : 'secondary'}>
                          {entry.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5">{entry.chart}</td>
                      <td className="px-4 py-2.5">{entry.app_version || '—'}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{entry.description || '—'}</td>
                      <td className="px-4 py-2.5 text-right">
                        {!isCurrent && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5"
                            onClick={() => setRollbackTarget(entry.revision)}
                            disabled={rollingBack}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Rollback
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <ConfirmDialog
            open={rollbackTarget !== null}
            title="Rollback Release"
            message={
              <span>
                Roll back <strong>{release.name}</strong> to revision{' '}
                <strong>{rollbackTarget}</strong>?
              </span>
            }
            confirmLabel="Rollback"
            variant="default"
            loading={rollingBack}
            onConfirm={handleRollback}
            onCancel={() => setRollbackTarget(null)}
          />
        </div>
      )
    }

    if (activeTab === 'values') {
      const data = tabData[activeTab]
      if (tabLoading && data === undefined) {
        return (
          <div className="flex h-48 items-center justify-center">
            <Spinner />
          </div>
        )
      }
      if (data === undefined || data === null) {
        return <p className="text-muted-foreground">No data available.</p>
      }
      return (
        <YamlEditor
          initialValue={String(data)}
          onUpgrade={handleUpgrade}
          extraActions={
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
              onClick={() => window.api.helm.saveFile(`${release.name}-values.yaml`, String(data))}
            >
              <Download className="h-4 w-4" />
              Download Overrides
            </Button>
          }
        />
      )
    }

    const data = tabData[activeTab]
    if (tabLoading && data === undefined) {
      return (
        <div className="flex h-48 items-center justify-center">
          <Spinner />
        </div>
      )
    }
    if (data === undefined || data === null) {
      return <p className="text-muted-foreground">No data available.</p>
    }

    return (
      <pre className="max-h-[calc(100vh-350px)] overflow-auto rounded-md bg-secondary/30 p-4 text-sm leading-relaxed">
        <code>{String(data)}</code>
      </pre>
    )
  }

  return (
    <div>
      <div className="mb-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-bold tracking-tight">{release.name}</h2>
            <Badge variant="secondary">{release.chart}</Badge>
            <Badge variant="outline">rev {release.revision}</Badge>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              className="gap-2"
              onClick={() => dispatch({ type: 'SET_VIEW', view: 'replace-chart' })}
            >
              <RefreshCw className="h-4 w-4" />
              Replace
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
              onClick={() => {
                setUrlInput('')
                setUrlChartName(release.chart_name || '')
                setUrlChartVersion('')
                setUrlError(null)
                setShowUrlDialog(true)
              }}
            >
              <Link className="h-4 w-4" />
              Upgrade from URL
            </Button>
            <Button
              variant="destructive"
              size="sm"
              className="gap-2"
              onClick={() => setShowUninstallDialog(true)}
            >
              <Trash2 className="h-4 w-4" />
              Uninstall
            </Button>
          </div>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          App version {release.app_version || 'N/A'}
        </p>
      </div>

      <div className="mb-4 flex gap-1 border-b">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {renderContent()}

      <ConfirmDialog
        open={showUninstallDialog}
        title="Uninstall Release"
        message={
          <span>
            Are you sure you want to uninstall <strong>{release.name}</strong>? This action cannot
            be undone.
          </span>
        }
        confirmLabel="Uninstall"
        variant="destructive"
        loading={uninstalling}
        onConfirm={handleUninstall}
        onCancel={() => setShowUninstallDialog(false)}
      />

      {showUrlDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-[500px] rounded-lg border bg-background p-6 shadow-xl">
            <h3 className="mb-4 text-lg font-semibold">Upgrade from URL</h3>
            <p className="mb-4 text-sm text-muted-foreground">
              Provide a direct .tgz chart URL to download, browse, and upgrade.
            </p>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">Chart .tgz URL *</label>
                <input
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleUrlDownload()}
                  placeholder="https://nexus.example.com/repository/charts/my-chart-1.0.0.tgz"
                  className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">Chart Name *</label>
                  <input
                    type="text"
                    value={urlChartName}
                    onChange={(e) => setUrlChartName(e.target.value)}
                    placeholder="e.g. dop-tools"
                    className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">Version</label>
                  <input
                    type="text"
                    value={urlChartVersion}
                    onChange={(e) => setUrlChartVersion(e.target.value)}
                    placeholder="auto-detected or 'latest'"
                    className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>
              {urlError && (
                <p className="text-sm text-destructive">{urlError}</p>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setShowUrlDialog(false)} disabled={urlDownloading}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleUrlDownload} disabled={urlDownloading || !urlInput || !urlChartName} className="gap-2">
                {urlDownloading ? <Spinner /> : null}
                {urlDownloading ? 'Downloading...' : 'Download & Browse'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
