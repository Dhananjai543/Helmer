import { contextBridge, ipcRenderer } from 'electron'

export interface IpcResult<T = unknown> {
  success: boolean
  data?: T
  error?: string
}

export interface KubeContext {
  name: string
  cluster: string
  namespace: string
  user: string
  server: string
  isCurrent: boolean
}

export interface KubeNamespace {
  name: string
  status: string
  labels: Record<string, string>
}

export interface ConfigMapInfo {
  name: string
  dataKeys: string[]
  data: Record<string, string>
  createdAt?: string
}

export interface HelmRelease {
  name: string
  namespace: string
  revision: string
  updated: string
  status: string
  chart: string
  app_version: string
}

export interface StartupError {
  type: string
  message: string
}

const api = {
  kube: {
    getContexts: (): Promise<IpcResult<KubeContext[]>> =>
      ipcRenderer.invoke('kube:getContexts'),
    setContext: (name: string): Promise<IpcResult> =>
      ipcRenderer.invoke('kube:setContext', name),
    testConnection: (contextName?: string): Promise<IpcResult<{ gitVersion: string; platform: string }>> =>
      ipcRenderer.invoke('kube:testConnection', contextName),
    getNamespaces: (contextName?: string): Promise<IpcResult<KubeNamespace[]>> =>
      ipcRenderer.invoke('kube:getNamespaces', contextName),
    getConfigMaps: (namespace: string, labelSelector?: string): Promise<IpcResult<ConfigMapInfo[]>> =>
      ipcRenderer.invoke('kube:getConfigMaps', namespace, labelSelector),
    setKubeconfigPath: (path: string): Promise<IpcResult> =>
      ipcRenderer.invoke('kube:setKubeconfigPath', path),
    selectKubeconfigFile: (): Promise<IpcResult<string | null>> =>
      ipcRenderer.invoke('kube:selectKubeconfigFile')
  },
  helm: {
    listReleases: (namespace: string): Promise<IpcResult<HelmRelease[]>> =>
      ipcRenderer.invoke('helm:listReleases', namespace),
    getReleaseStatus: (release: string, namespace: string): Promise<IpcResult<string>> =>
      ipcRenderer.invoke('helm:getReleaseStatus', release, namespace),
    getReleaseValues: (release: string, namespace: string): Promise<IpcResult<string>> =>
      ipcRenderer.invoke('helm:getReleaseValues', release, namespace),
    getReleaseNotes: (release: string, namespace: string): Promise<IpcResult<string>> =>
      ipcRenderer.invoke('helm:getReleaseNotes', release, namespace),
    getReleaseManifest: (release: string, namespace: string): Promise<IpcResult<string>> =>
      ipcRenderer.invoke('helm:getReleaseManifest', release, namespace),
    getReleaseHistory: (release: string, namespace: string): Promise<IpcResult<unknown[]>> =>
      ipcRenderer.invoke('helm:getReleaseHistory', release, namespace),
    uninstallRelease: (release: string, namespace: string): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:uninstallRelease', release, namespace),
    rollbackRelease: (release: string, namespace: string, revision: number): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:rollbackRelease', release, namespace, revision),
    upgradeRelease: (release: string, namespace: string, values: string, additionalValues?: string[]): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:upgradeRelease', release, namespace, values, additionalValues),
    upgradeReleaseFromChart: (release: string, namespace: string, chartId: string, values: string, additionalValues?: string[]): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:upgradeReleaseFromChart', release, namespace, chartId, values, additionalValues),
    downloadChart: (name: string, version: string, namespace: string, url?: string, nexusUrl?: string, forceDownload?: boolean): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:downloadChart', name, version, namespace, url, nexusUrl, forceDownload),
    listCachedCharts: (namespace: string): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:listCachedCharts', namespace),
    getChartFiles: (chartId: string, namespace: string, filePath?: string): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:getChartFiles', chartId, namespace, filePath),
    updateChartFile: (chartId: string, namespace: string, filePath: string, content: string): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:updateChartFile', chartId, namespace, filePath, content),
    clearChartCache: (chartId: string, namespace: string): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:clearChartCache', chartId, namespace),
    deleteChartFile: (chartId: string, namespace: string, filePath: string): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:deleteChartFile', chartId, namespace, filePath),
    importChartEntry: (chartId: string, namespace: string, sourcePath: string, targetDir: string, isDir: boolean): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:importChartEntry', chartId, namespace, sourcePath, targetDir, isDir),
    replaceSubchart: (chartId: string, namespace: string, subchartPath: string, url?: string, localPath?: string): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:replaceSubchart', chartId, namespace, subchartPath, url, localPath),
    saveFile: (defaultName: string, content: string): Promise<IpcResult<string | null>> =>
      ipcRenderer.invoke('helm:saveFile', defaultName, content),
    selectLocalFile: (): Promise<IpcResult<string | null>> =>
      ipcRenderer.invoke('helm:selectLocalFile'),
    selectLocalFolder: (): Promise<IpcResult<string | null>> =>
      ipcRenderer.invoke('helm:selectLocalFolder'),
    selectLocalChart: (): Promise<IpcResult<string | null>> =>
      ipcRenderer.invoke('helm:selectLocalChart'),
    readLocalFile: (filePath: string): Promise<IpcResult<string>> =>
      ipcRenderer.invoke('helm:readLocalFile', filePath),
    selectOverrideFile: (): Promise<IpcResult<{ filePath: string; fileName: string; content: string } | null>> =>
      ipcRenderer.invoke('helm:selectOverrideFile'),
    installReleaseFromChart: (releaseName: string, namespace: string, chartId: string, values: string, additionalValues?: string[]): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:installReleaseFromChart', releaseName, namespace, chartId, values, additionalValues),
    importLocalChart: (localPath: string, name: string, version: string, namespace: string): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:importLocalChart', localPath, name, version, namespace),
    deployFromNamespace: (sourceName: string, sourceNamespace: string, targetNamespace: string, values: string, nexusUrl?: string): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:deployFromNamespace', sourceName, sourceNamespace, targetNamespace, values, nexusUrl),
    validateYaml: (content: string): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:validateYaml', content),
    searchNexus: (nexusUrl: string, params: Record<string, string>): Promise<IpcResult> =>
      ipcRenderer.invoke('helm:searchNexus', nexusUrl, params),
    purgeCache: (cutoffDate: string): Promise<IpcResult<{ deletedCount: number; freedBytes: number }>> =>
      ipcRenderer.invoke('helm:purgeCache', cutoffDate),
    getCacheSize: (): Promise<IpcResult<{ sizeBytes: number }>> =>
      ipcRenderer.invoke('helm:getCacheSize')
  },
  onStartupError: (callback: (error: StartupError) => void): void => {
    ipcRenderer.on('startup-error', (_event, error) => callback(error))
  }
}

contextBridge.exposeInMainWorld('api', api)
