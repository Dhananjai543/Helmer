# Helmer

Desktop Helm manager for Kubernetes / OpenShift clusters.

A cross-platform Electron desktop app for managing Helm releases without the CLI. It ships a local Go HTTP engine (sidecar) that talks to your cluster, with a React UI on top.

## Features

- Connect via kubeconfig contexts and test cluster connectivity
- Browse namespaces and Helm releases
- Inspect release status, values, notes, manifest and history
- Upgrade, rollback and uninstall releases
- Install / deploy charts from a local file, chart cache or namespace
- Import, edit and search charts (Nexus search, subchart replace, cache management)
- Built-in YAML editor with validation

## Stack

- Electron + React + TypeScript (Vite)
- Go HTTP engine (`engine/`) bundled as `helmer-engine.exe`

## Development

```bash
npm install
npm run dev
```

## Build

```bash
npm run build:engine   # build the Go engine
npm run build          # build the renderer/main
npm run package        # build engine + app + installer
```

## Edit Nexus URls

Add your nexus urls in charts.go file

```bash
var knownNexusURLs = []string{
    "https://url1",
    "https://url2",
    "https://url3",
    "https://url4",
    "https://url5",
}
```

Add default nexus urls in these files

InstallChart.tsx

```
const DEFAULT_NEXUS_URL = 'https://url'
```

DeployFromNamespace.tsx

```
const DEFAULT_NEXUS_URL = 'https://url'
```

ChartBrowser.tsx

```
const DEFAULT_NEXUS_URL = 'https://url'
```

ReplaceChart.tsx

```
const DEFAULT_NEXUS_URL = 'https://url'
```

## Building the Windows .exe

Used to produce the Windows executable and NSIS installer:

```powershell
npm run build
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
npx electron-builder --win dir
.\node_modules\rcedit\bin\rcedit-x64.exe "dist\win-unpacked\helmer.exe" --set-icon "build\icon.ico"
npx electron-builder --win nsis --prepackaged dist/win-unpacked
```
