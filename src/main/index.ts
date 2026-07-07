import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { is, electronApp } from '@electron-toolkit/utils'
import { registerKubeHandlers } from './ipc/kube'
import { registerHelmHandlers } from './ipc/helm'
import { startSidecar, stopSidecar } from './sidecar'

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  const iconPath = join(
    app.isPackaged ? process.resourcesPath : join(__dirname, '../../build'),
    'icon.png'
  )

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: 'Helmer',
    icon: iconPath,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.helmer.app')

  registerKubeHandlers()
  registerHelmHandlers()

  let sidecarOk = false
  try {
    await startSidecar()
    sidecarOk = true
  } catch (err) {
    console.error('Failed to start sidecar:', err)
  }

  createWindow()

  if (!sidecarOk) {
    mainWindow?.webContents.once('did-finish-load', () => {
      mainWindow?.webContents.send('startup-error', {
        type: 'engine-failed',
        message:
          'Helmer engine failed to start. The helmer-engine binary may be missing or corrupted.'
      })
    })
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  stopSidecar()
})

app.on('window-all-closed', () => {
  stopSidecar()
  if (process.platform !== 'darwin') app.quit()
})
