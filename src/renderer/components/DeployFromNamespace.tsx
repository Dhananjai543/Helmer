import { useState, useCallback, useMemo, useEffect, useRef } from 'react'
import { useApp } from '@/context/AppContext'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Spinner } from './ui/spinner'
import { ProgressBar } from './ui/progress-bar'
import { CodeEditor } from './ui/code-editor'
import {
  ArrowLeft,
  Search,
  Check,
  X,
  ArrowRight,
  Rocket,
  CheckCircle2,
  XCircle,
  Loader2,
  Pencil
} from 'lucide-react'

const DEFAULT_NEXUS_URL = 'https://url'

type OverrideStrategy = 'current' | 'source'
type Step = 'namespace' | 'select' | 'strategy' | 'deploy'
type ChartDeployStatus = 'pending' | 'deploying' | 'success' | 'error'

interface ChartDeployState {
  name: string
  chart: string
  status: ChartDeployStatus
  result?: DeployResult
  error?: string
}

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

export function DeployFromNamespace(): JSX.Element {
  const { state, goBack, loadReleases } = useApp()
  const currentNamespace = state.selectedNamespace

  const [step, setStep] = useState<Step>('namespace')
  const [sourceNamespace, setSourceNamespace] = useState('')
  const [nsSearch, setNsSearch] = useState('')
  const [sourceReleases, setSourceReleases] = useState<HelmRelease[]>([])
  const [loadingReleases, setLoadingReleases] = useState(false)
  const [releasesError, setReleasesError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [chartSearch, setChartSearch] = useState('')
  const [strategy, setStrategy] = useState<OverrideStrategy>('source')
  const [deployStates, setDeployStates] = useState<ChartDeployState[]>([])
  const [deploying, setDeploying] = useState(false)
  const [deployDone, setDeployDone] = useState(false)
  const [accessError, setAccessError] = useState<string | null>(null)
  const [editableOverrides, setEditableOverrides] = useState<Record<string, string>>({})
  const [overridesLoading, setOverridesLoading] = useState(false)
  const [editingChart, setEditingChart] = useState<string | null>(null)
  const [editingDraft, setEditingDraft] = useState('')
  const overridesFetched = useRef(false)
  const rowRefs = useRef<Record<string, HTMLTableRowElement | null>>({})

  const deployProgress = useMemo(() => {
    const completed = deployStates.filter(
      (s) => s.status === 'success' || s.status === 'error'
    ).length
    const current = deployStates.find((s) => s.status === 'deploying')
    return { completed, total: deployStates.length, currentName: current?.name }
  }, [deployStates])

  const filteredNamespaces = useMemo(() => {
    return state.namespaces
      .filter((ns) => ns.name !== currentNamespace)
      .filter((ns) => !nsSearch || ns.name.toLowerCase().includes(nsSearch.toLowerCase()))
  }, [state.namespaces, currentNamespace, nsSearch])

  const deployableReleases = useMemo(() => {
    return sourceReleases.filter((r) => r.status.toLowerCase() === 'deployed')
  }, [sourceReleases])

  const filteredReleases = useMemo(() => {
    if (!chartSearch) return sourceReleases
    const q = chartSearch.toLowerCase()
    return sourceReleases.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.chart.toLowerCase().includes(q)
    )
  }, [sourceReleases, chartSearch])

  const handleSelectNamespace = useCallback(
    async (ns: string) => {
      setSourceNamespace(ns)
      setLoadingReleases(true)
      setReleasesError(null)
      setAccessError(null)
      try {
        const result = await window.api.helm.listReleases(ns)
        if (result.success && result.data) {
          setSourceReleases(result.data)
          setStep('select')
        } else {
          const errMsg = result.error || 'Failed to load releases'
          const isForbidden =
            /forbidden|unauthorized|access denied|cannot list|is forbidden|permission denied/i.test(errMsg)
          if (isForbidden) {
            setAccessError(
              `You do not have access to namespace "${ns}". Please check your permissions and try again.`
            )
          } else {
            setReleasesError(errMsg)
          }
        }
      } catch (err) {
        const errMsg = String(err)
        const isForbidden =
          /forbidden|unauthorized|access denied|cannot list|is forbidden/i.test(errMsg)
        if (isForbidden) {
          setAccessError(
            `You do not have access to namespace "${ns}". Please check your permissions and try again.`
          )
        } else {
          setReleasesError(errMsg)
        }
      } finally {
        setLoadingReleases(false)
      }
    },
    []
  )

  const toggleSelection = useCallback((name: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }, [])

  const toggleAll = useCallback(() => {
    const deployableNames = deployableReleases.map((r) => r.name)
    setSelected((prev) => {
      if (prev.size === deployableNames.length) return new Set()
      return new Set(deployableNames)
    })
  }, [deployableReleases])

  useEffect(() => {
    if (step !== 'deploy' || strategy !== 'source' || overridesFetched.current) return
    overridesFetched.current = true
    const fetchAll = async (): Promise<void> => {
      setOverridesLoading(true)
      const charts = sourceReleases.filter((r) => selected.has(r.name))
      const results: Record<string, string> = {}
      await Promise.all(
        charts.map(async (chart) => {
          try {
            const valResult = await window.api.helm.getReleaseValues(chart.name, sourceNamespace)
            if (valResult.success && valResult.data) {
              results[chart.name] = String(valResult.data).replaceAll(sourceNamespace, currentNamespace)
            } else {
              results[chart.name] = ''
            }
          } catch {
            results[chart.name] = ''
          }
        })
      )
      setEditableOverrides(results)
      setOverridesLoading(false)
    }
    fetchAll()
  }, [step, strategy, sourceReleases, selected, sourceNamespace, currentNamespace])

  useEffect(() => {
    if (step !== 'deploy') {
      overridesFetched.current = false
    }
  }, [step])

  useEffect(() => {
    if (deployProgress.currentName) {
      rowRefs.current[deployProgress.currentName]?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest'
      })
    }
  }, [deployProgress.currentName])

  const handleDeploy = useCallback(async () => {
    const charts = sourceReleases.filter((r) => selected.has(r.name))
    const initialStates: ChartDeployState[] = charts.map((r) => ({
      name: r.name,
      chart: r.chart,
      status: 'pending'
    }))
    setDeployStates(initialStates)
    setDeploying(true)

    for (let i = 0; i < charts.length; i++) {
      const chart = charts[i]
      setDeployStates((prev) =>
        prev.map((s, idx) => (idx === i ? { ...s, status: 'deploying' } : s))
      )

      try {
        let values = ''

        if (strategy === 'source') {
          values = editableOverrides[chart.name] || ''
        } else {
          const existsInCurrent = state.releases.some((r) => r.name === chart.name)
          if (existsInCurrent) {
            const valResult = await window.api.helm.getReleaseValues(
              chart.name,
              currentNamespace
            )
            if (valResult.success && valResult.data) {
              values = String(valResult.data)
            }
          } else {
            const valResult = await window.api.helm.getReleaseValues(
              chart.name,
              sourceNamespace
            )
            if (valResult.success && valResult.data) {
              values = String(valResult.data).replaceAll(sourceNamespace, currentNamespace)
            }
          }
        }

        const result = await window.api.helm.deployFromNamespace(
          chart.name,
          sourceNamespace,
          currentNamespace,
          values,
          DEFAULT_NEXUS_URL
        )

        if (result.success && result.data) {
          setDeployStates((prev) =>
            prev.map((s, idx) =>
              idx === i ? { ...s, status: 'success', result: result.data as DeployResult } : s
            )
          )
        } else {
          setDeployStates((prev) =>
            prev.map((s, idx) =>
              idx === i ? { ...s, status: 'error', error: result.error || 'Deploy failed' } : s
            )
          )
        }
      } catch (err) {
        setDeployStates((prev) =>
          prev.map((s, idx) =>
            idx === i ? { ...s, status: 'error', error: String(err) } : s
          )
        )
      }
    }

    setDeploying(false)
    setDeployDone(true)
    await loadReleases()
  }, [sourceReleases, selected, strategy, sourceNamespace, currentNamespace, editableOverrides, loadReleases])

  const successCount = deployStates.filter((s) => s.status === 'success').length
  const errorCount = deployStates.filter((s) => s.status === 'error').length

  return (
    <div>
      <div className="mb-6">
        <button
          onClick={goBack}
          className="mb-3 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </button>
        <h2 className="text-2xl font-bold tracking-tight">Deploy from Namespace</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Deploy charts from another namespace into{' '}
          <span className="font-medium text-foreground">{currentNamespace}</span>
        </p>
      </div>

      {/* Step indicator */}
      <div className="mb-6 flex items-center gap-2 text-sm">
        {(['namespace', 'select', 'strategy', 'deploy'] as Step[]).map((s, i) => {
          const labels = ['Source Namespace', 'Select Charts', 'Override Strategy', 'Deploy']
          const isActive = s === step
          const stepOrder = ['namespace', 'select', 'strategy', 'deploy']
          const isPast = stepOrder.indexOf(step) > i
          return (
            <div key={s} className="flex items-center gap-2">
              {i > 0 && <div className="h-px w-6 bg-border" />}
              <div
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 ${
                  isActive
                    ? 'bg-primary text-primary-foreground'
                    : isPast
                      ? 'bg-primary/20 text-primary'
                      : 'bg-muted text-muted-foreground'
                }`}
              >
                <span className="font-medium">{i + 1}</span>
                <span>{labels[i]}</span>
              </div>
            </div>
          )
        })}
      </div>

      {/* Step 1: Namespace picker */}
      {step === 'namespace' && (
        <div>
          <div className="mb-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={nsSearch}
                onChange={(e) => setNsSearch(e.target.value)}
                placeholder="Search namespaces..."
                className="h-10 w-full rounded-md border bg-transparent pl-10 pr-4 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                autoFocus
              />
            </div>
          </div>

          {loadingReleases && (
            <div className="flex h-32 items-center justify-center">
              <Spinner />
            </div>
          )}

          {releasesError && (
            <div className="mb-4 rounded-md bg-destructive/20 px-4 py-2 text-sm text-destructive">
              {releasesError}
            </div>
          )}

          <div className="max-h-[calc(100vh-380px)] overflow-auto rounded-lg border">
            {filteredNamespaces.length === 0 ? (
              <p className="p-6 text-center text-muted-foreground">No namespaces found.</p>
            ) : (
              filteredNamespaces.map((ns) => (
                <button
                  key={ns.name}
                  onClick={() => handleSelectNamespace(ns.name)}
                  disabled={loadingReleases}
                  className="flex w-full items-center justify-between border-b px-4 py-3 text-left text-sm transition-colors last:border-b-0 hover:bg-secondary/20 disabled:opacity-50"
                >
                  <span className="font-medium">{ns.name}</span>
                  <ArrowRight className="h-4 w-4 text-muted-foreground" />
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Step 2: Select charts */}
      {step === 'select' && (
        <div>
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Showing releases from{' '}
              <span className="font-medium text-foreground">{sourceNamespace}</span>
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setStep('namespace')
                setSourceNamespace('')
                setSourceReleases([])
                setSelected(new Set())
              }}
            >
              Change Namespace
            </Button>
          </div>

          <div className="mb-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={chartSearch}
                onChange={(e) => setChartSearch(e.target.value)}
                placeholder="Filter charts..."
                className="h-9 w-full rounded-md border bg-transparent pl-10 pr-4 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          {sourceReleases.length === 0 ? (
            <p className="py-8 text-center text-muted-foreground">
              No releases found in {sourceNamespace}.
            </p>
          ) : (
            <>
              <div className="overflow-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50 text-left">
                      <th className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          checked={
                            deployableReleases.length > 0 &&
                            selected.size === deployableReleases.length
                          }
                          onChange={toggleAll}
                          className="h-4 w-4 rounded border-border accent-primary"
                        />
                      </th>
                      <th className="px-4 py-2.5 font-medium">Name</th>
                      <th className="px-4 py-2.5 font-medium">Chart</th>
                      <th className="px-4 py-2.5 font-medium">App Version</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium">Revision</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReleases.map((release) => {
                      const isDeployable = release.status.toLowerCase() === 'deployed'
                      return (
                        <tr
                          key={release.name}
                          onClick={() => isDeployable && toggleSelection(release.name)}
                          className={`border-b transition-colors last:border-b-0 ${
                            isDeployable
                              ? 'cursor-pointer hover:bg-secondary/20'
                              : 'opacity-50'
                          } ${selected.has(release.name) ? 'bg-primary/10' : ''}`}
                        >
                          <td className="px-4 py-2.5">
                            <input
                              type="checkbox"
                              checked={selected.has(release.name)}
                              onChange={() => toggleSelection(release.name)}
                              disabled={!isDeployable}
                              className="h-4 w-4 rounded border-border accent-primary"
                            />
                          </td>
                          <td className="px-4 py-2.5 font-medium">{release.name}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">{release.chart}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">
                            {release.app_version || '—'}
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge variant={statusVariant(release.status)}>
                              {release.status}
                            </Badge>
                          </td>
                          <td className="px-4 py-2.5 text-muted-foreground">
                            {release.revision}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex items-center justify-between">
                <p className="text-sm text-muted-foreground">
                  {selected.size} chart{selected.size !== 1 ? 's' : ''} selected
                </p>
                <Button
                  size="sm"
                  disabled={selected.size === 0}
                  onClick={() => setStep('strategy')}
                  className="gap-2"
                >
                  Next
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Step 3: Override strategy */}
      {step === 'strategy' && (
        <div>
          <div className="mb-6">
            <p className="text-sm text-muted-foreground">
              Choose how override values should be applied for the{' '}
              <strong>{selected.size}</strong> selected chart
              {selected.size !== 1 ? 's' : ''}.
            </p>
          </div>

          <div className="space-y-3">
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                strategy === 'current' ? 'border-primary bg-primary/5' : 'hover:bg-secondary/20'
              }`}
            >
              <input
                type="radio"
                name="strategy"
                checked={strategy === 'current'}
                onChange={() => setStrategy('current')}
                className="mt-0.5 accent-primary"
              />
              <div>
                <p className="font-medium">Use current namespace overrides</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  For each chart, use the override values already present in{' '}
                  <span className="font-medium text-foreground">{currentNamespace}</span>. If
                  the chart doesn't exist yet, it will use the source namespace overrides
                  with the namespace name replaced to{' '}
                  <code className="rounded bg-muted px-1 text-xs">{currentNamespace}</code>.
                </p>
              </div>
            </label>

            <label
              className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                strategy === 'source' ? 'border-primary bg-primary/5' : 'hover:bg-secondary/20'
              }`}
            >
              <input
                type="radio"
                name="strategy"
                checked={strategy === 'source'}
                onChange={() => setStrategy('source')}
                className="mt-0.5 accent-primary"
              />
              <div>
                <p className="font-medium">Use source namespace overrides</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  For each chart, fetch the override values from{' '}
                  <span className="font-medium text-foreground">{sourceNamespace}</span> and
                  replace all occurrences of{' '}
                  <code className="rounded bg-muted px-1 text-xs">{sourceNamespace}</code> with{' '}
                  <code className="rounded bg-muted px-1 text-xs">{currentNamespace}</code> in
                  the values before deploying.
                </p>
              </div>
            </label>
          </div>

          <div className="mt-6 flex items-center justify-between">
            <Button variant="outline" size="sm" onClick={() => setStep('select')}>
              Back
            </Button>
            <Button size="sm" onClick={() => setStep('deploy')} className="gap-2">
              Review & Deploy
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Step 4: Review and deploy */}
      {step === 'deploy' && (
        <div>
          {!deploying && !deployDone && (
            <>
              <div className="mb-4">
                <p className="text-sm text-muted-foreground">
                  Ready to deploy <strong>{selected.size}</strong> chart
                  {selected.size !== 1 ? 's' : ''} from{' '}
                  <span className="font-medium text-foreground">{sourceNamespace}</span> to{' '}
                  <span className="font-medium text-foreground">{currentNamespace}</span>.
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Override strategy:{' '}
                  <span className="font-medium text-foreground">
                    {strategy === 'source'
                      ? `Source namespace (${sourceNamespace}) overrides with namespace replacement`
                      : `Current namespace (${currentNamespace}) overrides`}
                  </span>
                </p>
              </div>

              {strategy === 'source' && overridesLoading && (
                <div className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
                  <Spinner /> Loading overrides from {sourceNamespace}...
                </div>
              )}

              <div className="overflow-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50 text-left">
                      <th className="px-4 py-2.5 font-medium">Chart</th>
                      <th className="px-4 py-2.5 font-medium">Version</th>
                      <th className="px-4 py-2.5 font-medium">Action</th>
                      <th className="px-4 py-2.5 font-medium">Override Source</th>
                      {strategy === 'source' && (
                        <th className="px-4 py-2.5 font-medium">Overrides</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {sourceReleases
                      .filter((r) => selected.has(r.name))
                      .map((r) => {
                        const existsInCurrent = state.releases.some(
                          (cr) => cr.name === r.name
                        )
                        return (
                          <tr key={r.name} className="border-b last:border-b-0">
                            <td className="px-4 py-2.5 font-medium">{r.name}</td>
                            <td className="px-4 py-2.5 text-muted-foreground">{r.chart}</td>
                            <td className="px-4 py-2.5">
                              <Badge variant={existsInCurrent ? 'secondary' : 'default'}>
                                {existsInCurrent ? 'upgrade' : 'install'}
                              </Badge>
                            </td>
                            <td className="px-4 py-2.5 text-muted-foreground">
                              {strategy === 'source'
                                ? `${sourceNamespace} (with NS replacement)`
                                : existsInCurrent
                                  ? currentNamespace
                                  : `${sourceNamespace} (fallback, with NS replacement)`}
                            </td>
                            {strategy === 'source' && (
                              <td className="px-4 py-2.5">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="gap-1.5"
                                  disabled={overridesLoading}
                                  onClick={() => {
                                    setEditingChart(r.name)
                                    setEditingDraft(editableOverrides[r.name] || '')
                                  }}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  Edit
                                </Button>
                              </td>
                            )}
                          </tr>
                        )
                      })}
                  </tbody>
                </table>
              </div>

              <div className="mt-6 flex items-center justify-between">
                <Button variant="outline" size="sm" onClick={() => setStep('strategy')}>
                  Back
                </Button>
                <Button size="sm" onClick={handleDeploy} className="gap-2">
                  <Rocket className="h-4 w-4" />
                  Deploy All
                </Button>
              </div>
            </>
          )}

          {(deploying || deployDone) && (
            <>
              <ProgressBar
                current={deployProgress.completed}
                total={deployProgress.total}
                label={
                  deployDone
                    ? errorCount === 0
                      ? 'All charts deployed successfully'
                      : `${successCount} succeeded, ${errorCount} failed`
                    : deployProgress.currentName
                      ? `Deploying ${deployProgress.currentName}...`
                      : 'Starting deployment...'
                }
                className="mb-4"
              />

              {deployDone && (
                <div
                  className={`mb-4 rounded-md px-4 py-3 text-sm ${
                    errorCount === 0
                      ? 'bg-success/20 text-success'
                      : 'bg-warning/20 text-warning'
                  }`}
                >
                  {errorCount === 0
                    ? `All ${successCount} chart${successCount !== 1 ? 's' : ''} deployed successfully.`
                    : `${successCount} succeeded, ${errorCount} failed.`}
                </div>
              )}

              <div className="overflow-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50 text-left">
                      <th className="px-4 py-2.5 font-medium">Chart</th>
                      <th className="px-4 py-2.5 font-medium">Action</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deployStates.map((ds) => (
                      <tr
                        key={ds.name}
                        ref={(el) => { rowRefs.current[ds.name] = el }}
                        className="border-b last:border-b-0"
                      >
                        <td className="px-4 py-2.5 font-medium">{ds.name}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">{ds.chart}</td>
                        <td className="px-4 py-2.5">
                          {ds.status === 'pending' && (
                            <span className="text-muted-foreground">Pending</span>
                          )}
                          {ds.status === 'deploying' && (
                            <span className="flex items-center gap-1.5 text-primary">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Deploying...
                            </span>
                          )}
                          {ds.status === 'success' && (
                            <span className="flex items-center gap-1.5 text-success">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {ds.result?.action === 'install' ? 'Installed' : 'Upgraded'}
                            </span>
                          )}
                          {ds.status === 'error' && (
                            <span className="flex items-center gap-1.5 text-destructive">
                              <XCircle className="h-3.5 w-3.5" />
                              Failed
                            </span>
                          )}
                        </td>
                        <td className="max-w-xs truncate px-4 py-2.5 text-sm text-muted-foreground">
                          {ds.result
                            ? `rev ${ds.result.revision}`
                            : ds.error || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {deployDone && (
                <div className="mt-6 flex justify-end">
                  <Button size="sm" onClick={goBack} className="gap-2">
                    <Check className="h-4 w-4" />
                    Done
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {editingChart && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/50" onClick={() => setEditingChart(null)} />
          <div className="relative z-50 flex w-full max-w-3xl flex-col rounded-lg border bg-background shadow-lg" style={{ height: '80vh' }}>
            <div className="flex items-center justify-between border-b px-6 py-4">
              <div>
                <h3 className="text-lg font-semibold">Edit Overrides</h3>
                <p className="text-sm text-muted-foreground">
                  {editingChart} — use Ctrl+F to search within the editor
                </p>
              </div>
              <button onClick={() => setEditingChart(null)} className="text-muted-foreground hover:text-foreground">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-hidden p-4">
              <CodeEditor
                value={editingDraft}
                onChange={(v) => setEditingDraft(v)}
                language="yaml"
                className="h-full"
                style={{ height: '100%' }}
              />
            </div>
            <div className="flex justify-end gap-2 border-t px-6 py-4">
              <Button variant="outline" size="sm" onClick={() => setEditingChart(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setEditableOverrides((prev) => ({ ...prev, [editingChart]: editingDraft }))
                  setEditingChart(null)
                }}
              >
                Save
              </Button>
            </div>
          </div>
        </div>
      )}

      {accessError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/50" onClick={() => setAccessError(null)} />
          <div className="relative z-50 w-full max-w-md rounded-lg border bg-background p-6 shadow-lg">
            <div className="mb-3 flex items-center gap-2 text-destructive">
              <XCircle className="h-5 w-5" />
              <h3 className="text-lg font-semibold">Access Denied</h3>
            </div>
            <p className="text-sm text-muted-foreground">{accessError}</p>
            <div className="mt-5 flex justify-end">
              <Button size="sm" onClick={() => setAccessError(null)}>
                OK
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
