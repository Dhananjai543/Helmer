/// <reference types="vite/client" />

interface IpcResult<T = unknown> {
  success: boolean
  data?: T
  error?: string
}

interface KubeContext {
  name: string
  cluster: string
  namespace: string
  user: string
  server: string
  isCurrent: boolean
}

interface KubeNamespace {
  name: string
  status: string
  labels: Record<string, string>
}

interface ConfigMapInfo {
  name: string
  dataKeys: string[]
  data: Record<string, string>
  createdAt?: string
}

interface HelmRelease {
  name: string
  namespace: string
  revision: string
  updated: string
  status: string
  chart: string
  chart_name: string
  chart_version: string
  app_version: string
}

interface HelmHistoryEntry {
  revision: number
  updated: string
  status: string
  chart: string
  app_version: string
  description: string
}

interface ReleaseStatus {
  name: string
  namespace: string
  revision: number
  status: string
  chart: string
  chartName: string
  chartVersion: string
  appVersion: string
  lastDeployed: string
  firstDeployed: string
  description: string
  notes: string
}

interface DeployResult {
  name: string
  action: 'install' | 'upgrade'
  revision: string
  status: string
  updated: string
}

interface StartupError {
  type: string
  message: string
}

interface ChartFileEntry {
  name: string
  path: string
  isDir: boolean
  size?: number
  items?: ChartFileEntry[]
}

interface ChartDownloadResult {
  chartId: string
  cached: boolean
  files: ChartFileEntry[]
}

interface CachedChart {
  chartId: string
  name: string
  version: string
  cachedAt: string
  sizeBytes: number
}

interface NexusAsset {
  downloadUrl: string
  path: string
  lastModified?: string
  lastDownloaded?: string
}

interface NexusComponent {
  id: string
  repository: string
  format: string
  group: string
  name: string
  version: string
  assets: NexusAsset[]
}

interface NexusSearchResult {
  items: NexusComponent[]
  continuationToken: string | null
}

interface HelmerApi {
  kube: {
    getContexts(): Promise<IpcResult<KubeContext[]>>
    setContext(name: string): Promise<IpcResult>
    testConnection(contextName?: string): Promise<IpcResult<{ gitVersion: string; platform: string }>>
    getNamespaces(contextName?: string): Promise<IpcResult<KubeNamespace[]>>
    getConfigMaps(namespace: string, labelSelector?: string): Promise<IpcResult<ConfigMapInfo[]>>
    setKubeconfigPath(path: string): Promise<IpcResult>
    selectKubeconfigFile(): Promise<IpcResult<string | null>>
  }
  helm: {
    listReleases(namespace: string): Promise<IpcResult<HelmRelease[]>>
    getReleaseStatus(release: string, namespace: string): Promise<IpcResult<ReleaseStatus>>
    getReleaseValues(release: string, namespace: string): Promise<IpcResult<string>>
    getReleaseNotes(release: string, namespace: string): Promise<IpcResult<string>>
    getReleaseManifest(release: string, namespace: string): Promise<IpcResult<string>>
    getReleaseHistory(release: string, namespace: string): Promise<IpcResult<HelmHistoryEntry[]>>
    rollbackRelease(release: string, namespace: string, revision: number): Promise<IpcResult>
    uninstallRelease(release: string, namespace: string): Promise<IpcResult>
    upgradeRelease(release: string, namespace: string, values: string): Promise<IpcResult>
    upgradeReleaseFromChart(release: string, namespace: string, chartId: string, values: string): Promise<IpcResult>
    downloadChart(name: string, version: string, url?: string, nexusUrl?: string, forceDownload?: boolean): Promise<IpcResult<ChartDownloadResult>>
    listCachedCharts(): Promise<IpcResult<CachedChart[]>>
    getChartFiles(chartId: string, filePath?: string): Promise<IpcResult<ChartFileEntry[] | string>>
    updateChartFile(chartId: string, filePath: string, content: string): Promise<IpcResult>
    clearChartCache(chartId: string): Promise<IpcResult>
    deleteChartFile(chartId: string, filePath: string): Promise<IpcResult<ChartFileEntry[]>>
    importChartEntry(chartId: string, sourcePath: string, targetDir: string, isDir: boolean): Promise<IpcResult<ChartFileEntry[]>>
    replaceSubchart(chartId: string, subchartPath: string, url?: string, localPath?: string): Promise<IpcResult<ChartFileEntry[]>>
    saveFile(defaultName: string, content: string): Promise<IpcResult<string | null>>
    selectLocalFile(): Promise<IpcResult<string | null>>
    selectLocalFolder(): Promise<IpcResult<string | null>>
    selectLocalChart(): Promise<IpcResult<string | null>>
    installReleaseFromChart(releaseName: string, namespace: string, chartId: string, values: string): Promise<IpcResult>
    importLocalChart(localPath: string, name: string, version: string): Promise<IpcResult<ChartDownloadResult>>
    deployFromNamespace(sourceName: string, sourceNamespace: string, targetNamespace: string, values: string, nexusUrl?: string): Promise<IpcResult<DeployResult>>
    validateYaml(content: string): Promise<IpcResult<{ valid: boolean; error: string | null }>>
    searchNexus(nexusUrl: string, params: Record<string, string>): Promise<IpcResult<NexusSearchResult>>
    purgeCache(cutoffDate: string): Promise<IpcResult<{ deletedCount: number; freedBytes: number }>>
    getCacheSize(): Promise<IpcResult<{ sizeBytes: number }>>
  }
  onStartupError(callback: (error: StartupError) => void): void
}

interface Window {
  api: HelmerApi
  __urlUpgradeChartId?: string
  __urlUpgradeChartName?: string
  __urlUpgradeChartVersion?: string
}
