import { ipcMain, dialog, BrowserWindow } from 'electron'
import { callSidecar, setKubeconfigPath } from '../sidecar'

export function registerKubeHandlers(): void {
  ipcMain.handle('kube:setKubeconfigPath', async (_event, path: string) => {
    setKubeconfigPath(path || '')
    return { success: true }
  })

  ipcMain.handle('kube:selectKubeconfigFile', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const result = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      title: 'Select kubeconfig file',
      filters: [
        { name: 'Kubeconfig Files', extensions: ['*'] }
      ]
    })
    if (result.canceled || result.filePaths.length === 0) {
      return { success: true, data: null }
    }
    return { success: true, data: result.filePaths[0] }
  })

  ipcMain.handle('kube:getContexts', async () => {
    return callSidecar('GET', '/api/contexts')
  })

  ipcMain.handle('kube:setContext', async (_event, contextName: string) => {
    return callSidecar('POST', '/api/contexts/current', { context: contextName })
  })

  ipcMain.handle('kube:testConnection', async (_event, contextName?: string) => {
    const query = contextName ? `?context=${encodeURIComponent(contextName)}` : ''
    return callSidecar('POST', `/api/connection-test${query}`)
  })

  ipcMain.handle('kube:getNamespaces', async (_event, contextName?: string) => {
    const query = contextName ? `?context=${encodeURIComponent(contextName)}` : ''
    return callSidecar('GET', `/api/namespaces${query}`)
  })

  ipcMain.handle(
    'kube:getConfigMaps',
    async (_event, namespace: string, labelSelector?: string) => {
      const params = new URLSearchParams({ namespace })
      if (labelSelector) params.set('labelSelector', labelSelector)
      return callSidecar('GET', `/api/configmaps?${params.toString()}`)
    }
  )
}
