import { useState, useCallback, useMemo, useEffect } from 'react'
import { useApp } from '@/context/AppContext'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Spinner } from './ui/spinner'
import { CodeEditor } from './ui/code-editor'
import {
  ArrowLeft,
  ArrowRight,
  Search,
  Link,
  FileArchive,
  FolderOpen,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  AlertCircle,
  CheckCircle,
  Rocket
} from 'lucide-react'

type ChartSource = 'nexus' | 'url' | 'local-file' | 'local-folder'
type Step = 'source' | 'configure' | 'done'
type SortField = 'name' | 'group' | 'lastUpdated' | 'version' | 'format' | 'repository'
type SortDir = 'asc' | 'desc'

const DEFAULT_NEXUS_URL = 'https://url'

function parseChartFilename(filename: string): { name: string; version: string } {
  const base = filename.replace(/\.tar\.gz$/, '').replace(/\.tgz$/, '')
  const match = base.match(/^(.+?)-(\d+\..+)$/)
  if (match) return { name: match[1], version: match[2] }
  return { name: base, version: 'local' }
}

export function InstallChart(): JSX.Element {
  const { state, goBack, loadReleases } = useApp()
  const namespace = state.selectedNamespace

  const [step, setStep] = useState<Step>('source')
  const [sourceType, setSourceType] = useState<ChartSource | null>(null)

  // Chart info after download/import
  const [chartId, setChartId] = useState<string | null>(null)
  const [chartName, setChartName] = useState('')
  const [chartVersion, setChartVersion] = useState('')

  // Nexus search state
  const [nexusUrl, setNexusUrl] = useState(DEFAULT_NEXUS_URL)
  const [keyword, setKeyword] = useState('')
  const [searchName, setSearchName] = useState('')
  const [searchVersion, setSearchVersion] = useState('')
  const [repository, setRepository] = useState('')
  const [format, setFormat] = useState('helm')
  const [results, setResults] = useState<NexusComponent[]>([])
  const [continuationToken, setContinuationToken] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [sortField, setSortField] = useState<SortField | null>('lastUpdated')
  const [sortDir, setSortDir] = useState<SortDir>('desc')

  // URL input state
  const [urlInput, setUrlInput] = useState('')
  const [urlChartName, setUrlChartName] = useState('')
  const [urlChartVersion, setUrlChartVersion] = useState('')

  // Local file/folder state
  const [localPath, setLocalPath] = useState('')
  const [localName, setLocalName] = useState('')
  const [localVersion, setLocalVersion] = useState('')

  // Common state
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Install config state
  const [releaseName, setReleaseName] = useState('')
  const [overrideValues, setOverrideValues] = useState('')
  const [installing, setInstalling] = useState(false)

  const nexusSortMap: Record<string, string> = {
    name: 'name',
    version: 'version',
    group: 'group',
    repository: 'repository',
    lastUpdated: 'assets.attributes.content.last_modified'
  }

  // Nexus search helpers
  const buildParams = useCallback((): Record<string, string> => {
    const params: Record<string, string> = {}
    if (keyword) params.q = keyword
    if (searchName) params.name = searchName
    if (searchVersion) params.version = searchVersion
    if (repository) params.repository = repository
    if (format) params.format = format
    if (sortField && nexusSortMap[sortField]) {
      params.sort = nexusSortMap[sortField]
      params.direction = sortDir
    }
    return params
  }, [keyword, searchName, searchVersion, repository, format, sortField, sortDir])

  const getLastUpdated = (item: NexusComponent): string => {
    const asset = item.assets?.[0] as Record<string, unknown> | undefined
    return String(asset?.lastModified ?? asset?.lastDownloaded ?? '')
  }

  const formatDate = (iso: string): string => {
    if (!iso) return '--'
    try { return new Date(iso).toLocaleString() } catch { return iso }
  }

  const [pendingServerSort, setPendingServerSort] = useState(false)

  const handleSort = useCallback((field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir('asc')
    }
    if (nexusSortMap[field] && searched) {
      setPendingServerSort(true)
    }
  }, [sortField, searched])

  const sortedResults = useMemo(() => {
    if (!sortField) return results
    if (nexusSortMap[sortField]) return results
    const sorted = [...results]
    sorted.sort((a, b) => {
      let aVal = '', bVal = ''
      switch (sortField) {
        case 'format': aVal = a.format; bVal = b.format; break
        default: return 0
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

  const handleNexusSearch = useCallback(async () => {
    setSearching(true)
    setError(null)
    setResults([])
    setContinuationToken(null)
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
    } catch (err) { setError(String(err)) }
    finally { setSearching(false) }
  }, [nexusUrl, buildParams])

  useEffect(() => {
    if (pendingServerSort) {
      setPendingServerSort(false)
      handleNexusSearch()
    }
  }, [pendingServerSort, handleNexusSearch])

  const handleLoadMore = useCallback(async () => {
    if (!continuationToken) return
    setLoadingMore(true)
    setError(null)
    try {
      const params = { ...buildParams(), continuationToken }
      const result = await window.api.helm.searchNexus(nexusUrl, params)
      if (!result.success) { setError(result.error || 'Failed to load more'); return }
      const data = result.data as NexusSearchResult
      setResults((prev) => [...prev, ...(data.items || [])])
      setContinuationToken(data.continuationToken)
    } catch (err) { setError(String(err)) }
    finally { setLoadingMore(false) }
  }, [continuationToken, nexusUrl, buildParams])

  const handleNexusSelect = useCallback(async (chart: NexusComponent) => {
    const asset = chart.assets?.find(
      (a) => a.downloadUrl?.endsWith('.tgz') || a.downloadUrl?.endsWith('.tar.gz')
    ) || chart.assets?.[0]
    if (!asset?.downloadUrl) { setError('No downloadable asset found'); return }

    setDownloading(true)
    setError(null)
    try {
      const result = await window.api.helm.downloadChart(chart.name, chart.version, namespace, asset.downloadUrl, undefined, true)
      if (!result.success) { setError(result.error || 'Download failed'); return }
      const data = result.data as ChartDownloadResult
      setChartId(data.chartId)
      setChartName(chart.name)
      setChartVersion(chart.version)
      setReleaseName(chart.name)
      setStep('configure')
    } catch (err) { setError(String(err)) }
    finally { setDownloading(false) }
  }, [namespace])

  const handleUrlDownload = useCallback(async () => {
    if (!urlInput || !urlChartName) return
    setDownloading(true)
    setError(null)
    try {
      const ver = urlChartVersion || 'latest'
      const result = await window.api.helm.downloadChart(urlChartName, ver, namespace, urlInput, undefined, true)
      if (!result.success) { setError(result.error || 'Download failed'); return }
      const data = result.data as ChartDownloadResult
      setChartId(data.chartId)
      setChartName(urlChartName)
      setChartVersion(ver)
      setReleaseName(urlChartName)
      setStep('configure')
    } catch (err) { setError(String(err)) }
    finally { setDownloading(false) }
  }, [urlInput, urlChartName, urlChartVersion, namespace])

  const handleLocalFile = useCallback(async () => {
    setError(null)
    try {
      const pick = await window.api.helm.selectLocalChart()
      if (!pick.success || !pick.data) return
      const filePath = pick.data
      const filename = filePath.split(/[/\\]/).pop() || ''
      const parsed = parseChartFilename(filename)
      setLocalPath(filePath)
      setLocalName(parsed.name)
      setLocalVersion(parsed.version)
    } catch (err) { setError(String(err)) }
  }, [])

  const handleLocalFolder = useCallback(async () => {
    setError(null)
    try {
      const pick = await window.api.helm.selectLocalFolder()
      if (!pick.success || !pick.data) return
      const folderPath = pick.data
      const folderName = folderPath.split(/[/\\]/).pop() || 'chart'
      setLocalPath(folderPath)
      setLocalName(folderName)
      setLocalVersion('local')
    } catch (err) { setError(String(err)) }
  }, [])

  const handleLocalImport = useCallback(async () => {
    if (!localPath || !localName || !localVersion) return
    setDownloading(true)
    setError(null)
    try {
      const result = await window.api.helm.importLocalChart(localPath, localName, localVersion, namespace)
      if (!result.success) { setError(result.error || 'Import failed'); return }
      const data = result.data as ChartDownloadResult
      setChartId(data.chartId)
      setChartName(localName)
      setChartVersion(localVersion)
      setReleaseName(localName)
      setStep('configure')
    } catch (err) { setError(String(err)) }
    finally { setDownloading(false) }
  }, [localPath, localName, localVersion, namespace])

  const handleInstall = useCallback(async (withValues: boolean) => {
    if (!chartId || !releaseName) return
    setInstalling(true)
    setError(null)
    setSuccessMsg(null)
    try {
      const values = withValues ? overrideValues : ''
      const result = await window.api.helm.installReleaseFromChart(releaseName, namespace, chartId, values)
      if (!result.success) { setError(result.error || 'Install failed'); return }
      setSuccessMsg(`Successfully installed ${releaseName} (rev 1). Returning to dashboard...`)
      setStep('done')
      await loadReleases()
      setTimeout(() => goBack(), 2000)
    } catch (err) { setError(String(err)) }
    finally { setInstalling(false) }
  }, [chartId, releaseName, namespace, overrideValues, loadReleases, goBack])

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleNexusSearch()
  }, [handleNexusSearch])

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
        <h2 className="text-2xl font-bold tracking-tight">Install Chart</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Install a new Helm chart into{' '}
          <span className="font-medium text-foreground">{namespace}</span>
        </p>
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="mb-4 flex items-center gap-2 rounded-md bg-success/10 px-3 py-2 text-sm text-success">
          <CheckCircle className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Step 1: Choose chart source */}
      {step === 'source' && !sourceType && (
        <div>
          <p className="mb-4 text-sm text-muted-foreground">Choose how to provide the chart:</p>
          <div className="grid grid-cols-2 gap-4">
            <button
              onClick={() => setSourceType('nexus')}
              className="flex flex-col items-center gap-3 rounded-lg border p-6 transition-colors hover:border-primary hover:bg-primary/5"
            >
              <Search className="h-8 w-8 text-primary" />
              <div className="text-center">
                <p className="font-medium">Search Nexus</p>
                <p className="mt-1 text-xs text-muted-foreground">Search and download from Nexus repository</p>
              </div>
            </button>
            <button
              onClick={() => setSourceType('url')}
              className="flex flex-col items-center gap-3 rounded-lg border p-6 transition-colors hover:border-primary hover:bg-primary/5"
            >
              <Link className="h-8 w-8 text-primary" />
              <div className="text-center">
                <p className="font-medium">Direct URL</p>
                <p className="mt-1 text-xs text-muted-foreground">Download from a .tgz URL</p>
              </div>
            </button>
            <button
              onClick={() => { setSourceType('local-file'); handleLocalFile() }}
              className="flex flex-col items-center gap-3 rounded-lg border p-6 transition-colors hover:border-primary hover:bg-primary/5"
            >
              <FileArchive className="h-8 w-8 text-primary" />
              <div className="text-center">
                <p className="font-medium">Local .tgz File</p>
                <p className="mt-1 text-xs text-muted-foreground">Select a chart archive from your machine</p>
              </div>
            </button>
            <button
              onClick={() => { setSourceType('local-folder'); handleLocalFolder() }}
              className="flex flex-col items-center gap-3 rounded-lg border p-6 transition-colors hover:border-primary hover:bg-primary/5"
            >
              <FolderOpen className="h-8 w-8 text-primary" />
              <div className="text-center">
                <p className="font-medium">Local Folder</p>
                <p className="mt-1 text-xs text-muted-foreground">Use a chart directory from your machine</p>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Nexus Search */}
      {step === 'source' && sourceType === 'nexus' && (
        <div>
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">Search for a chart in Nexus to install.</p>
            <Button variant="outline" size="sm" onClick={() => { setSourceType(null); setSearched(false); setResults([]) }}>
              Change Source
            </Button>
          </div>

          <div className="mb-4 rounded-md border p-4">
            <div className="mb-3 grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">Keyword</label>
                <input type="text" value={keyword} onChange={(e) => setKeyword(e.target.value)} onKeyDown={handleKeyDown}
                  placeholder="Any" className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary" />
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">Name</label>
                <input type="text" value={searchName} onChange={(e) => setSearchName(e.target.value)} onKeyDown={handleKeyDown}
                  placeholder="e.g. dop-tools" className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary" />
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">Version</label>
                <input type="text" value={searchVersion} onChange={(e) => setSearchVersion(e.target.value)} onKeyDown={handleKeyDown}
                  placeholder="e.g. 10.4.0" className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary" />
              </div>
            </div>
            <div className="mb-3 grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">Repository</label>
                <input type="text" value={repository} onChange={(e) => setRepository(e.target.value)} onKeyDown={handleKeyDown}
                  placeholder="e.g. nfv.certified" className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary" />
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">Format</label>
                <input type="text" value={format} onChange={(e) => setFormat(e.target.value)} onKeyDown={handleKeyDown}
                  placeholder="e.g. helm" className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary" />
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">Nexus URL</label>
                <input type="text" value={nexusUrl} onChange={(e) => setNexusUrl(e.target.value)} onKeyDown={handleKeyDown}
                  placeholder="https://nexus.example.com" className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary" />
              </div>
            </div>
            <div className="flex justify-end">
              <Button onClick={handleNexusSearch} disabled={searching} className="gap-2" size="sm">
                {searching ? <Spinner /> : <Search className="h-4 w-4" />}
                {searching ? 'Searching...' : 'Search'}
              </Button>
            </div>
          </div>

          {searching && (
            <div className="flex h-32 items-center justify-center"><Spinner /></div>
          )}

          {searched && !searching && (
            <div className="rounded-md border">
              <div className="max-h-[calc(100vh-480px)] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 z-10 bg-background">
                    <tr className="border-b bg-secondary/30">
                      {([['name','Name'],['group','Group'],['lastUpdated','Last Updated'],['version','Version'],['format','Format'],['repository','Repository']] as [SortField,string][]).map(([field, label]) => (
                        <th key={field} onClick={() => handleSort(field)}
                          className="cursor-pointer select-none px-4 py-3 text-left font-medium text-muted-foreground hover:text-foreground">
                          {label}<SortIcon field={field} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedResults.length === 0 ? (
                      <tr><td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">No results found</td></tr>
                    ) : (
                      sortedResults.map((item, idx) => (
                        <tr key={`${item.id}-${idx}`} onClick={() => handleNexusSelect(item)}
                          className="cursor-pointer border-b transition-colors hover:bg-primary/5 last:border-b-0">
                          <td className="px-4 py-3 font-medium">{item.name}</td>
                          <td className="px-4 py-3 text-muted-foreground">{item.group || '--'}</td>
                          <td className="px-4 py-3 text-muted-foreground">{formatDate(getLastUpdated(item))}</td>
                          <td className="px-4 py-3"><Badge variant="outline">{item.version}</Badge></td>
                          <td className="px-4 py-3"><Badge variant="secondary">{item.format}</Badge></td>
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
                  <Button variant="outline" size="sm" onClick={handleLoadMore} disabled={loadingMore} className="gap-2">
                    {loadingMore ? <Spinner /> : <ChevronDown className="h-4 w-4" />}
                    {loadingMore ? 'Loading...' : 'Load More'}
                  </Button>
                )}
              </div>
            </div>
          )}

          {downloading && (
            <div className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Spinner /> Downloading chart...
            </div>
          )}
        </div>
      )}

      {/* Direct URL */}
      {step === 'source' && sourceType === 'url' && (
        <div>
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">Provide a direct .tgz URL to download.</p>
            <Button variant="outline" size="sm" onClick={() => setSourceType(null)}>Change Source</Button>
          </div>
          <div className="rounded-md border p-4">
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">Chart .tgz URL *</label>
                <input type="text" value={urlInput} onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleUrlDownload()}
                  placeholder="https://nexus.example.com/repository/charts/my-chart-1.0.0.tgz"
                  className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary" autoFocus />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">Chart Name *</label>
                  <input type="text" value={urlChartName} onChange={(e) => setUrlChartName(e.target.value)}
                    placeholder="e.g. dop-tools"
                    className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary" />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">Version</label>
                  <input type="text" value={urlChartVersion} onChange={(e) => setUrlChartVersion(e.target.value)}
                    placeholder="auto or 'latest'"
                    className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary" />
                </div>
              </div>
              <div className="flex justify-end">
                <Button size="sm" onClick={handleUrlDownload} disabled={downloading || !urlInput || !urlChartName} className="gap-2">
                  {downloading ? <Spinner /> : null}
                  {downloading ? 'Downloading...' : 'Download'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Local file / folder */}
      {step === 'source' && (sourceType === 'local-file' || sourceType === 'local-folder') && localPath && (
        <div>
          <div className="mb-4 flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {sourceType === 'local-file' ? 'Selected .tgz file' : 'Selected folder'}:{' '}
              <span className="font-medium text-foreground">{localPath}</span>
            </p>
            <Button variant="outline" size="sm" onClick={() => { setSourceType(null); setLocalPath(''); setLocalName(''); setLocalVersion('') }}>
              Change Source
            </Button>
          </div>
          <div className="rounded-md border p-4">
            <div className="mb-3 grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">Chart Name *</label>
                <input type="text" value={localName} onChange={(e) => setLocalName(e.target.value)}
                  placeholder="e.g. dop-tools"
                  className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary" />
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">Version *</label>
                <input type="text" value={localVersion} onChange={(e) => setLocalVersion(e.target.value)}
                  placeholder="e.g. 10.4.0 or 'local'"
                  className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary" />
              </div>
            </div>
            <div className="flex justify-end">
              <Button size="sm" onClick={handleLocalImport} disabled={downloading || !localName || !localVersion} className="gap-2">
                {downloading ? <Spinner /> : null}
                {downloading ? 'Importing...' : 'Import Chart'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Configure and install */}
      {step === 'configure' && chartId && (
        <div>
          <div className="mb-4 flex items-center gap-2">
            <Badge variant="secondary">{chartName}</Badge>
            <Badge variant="outline">v{chartVersion}</Badge>
          </div>

          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium">Release Name *</label>
              <input
                type="text"
                value={releaseName}
                onChange={(e) => setReleaseName(e.target.value)}
                placeholder="e.g. my-release"
                className="h-10 w-full max-w-md rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                The name for this Helm release in {namespace}
              </p>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-sm font-medium">Override Values (optional)</label>
                <p className="text-xs text-muted-foreground">
                  Leave empty to install with chart defaults
                </p>
              </div>
              <div style={{ height: 'calc(100vh - 520px)', minHeight: '200px' }}>
                <CodeEditor
                  value={overrideValues}
                  onChange={(v) => setOverrideValues(v)}
                  language="yaml"
                  className="h-full"
                  style={{ height: '100%' }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t pt-4">
              <Button variant="outline" size="sm" onClick={() => { setStep('source'); setChartId(null) }}>
                Back
              </Button>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleInstall(false)}
                  disabled={installing || !releaseName}
                  className="gap-2"
                >
                  {installing ? <Spinner /> : <Rocket className="h-4 w-4" />}
                  Install with Defaults
                </Button>
                <Button
                  size="sm"
                  onClick={() => handleInstall(true)}
                  disabled={installing || !releaseName || !overrideValues.trim()}
                  className="gap-2"
                >
                  {installing ? <Spinner /> : <Rocket className="h-4 w-4" />}
                  Install with Overrides
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 3: Done */}
      {step === 'done' && (
        <div className="flex h-48 flex-col items-center justify-center gap-3">
          <CheckCircle className="h-12 w-12 text-success" />
          <p className="text-lg font-medium">Installation Complete</p>
          <p className="text-sm text-muted-foreground">Redirecting to dashboard...</p>
        </div>
      )}
    </div>
  )
}
