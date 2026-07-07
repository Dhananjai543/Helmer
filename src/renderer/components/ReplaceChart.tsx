import { useState, useCallback, useMemo, useEffect } from 'react'
import { useApp } from '@/context/AppContext'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Spinner } from './ui/spinner'
import { ConfirmDialog } from './ui/confirm-dialog'
import {
  Search,
  ChevronDown,
  ChevronRight,
  AlertCircle,
  CheckCircle,
  ArrowLeft,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  FilePlus,
  Plus,
  X
} from 'lucide-react'
import { CodeEditor } from './ui/code-editor'

type SortField = 'name' | 'group' | 'lastUpdated' | 'version' | 'format' | 'repository'
type SortDir = 'asc' | 'desc'

const DEFAULT_NEXUS_URL = 'https://url'

export function ReplaceChart(): JSX.Element {
  const { state, dispatch, goBack, loadReleases } = useApp()
  const release = state.selectedRelease!
  const namespace = state.selectedNamespace

  // Search filters
  const [nexusUrl, setNexusUrl] = useState(DEFAULT_NEXUS_URL)
  const [keyword, setKeyword] = useState('')
  const [name, setName] = useState(release.chart_name || '')
  const [version, setVersion] = useState('')
  const [repository, setRepository] = useState('')
  const [format, setFormat] = useState('helm')

  // Results
  const [results, setResults] = useState<NexusComponent[]>([])
  const [continuationToken, setContinuationToken] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  // Sorting
  const [sortField, setSortField] = useState<SortField | null>('lastUpdated')
  const [sortDir, setSortDir] = useState<SortDir>('desc')

  // Selection + upgrade
  const [selectedChart, setSelectedChart] = useState<NexusComponent | null>(null)
  const [showConfirm, setShowConfirm] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Values review step
  const [reviewStep, setReviewStep] = useState(false)
  const [downloadedChartId, setDownloadedChartId] = useState<string | null>(null)
  const [overrideValues, setOverrideValues] = useState('')
  const [preparing, setPreparing] = useState(false)

  // Additional override files
  const [additionalOverrides, setAdditionalOverrides] = useState<{ id: string; label: string; content: string }[]>([])
  const [showAdditionalOverrides, setShowAdditionalOverrides] = useState(false)
  const [activeOverrideId, setActiveOverrideId] = useState<string | null>(null)

  const nexusSortMap: Record<string, string> = {
    name: 'name',
    version: 'version',
    group: 'group',
    repository: 'repository',
    lastUpdated: 'assets.attributes.content.last_modified'
  }

  const buildParams = useCallback((): Record<string, string> => {
    const params: Record<string, string> = {}
    if (keyword) params.q = keyword
    if (name) params.name = name
    if (version) params.version = version
    if (repository) params.repository = repository
    if (format) params.format = format
    if (sortField && nexusSortMap[sortField]) {
      params.sort = nexusSortMap[sortField]
      params.direction = sortDir
    }
    return params
  }, [keyword, name, version, repository, format, sortField, sortDir])

  const getLastUpdated = (item: NexusComponent): string => {
    const asset = item.assets?.[0] as Record<string, unknown> | undefined
    const lm = asset?.lastModified ?? asset?.lastDownloaded ?? ''
    return String(lm || '')
  }

  const formatDate = (iso: string): string => {
    if (!iso) return '--'
    try {
      return new Date(iso).toLocaleString()
    } catch {
      return iso
    }
  }

  const [pendingServerSort, setPendingServerSort] = useState(false)

  const handleSort = useCallback(
    (field: SortField) => {
      if (sortField === field) {
        setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
      } else {
        setSortField(field)
        setSortDir('asc')
      }
      if (nexusSortMap[field] && searched) {
        setPendingServerSort(true)
      }
    },
    [sortField, searched]
  )

  const sortedResults = useMemo(() => {
    if (!sortField) return results
    if (nexusSortMap[sortField]) return results
    const sorted = [...results]
    sorted.sort((a, b) => {
      let aVal = ''
      let bVal = ''
      switch (sortField) {
        case 'format':
          aVal = a.format; bVal = b.format; break
        default:
          return 0
      }
      const cmp = aVal.localeCompare(bVal, undefined, { numeric: true, sensitivity: 'base' })
      return sortDir === 'asc' ? cmp : -cmp
    })
    return sorted
  }, [results, sortField, sortDir])

  const SortIcon = ({ field }: { field: SortField }): JSX.Element => {
    if (sortField !== field) return <ArrowUpDown className="ml-1 inline h-3 w-3 opacity-40" />
    return sortDir === 'asc'
      ? <ArrowUp className="ml-1 inline h-3 w-3" />
      : <ArrowDown className="ml-1 inline h-3 w-3" />
  }

  const handleSearch = useCallback(async () => {
    setSearching(true)
    setError(null)
    setSuccessMsg(null)
    setResults([])
    setContinuationToken(null)
    setSelectedChart(null)
    setSearched(true)

    const MAX_AUTO_FETCH = 200
    try {
      const allItems: NexusComponent[] = []
      let token: string | null = null

      while (allItems.length < MAX_AUTO_FETCH) {
        const params = { ...buildParams(), ...(token ? { continuationToken: token } : {}) }
        const result = await window.api.helm.searchNexus(nexusUrl, params)
        if (!result.success) { setError(result.error || 'Search failed'); return }
        const data = result.data as NexusSearchResult
        allItems.push(...(data.items || []))
        token = data.continuationToken
        if (!token) break
      }

      setResults(allItems)
      setContinuationToken(token)
    } catch (err) {
      setError(String(err))
    } finally {
      setSearching(false)
    }
  }, [nexusUrl, buildParams])

  useEffect(() => {
    if (pendingServerSort) {
      setPendingServerSort(false)
      handleSearch()
    }
  }, [pendingServerSort, handleSearch])

  const handleLoadMore = useCallback(async () => {
    if (!continuationToken) return
    setLoadingMore(true)
    setError(null)

    try {
      const params = { ...buildParams(), continuationToken }
      const result = await window.api.helm.searchNexus(nexusUrl, params)
      if (!result.success) {
        setError(result.error || 'Failed to load more')
        return
      }
      const data = result.data as NexusSearchResult
      setResults((prev) => [...prev, ...(data.items || [])])
      setContinuationToken(data.continuationToken)
    } catch (err) {
      setError(String(err))
    } finally {
      setLoadingMore(false)
    }
  }, [continuationToken, nexusUrl, buildParams])

  const handleSelectChart = useCallback((chart: NexusComponent) => {
    setSelectedChart(chart)
    setShowConfirm(true)
  }, [])

  const handleConfirmSelection = useCallback(async () => {
    if (!selectedChart) return
    setPreparing(true)
    setError(null)

    try {
      const asset =
        selectedChart.assets?.find(
          (a) => a.downloadUrl?.endsWith('.tgz') || a.downloadUrl?.endsWith('.tar.gz')
        ) || selectedChart.assets?.[0]

      if (!asset?.downloadUrl) {
        setError('No downloadable asset found for this chart')
        setPreparing(false)
        return
      }

      const downloadResult = await window.api.helm.downloadChart(
        selectedChart.name,
        selectedChart.version,
        namespace,
        asset.downloadUrl,
        undefined,
        true
      )
      if (!downloadResult.success) {
        setError(downloadResult.error || 'Failed to download chart')
        setPreparing(false)
        return
      }
      setDownloadedChartId((downloadResult.data as ChartDownloadResult).chartId)

      const valuesResult = await window.api.helm.getReleaseValues(release.name, namespace)
      setOverrideValues(valuesResult.success ? String(valuesResult.data || '') : '')

      setShowConfirm(false)
      setReviewStep(true)
    } catch (err) {
      setError(String(err))
    } finally {
      setPreparing(false)
    }
  }, [selectedChart, release.name, namespace])

  const handleUpgrade = useCallback(async () => {
    if (!downloadedChartId || !selectedChart) return
    setReplacing(true)
    setError(null)
    setSuccessMsg(null)

    try {
      const additional = additionalOverrides
        .map((o) => o.content)
        .filter((c) => c.trim() !== '')
      const upgradeResult = await window.api.helm.upgradeReleaseFromChart(
        release.name,
        namespace,
        downloadedChartId,
        overrideValues,
        additional.length > 0 ? additional : undefined
      )

      if (!upgradeResult.success) {
        setError(upgradeResult.error || 'Upgrade failed')
        setReplacing(false)
        return
      }

      setSuccessMsg(
        `Successfully replaced with ${selectedChart.name} v${selectedChart.version}. Navigating back...`
      )

      const freshReleases = await window.api.helm.listReleases(namespace)
      if (freshReleases.success && freshReleases.data) {
        dispatch({ type: 'SET_RELEASES', releases: freshReleases.data })
        const updated = freshReleases.data.find((r) => r.name === release.name)
        if (updated) {
          dispatch({ type: 'SET_SELECTED_RELEASE', release: updated })
        }
      }
      setTimeout(() => goBack(), 1500)
    } catch (err) {
      setError(String(err))
    } finally {
      setReplacing(false)
    }
  }, [downloadedChartId, selectedChart, release.name, namespace, overrideValues, additionalOverrides, dispatch, goBack])

  const handleBackToSearch = useCallback(() => {
    setReviewStep(false)
    setDownloadedChartId(null)
    setOverrideValues('')
  }, [])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') handleSearch()
    },
    [handleSearch]
  )

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={goBack} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h2 className="text-2xl font-bold tracking-tight">Replace Chart</h2>
          <Badge variant="secondary">{release.name}</Badge>
          <Badge variant="outline">{release.chart}</Badge>
        </div>
      </div>

      {!reviewStep && (
        <p className="text-sm text-muted-foreground">
          Search for a chart in Nexus to replace the current chart.
        </p>
      )}
      {reviewStep && selectedChart && (
        <p className="text-sm text-muted-foreground">
          Replacing with <strong>{selectedChart.name} v{selectedChart.version}</strong> from{' '}
          <strong>{selectedChart.repository}</strong>. Review and edit the override values below,
          then click Upgrade.
        </p>
      )}

      {/* Search Filters - hidden during review */}
      {!reviewStep && <div className="rounded-md border p-4">
        <div className="mb-3 grid grid-cols-3 gap-3">
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Keyword</label>
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Any"
              className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="e.g. dop-tools"
              className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Version</label>
            <input
              type="text"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="e.g. 10.4.0-develop.78"
              className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
        </div>
        <div className="mb-3 grid grid-cols-3 gap-3">
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Repository</label>
            <input
              type="text"
              value={repository}
              onChange={(e) => setRepository(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="e.g. nfv.certified"
              className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Format</label>
            <input
              type="text"
              value={format}
              onChange={(e) => setFormat(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="e.g. helm, maven2"
              className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-muted-foreground">Nexus URL</label>
            <input
              type="text"
              value={nexusUrl}
              onChange={(e) => setNexusUrl(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="https://nexus.example.com"
              className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <Button onClick={handleSearch} disabled={searching} className="gap-2" size="sm">
            {searching ? <Spinner /> : <Search className="h-4 w-4" />}
            {searching ? 'Searching...' : 'Search'}
          </Button>
        </div>
      </div>}

      {/* Status Messages */}
      {error && (
        <div className="flex items-center gap-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-md bg-success/10 px-3 py-2 text-sm text-success">
          <CheckCircle className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Results Table - hidden during review */}
      {!reviewStep && searched && !searching && (
        <div className="rounded-md border">
          <div className="max-h-[calc(100vh-420px)] overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-background">
                <tr className="border-b bg-secondary/30">
                  {([
                    ['name', 'Name'],
                    ['group', 'Group'],
                    ['lastUpdated', 'Last Updated'],
                    ['version', 'Version'],
                    ['format', 'Format'],
                    ['repository', 'Repository']
                  ] as [SortField, string][]).map(([field, label]) => (
                    <th
                      key={field}
                      onClick={() => handleSort(field)}
                      className="cursor-pointer select-none px-4 py-3 text-left font-medium text-muted-foreground hover:text-foreground"
                    >
                      {label}
                      <SortIcon field={field} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedResults.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                      No components matched the filter criteria
                    </td>
                  </tr>
                ) : (
                  sortedResults.map((item, idx) => (
                    <tr
                      key={`${item.id}-${idx}`}
                      onClick={() => handleSelectChart(item)}
                      className="cursor-pointer border-b transition-colors hover:bg-primary/5 last:border-b-0"
                    >
                      <td className="px-4 py-3 font-medium">{item.name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{item.group || '--'}</td>
                      <td className="px-4 py-3 text-muted-foreground">{formatDate(getLastUpdated(item))}</td>
                      <td className="px-4 py-3">
                        <Badge variant="outline">{item.version}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="secondary">{item.format}</Badge>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{item.repository}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t px-4 py-3">
            <span className="text-xs text-muted-foreground">
              {results.length} chart{results.length !== 1 ? 's' : ''} loaded{continuationToken ? ' (more available)' : ''}
            </span>
            {continuationToken && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="gap-2"
              >
                {loadingMore ? <Spinner /> : <ChevronDown className="h-4 w-4" />}
                {loadingMore ? 'Loading...' : 'Load More'}
              </Button>
            )}
          </div>
        </div>
      )}

      {!reviewStep && searching && (
        <div className="flex h-32 items-center justify-center">
          <Spinner />
        </div>
      )}

      {/* Values Review Step */}
      {reviewStep && selectedChart && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Badge variant="secondary">{selectedChart.name}</Badge>
              <Badge variant="outline">v{selectedChart.version}</Badge>
              <span className="text-xs text-muted-foreground">from {selectedChart.repository}</span>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  try {
                    const result = await window.api.helm.selectOverrideFile()
                    if (!result.success || !result.data) return
                    const { fileName, content } = result.data
                    const id = `override-${Date.now()}`
                    setAdditionalOverrides((prev) => [...prev, { id, label: fileName, content }])
                    setShowAdditionalOverrides(true)
                    setActiveOverrideId(id)
                  } catch { /* cancelled */ }
                }}
                className="gap-2"
              >
                <FilePlus className="h-4 w-4" />
                Add File
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const id = `override-${Date.now()}`
                  setAdditionalOverrides((prev) => [...prev, { id, label: `override-${prev.length + 1}.yaml`, content: '' }])
                  setShowAdditionalOverrides(true)
                  setActiveOverrideId(id)
                }}
                className="gap-2"
              >
                <Plus className="h-4 w-4" />
                Add Override
              </Button>
              <Button variant="outline" size="sm" onClick={handleBackToSearch}>
                Back to Search
              </Button>
              <Button
                size="sm"
                className="gap-2"
                onClick={handleUpgrade}
                disabled={replacing}
              >
                {replacing ? <Spinner /> : null}
                {replacing ? 'Upgrading...' : 'Upgrade'}
              </Button>
            </div>
          </div>
          <div className="rounded-md border">
            <div className="border-b bg-secondary/10 px-4 py-2">
              <span className="text-xs font-medium text-muted-foreground">
                Override Values (edit to keep only the values you want — new chart defaults will apply for everything else)
              </span>
            </div>
            <textarea
              value={overrideValues}
              onChange={(e) => setOverrideValues(e.target.value)}
              spellCheck={false}
              className="w-full resize-none bg-transparent p-4 font-mono text-sm leading-relaxed focus:outline-none"
              style={{ height: additionalOverrides.length > 0 ? 'calc(100vh - 520px)' : 'calc(100vh - 340px)', minHeight: '200px' }}
            />
          </div>
          {additionalOverrides.length > 0 && (
            <div className="rounded-md border">
              <button
                onClick={() => setShowAdditionalOverrides(!showAdditionalOverrides)}
                className="flex w-full items-center gap-2 px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                {showAdditionalOverrides ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                Additional Overrides ({additionalOverrides.length})
                <span className="ml-auto text-xs text-muted-foreground">
                  Merged on top of main values (later overrides earlier)
                </span>
              </button>
              {showAdditionalOverrides && (
                <div className="border-t">
                  <div className="flex gap-1 border-b bg-secondary/20 px-2 py-1">
                    {additionalOverrides.map((ov) => (
                      <div
                        key={ov.id}
                        className={`flex items-center gap-1 rounded px-2 py-1 text-xs cursor-pointer ${
                          activeOverrideId === ov.id
                            ? 'bg-primary/10 text-primary font-medium'
                            : 'hover:bg-secondary text-muted-foreground'
                        }`}
                        onClick={() => setActiveOverrideId(ov.id)}
                      >
                        <span className="max-w-[120px] truncate">{ov.label}</span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            setAdditionalOverrides((prev) => prev.filter((o) => o.id !== ov.id))
                            setActiveOverrideId((curr) => (curr === ov.id ? null : curr))
                          }}
                          className="ml-1 rounded p-0.5 hover:bg-destructive/20 hover:text-destructive"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                  {activeOverrideId && (
                    <div style={{ height: '180px' }}>
                      <CodeEditor
                        value={additionalOverrides.find((o) => o.id === activeOverrideId)?.content || ''}
                        onChange={(v) =>
                          setAdditionalOverrides((prev) =>
                            prev.map((o) => (o.id === activeOverrideId ? { ...o, content: v } : o))
                          )
                        }
                        language="yaml"
                        style={{ height: '100%' }}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Confirm Selection Dialog */}
      {selectedChart && (
        <ConfirmDialog
          open={showConfirm}
          title="Replace Chart"
          message={
            <span>
              Replace <strong>{release.name}</strong> (currently{' '}
              <strong>{release.chart}</strong>) with{' '}
              <strong>
                {selectedChart.name} v{selectedChart.version}
              </strong>{' '}
              from repository <strong>{selectedChart.repository}</strong>?
              <br />
              <br />
              <span className="text-muted-foreground">
                You will be able to review and edit the override values before upgrading.
              </span>
            </span>
          }
          confirmLabel="Continue"
          loading={preparing}
          onConfirm={handleConfirmSelection}
          onCancel={() => {
            setShowConfirm(false)
            setSelectedChart(null)
          }}
        />
      )}
    </div>
  )
}
