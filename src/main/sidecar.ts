import { ChildProcess, spawn } from 'child_process'
import { join } from 'path'
import { existsSync } from 'fs'
import http from 'http'

const SIDECAR_PORT = parseInt(process.env.HELMER_ENGINE_PORT || '19850', 10)
const HEALTH_URL = `http://127.0.0.1:${SIDECAR_PORT}/api/health`
const BASE_URL = `http://127.0.0.1:${SIDECAR_PORT}`

let sidecarProcess: ChildProcess | null = null
let _kubeconfigPath = ''

export function setKubeconfigPath(path: string): void {
  _kubeconfigPath = path
}

export function getKubeconfigPath(): string {
  return _kubeconfigPath
}

function getSidecarPath(): string {
  const isDev = !process.resourcesPath || process.env.NODE_ENV === 'development'
  const exeName = process.platform === 'win32' ? 'helmer-engine.exe' : 'helmer-engine'

  if (isDev) {
    const devPath = join(__dirname, '../../resources', exeName)
    if (existsSync(devPath)) return devPath
    return join(process.cwd(), 'resources', exeName)
  }

  return join(process.resourcesPath, exeName)
}

function healthCheck(): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(HEALTH_URL, (res) => {
      resolve(res.statusCode === 200)
    })
    req.on('error', () => resolve(false))
    req.setTimeout(2000, () => {
      req.destroy()
      resolve(false)
    })
  })
}

async function waitForHealthy(maxWaitMs = 15000): Promise<boolean> {
  const start = Date.now()
  while (Date.now() - start < maxWaitMs) {
    if (await healthCheck()) return true
    await new Promise((r) => setTimeout(r, 300))
  }
  return false
}

export async function startSidecar(): Promise<void> {
  if (sidecarProcess) return

  const binaryPath = getSidecarPath()
  if (!existsSync(binaryPath)) {
    throw new Error(`Sidecar binary not found at: ${binaryPath}`)
  }

  sidecarProcess = spawn(binaryPath, ['--port', String(SIDECAR_PORT)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: false
  })

  sidecarProcess.stdout?.on('data', (data) => {
    console.log(`[helmer-engine] ${data.toString().trimEnd()}`)
  })
  sidecarProcess.stderr?.on('data', (data) => {
    console.error(`[helmer-engine] ${data.toString().trimEnd()}`)
  })

  sidecarProcess.on('exit', (code) => {
    console.error(`helmer-engine exited with code ${code}`)
    sidecarProcess = null
  })

  const healthy = await waitForHealthy()
  if (!healthy) {
    stopSidecar()
    throw new Error('Sidecar failed to start within 15 seconds')
  }
}

export function stopSidecar(): void {
  if (sidecarProcess) {
    sidecarProcess.kill()
    sidecarProcess = null
  }
}

export async function callSidecar<T = unknown>(
  method: string,
  path: string,
  body?: unknown
): Promise<T> {
  let finalPath = path
  if (_kubeconfigPath) {
    const sep = finalPath.includes('?') ? '&' : '?'
    finalPath += `${sep}kubeconfig=${encodeURIComponent(_kubeconfigPath)}`

    if (body && typeof body === 'object' && !Array.isArray(body)) {
      body = { ...(body as Record<string, unknown>), kubeconfig: _kubeconfigPath }
    }
  }

  const url = `${BASE_URL}${finalPath}`

  const options: RequestInit = {
    method,
    headers: { 'Content-Type': 'application/json' }
  }
  if (body !== undefined) {
    options.body = JSON.stringify(body)
  }

  const res = await fetch(url, options)
  const json = await res.json()
  return json as T
}
