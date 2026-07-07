import { ipcMain, dialog, BrowserWindow } from 'electron'
import { join } from 'path'
import { homedir } from 'os'
import { writeFileSync, readFileSync } from 'fs'
import { callSidecar } from '../sidecar'

const HELMER_CHARTS_DIR = join(homedir(), '.helmer', 'charts')

export function registerHelmHandlers(): void {
  ipcMain.handle('helm:listReleases', async (_event, namespace: string) => {
    return callSidecar('GET', `/api/releases?namespace=${encodeURIComponent(namespace)}`)
  })

  ipcMain.handle(
    'helm:getReleaseStatus',
    async (_event, releaseName: string, namespace: string) => {
      return callSidecar(
        'GET',
        `/api/releases/${encodeURIComponent(releaseName)}/status?namespace=${encodeURIComponent(namespace)}`
      )
    }
  )

  ipcMain.handle(
    'helm:getReleaseValues',
    async (_event, releaseName: string, namespace: string) => {
      return callSidecar(
        'GET',
        `/api/releases/${encodeURIComponent(releaseName)}/values?namespace=${encodeURIComponent(namespace)}`
      )
    }
  )

  ipcMain.handle(
    'helm:getReleaseNotes',
    async (_event, releaseName: string, namespace: string) => {
      return callSidecar(
        'GET',
        `/api/releases/${encodeURIComponent(releaseName)}/notes?namespace=${encodeURIComponent(namespace)}`
      )
    }
  )

  ipcMain.handle(
    'helm:getReleaseManifest',
    async (_event, releaseName: string, namespace: string) => {
      return callSidecar(
        'GET',
        `/api/releases/${encodeURIComponent(releaseName)}/manifest?namespace=${encodeURIComponent(namespace)}`
      )
    }
  )

  ipcMain.handle(
    'helm:getReleaseHistory',
    async (_event, releaseName: string, namespace: string) => {
      return callSidecar(
        'GET',
        `/api/releases/${encodeURIComponent(releaseName)}/history?namespace=${encodeURIComponent(namespace)}`
      )
    }
  )

  ipcMain.handle(
    'helm:uninstallRelease',
    async (_event, releaseName: string, namespace: string) => {
      return callSidecar(
        'DELETE',
        `/api/releases/${encodeURIComponent(releaseName)}?namespace=${encodeURIComponent(namespace)}`
      )
    }
  )

  ipcMain.handle(
    'helm:rollbackRelease',
    async (_event, releaseName: string, namespace: string, revision: number) => {
      return callSidecar('POST', `/api/releases/${encodeURIComponent(releaseName)}/rollback`, {
        namespace,
        revision
      })
    }
  )

  ipcMain.handle(
    'helm:upgradeRelease',
    async (_event, releaseName: string, namespace: string, values: string, additionalValues?: string[]) => {
      return callSidecar('POST', `/api/releases/${encodeURIComponent(releaseName)}/upgrade`, {
        namespace,
        values,
        additionalValues: additionalValues || []
      })
    }
  )

  ipcMain.handle(
    'helm:upgradeReleaseFromChart',
    async (_event, releaseName: string, namespace: string, chartId: string, values: string, additionalValues?: string[]) => {
      return callSidecar(
        'POST',
        `/api/releases/${encodeURIComponent(releaseName)}/upgrade-from-chart`,
        { namespace, chartId, values, additionalValues: additionalValues || [] }
      )
    }
  )

  ipcMain.handle(
    'helm:downloadChart',
    async (_event, name: string, version: string, namespace: string, url?: string, nexusUrl?: string, forceDownload?: boolean) => {
      return callSidecar('POST', '/api/charts/download', {
        name,
        version,
        namespace,
        url: url || '',
        nexusUrl: nexusUrl || '',
        forceDownload: forceDownload || false
      })
    }
  )

  ipcMain.handle('helm:listCachedCharts', async (_event, namespace: string) => {
    return callSidecar('GET', `/api/charts/cache?namespace=${encodeURIComponent(namespace)}`)
  })

  ipcMain.handle(
    'helm:getChartFiles',
    async (_event, chartId: string, namespace: string, filePath?: string) => {
      let query = `?namespace=${encodeURIComponent(namespace)}`
      if (filePath) query += `&path=${encodeURIComponent(filePath)}`
      return callSidecar('GET', `/api/charts/${encodeURIComponent(chartId)}/files${query}`)
    }
  )

  ipcMain.handle(
    'helm:updateChartFile',
    async (_event, chartId: string, namespace: string, filePath: string, content: string) => {
      return callSidecar(
        'PUT',
        `/api/charts/${encodeURIComponent(chartId)}/files?namespace=${encodeURIComponent(namespace)}&path=${encodeURIComponent(filePath)}`,
        { content }
      )
    }
  )

  ipcMain.handle('helm:clearChartCache', async (_event, chartId: string, namespace: string) => {
    return callSidecar('DELETE', `/api/charts/${encodeURIComponent(chartId)}/cache?namespace=${encodeURIComponent(namespace)}`)
  })

  ipcMain.handle(
    'helm:deleteChartFile',
    async (_event, chartId: string, namespace: string, filePath: string) => {
      return callSidecar(
        'DELETE',
        `/api/charts/${encodeURIComponent(chartId)}/files?namespace=${encodeURIComponent(namespace)}&path=${encodeURIComponent(filePath)}`
      )
    }
  )

  ipcMain.handle(
    'helm:importChartEntry',
    async (_event, chartId: string, namespace: string, sourcePath: string, targetDir: string, isDir: boolean) => {
      return callSidecar('POST', `/api/charts/${encodeURIComponent(chartId)}/import`, {
        sourcePath,
        targetDir,
        isDir,
        namespace
      })
    }
  )

  ipcMain.handle(
    'helm:replaceSubchart',
    async (_event, chartId: string, namespace: string, subchartPath: string, url?: string, localPath?: string) => {
      return callSidecar(
        'POST',
        `/api/charts/${encodeURIComponent(chartId)}/replace-subchart`,
        { subchartPath, namespace, url: url || '', localPath: localPath || '' }
      )
    }
  )

  ipcMain.handle('helm:saveFile', async (_event, defaultName: string, content: string) => {
    const win = BrowserWindow.getFocusedWindow()
    const result = await dialog.showSaveDialog(win!, {
      title: 'Save File',
      defaultPath: defaultName,
      filters: [
        { name: 'YAML Files', extensions: ['yaml', 'yml'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    })
    if (result.canceled || !result.filePath) {
      return { success: true, data: null }
    }
    try {
      writeFileSync(result.filePath, content, 'utf-8')
      return { success: true, data: result.filePath }
    } catch (err) {
      return { success: false, error: String(err) }
    }
  })

  ipcMain.handle('helm:selectLocalFile', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const result = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      title: 'Select a file to add',
      defaultPath: HELMER_CHARTS_DIR
    })
    if (result.canceled || result.filePaths.length === 0) {
      return { success: true, data: null }
    }
    return { success: true, data: result.filePaths[0] }
  })

  ipcMain.handle('helm:selectLocalFolder', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const result = await dialog.showOpenDialog(win!, {
      properties: ['openDirectory'],
      title: 'Select a folder to add',
      defaultPath: HELMER_CHARTS_DIR
    })
    if (result.canceled || result.filePaths.length === 0) {
      return { success: true, data: null }
    }
    return { success: true, data: result.filePaths[0] }
  })

  ipcMain.handle('helm:selectLocalChart', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const result = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      title: 'Select a .tgz chart file',
      defaultPath: HELMER_CHARTS_DIR,
      filters: [{ name: 'Chart Archives', extensions: ['tgz', 'tar.gz'] }]
    })
    if (result.canceled || result.filePaths.length === 0) {
      return { success: true, data: null }
    }
    return { success: true, data: result.filePaths[0] }
  })

  ipcMain.handle('helm:readLocalFile', async (_event, filePath: string) => {
    try {
      const content = readFileSync(filePath, 'utf-8')
      return { success: true, data: content }
    } catch (err) {
      return { success: false, error: `Failed to read file: ${err}` }
    }
  })

  ipcMain.handle('helm:selectOverrideFile', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const result = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      title: 'Select an override values file',
      filters: [
        { name: 'YAML Files', extensions: ['yaml', 'yml'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    })
    if (result.canceled || result.filePaths.length === 0) {
      return { success: true, data: null }
    }
    const filePath = result.filePaths[0]
    try {
      const content = readFileSync(filePath, 'utf-8')
      const fileName = filePath.split(/[/\\]/).pop() || 'override.yaml'
      return { success: true, data: { filePath, fileName, content } }
    } catch (err) {
      return { success: false, error: `Failed to read file: ${err}` }
    }
  })

  ipcMain.handle(
    'helm:installReleaseFromChart',
    async (
      _event,
      releaseName: string,
      namespace: string,
      chartId: string,
      values: string,
      additionalValues?: string[]
    ) => {
      return callSidecar('POST', '/api/releases/install-from-chart', {
        releaseName,
        namespace,
        chartId,
        values,
        additionalValues: additionalValues || []
      })
    }
  )

  ipcMain.handle(
    'helm:importLocalChart',
    async (_event, localPath: string, name: string, version: string, namespace: string) => {
      return callSidecar('POST', '/api/charts/import-local', {
        localPath,
        name,
        version,
        namespace
      })
    }
  )

  ipcMain.handle(
    'helm:deployFromNamespace',
    async (
      _event,
      sourceName: string,
      sourceNamespace: string,
      targetNamespace: string,
      values: string,
      nexusUrl?: string
    ) => {
      return callSidecar('POST', '/api/releases/deploy-from-namespace', {
        sourceName,
        sourceNamespace,
        targetNamespace,
        values,
        nexusUrl: nexusUrl || ''
      })
    }
  )

  ipcMain.handle('helm:validateYaml', async (_event, content: string) => {
    return callSidecar('POST', '/api/yaml/validate', { content })
  })

  ipcMain.handle(
    'helm:searchNexus',
    async (_event, nexusUrl: string, params: Record<string, string>) => {
      const query = new URLSearchParams({ nexusUrl, ...params }).toString()
      return callSidecar('GET', `/api/nexus/search?${query}`)
    }
  )

  ipcMain.handle('helm:purgeCache', async (_event, cutoffDate: string) => {
    return callSidecar('POST', '/api/charts/purge', { cutoffDate })
  })

  ipcMain.handle('helm:getCacheSize', async () => {
    return callSidecar('GET', '/api/cache/size')
  })
}
