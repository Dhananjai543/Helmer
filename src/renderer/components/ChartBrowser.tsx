import { useState, useCallback, useEffect, useRef } from 'react'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Spinner } from './ui/spinner'
import { CodeEditor } from './ui/code-editor'
import {
  Download,
  FolderOpen,
  File,
  ChevronRight,
  ChevronDown,
  Save,
  Trash2,
  Upload,
  AlertCircle,
  CheckCircle,
  Settings2,
  FilePlus,
  FolderPlus,
  RefreshCw,
  Link,
  Plus,
  X
} from 'lucide-react'

const DEFAULT_NEXUS_URL = 'https://url'

function detectLanguage(filePath: string): 'yaml' | 'plain' {
  const lower = filePath.toLowerCase()
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'yaml'
  return 'plain'
}

interface ChartBrowserProps {
  releaseName: string
  namespace: string
  chartName: string
  chartVersion: string
  initialChartId?: string
}

interface FileNode {
  name: string
  path: string
  isDir: boolean
  size?: number
  items?: FileNode[]
}

export function ChartBrowser({
  releaseName,
  namespace,
  chartName,
  chartVersion,
  initialChartId
}: ChartBrowserProps): JSX.Element {
  const [chartId, setChartId] = useState<string | null>(null)
  const [files, setFiles] = useState<FileNode[]>([])
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [fileContent, setFileContent] = useState('')
  const [originalContent, setOriginalContent] = useState('')
  const [isCached, setIsCached] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [loadingFile, setLoadingFile] = useState(false)
  const [saving, setSaving] = useState(false)
  const [upgrading, setUpgrading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [nexusUrl, setNexusUrl] = useState(DEFAULT_NEXUS_URL)
  const [directUrl, setDirectUrl] = useState('')
  const [additionalOverrides, setAdditionalOverrides] = useState<{ id: string; label: string; content: string }[]>([])
  const [showOverrides, setShowOverrides] = useState(false)
  const [activeOverrideId, setActiveOverrideId] = useState<string | null>(null)

  useEffect(() => {
    setError(null)
    setSuccessMsg(null)
  }, [selectedFile])

  useEffect(() => {
    if (!initialChartId) return
    setChartId(initialChartId)
    setDownloading(true)
    window.api.helm
      .getChartFiles(initialChartId, namespace)
      .then((result) => {
        if (result.success && result.data) {
          setFiles(result.data as unknown as FileNode[])
          setSuccessMsg('Chart loaded successfully')
        } else {
          setError(result.error || 'Failed to load chart files')
        }
      })
      .catch((err) => setError(String(err)))
      .finally(() => setDownloading(false))
  }, [initialChartId, namespace])

  const handleDownload = useCallback(async () => {
    setDownloading(true)
    setError(null)
    setSuccessMsg(null)

    try {
      const result = await window.api.helm.downloadChart(
        chartName,
        chartVersion,
        namespace,
        directUrl || undefined,
        nexusUrl || undefined
      )
      if (!result.success) {
        setError(result.error || 'Download failed')
        return
      }
      const data = result.data as ChartDownloadResult
      setChartId(data.chartId)
      setFiles(data.files as unknown as FileNode[])
      setIsCached(data.cached)
      setSelectedFile(null)
      setFileContent('')
      setOriginalContent('')
      setSuccessMsg(data.cached ? 'Loaded from cache' : 'Downloaded and extracted successfully')
    } catch (err) {
      setError(String(err))
    } finally {
      setDownloading(false)
    }
  }, [chartName, chartVersion, namespace, directUrl, nexusUrl])

  const handleClearCache = useCallback(async () => {
    if (!chartId) return
    try {
      await window.api.helm.clearChartCache(chartId, namespace)
      setChartId(null)
      setFiles([])
      setSelectedFile(null)
      setFileContent('')
      setOriginalContent('')
      setIsCached(false)
      setSuccessMsg('Cache cleared. Click "Download Chart" to re-download.')
    } catch (err) {
      setError(String(err))
    }
  }, [chartId, namespace])

  const handleSelectFile = useCallback(
    async (path: string) => {
      if (!chartId) return
      setLoadingFile(true)
      setSelectedFile(path)
      setError(null)
      try {
        const result = await window.api.helm.getChartFiles(chartId, namespace, path)
        if (result.success) {
          const content = result.data as string
          setFileContent(content)
          setOriginalContent(content)
        } else {
          setError(result.error || 'Failed to read file')
        }
      } catch (err) {
        setError(String(err))
      } finally {
        setLoadingFile(false)
      }
    },
    [chartId, namespace]
  )

  const handleSaveFile = useCallback(async () => {
    if (!chartId || !selectedFile) return
    setSaving(true)
    setError(null)
    try {
      const result = await window.api.helm.updateChartFile(chartId, namespace, selectedFile, fileContent)
      if (result.success) {
        setOriginalContent(fileContent)
        setSuccessMsg('File saved')
        setTimeout(() => setSuccessMsg(null), 2000)
      } else {
        setError(result.error || 'Failed to save file')
      }
    } catch (err) {
      setError(String(err))
    } finally {
      setSaving(false)
    }
  }, [chartId, namespace, selectedFile, fileContent])

  const handleUpgradeFromChart = useCallback(async () => {
    if (!chartId) return
    setUpgrading(true)
    setError(null)
    setSuccessMsg(null)
    try {
      const additional = additionalOverrides
        .map((o) => o.content)
        .filter((c) => c.trim() !== '')
      const result = await window.api.helm.upgradeReleaseFromChart(
        releaseName,
        namespace,
        chartId,
        '',
        additional.length > 0 ? additional : undefined
      )
      if (result.success) {
        setSuccessMsg('Upgrade from chart successful!')
      } else {
        setError(result.error || 'Upgrade failed')
      }
    } catch (err) {
      setError(String(err))
    } finally {
      setUpgrading(false)
    }
  }, [chartId, releaseName, namespace, additionalOverrides])

  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    node: FileNode
  } | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<FileNode | null>(null)
  const [showSubchartUrlDialog, setShowSubchartUrlDialog] = useState<string | null>(null)
  const [subchartUrl, setSubchartUrl] = useState('')
  const [operationLoading, setOperationLoading] = useState(false)

  const refreshFileTree = useCallback(async () => {
    if (!chartId) return
    try {
      const result = await window.api.helm.getChartFiles(chartId, namespace)
      if (result.success && result.data) {
        setFiles(result.data as unknown as FileNode[])
      }
    } catch (err) {
      setError(String(err))
    }
  }, [chartId, namespace])

  const handleContextMenu = useCallback(
    (e: React.MouseEvent, node: FileNode) => {
      e.preventDefault()
      e.stopPropagation()
      setContextMenu({ x: e.clientX, y: e.clientY, node })
    },
    []
  )

  const closeContextMenu = useCallback(() => setContextMenu(null), [])

  const handleAddFile = useCallback(
    async (folderPath: string) => {
      if (!chartId) return
      closeContextMenu()
      setOperationLoading(true)
      setError(null)
      try {
        const pickResult = await window.api.helm.selectLocalFile()
        if (!pickResult.success || !pickResult.data) return
        const result = await window.api.helm.importChartEntry(
          chartId,
          namespace,
          pickResult.data,
          folderPath,
          false
        )
        if (result.success) {
          setFiles(result.data as unknown as FileNode[])
          setSuccessMsg('File added successfully')
          setTimeout(() => setSuccessMsg(null), 2000)
        } else {
          setError(result.error || 'Failed to add file')
        }
      } catch (err) {
        setError(String(err))
      } finally {
        setOperationLoading(false)
      }
    },
    [chartId, namespace, closeContextMenu]
  )

  const handleAddFolder = useCallback(
    async (folderPath: string) => {
      if (!chartId) return
      closeContextMenu()
      setOperationLoading(true)
      setError(null)
      try {
        const pickResult = await window.api.helm.selectLocalFolder()
        if (!pickResult.success || !pickResult.data) return
        const result = await window.api.helm.importChartEntry(
          chartId,
          namespace,
          pickResult.data,
          folderPath,
          true
        )
        if (result.success) {
          setFiles(result.data as unknown as FileNode[])
          setSuccessMsg('Folder added successfully')
          setTimeout(() => setSuccessMsg(null), 2000)
        } else {
          setError(result.error || 'Failed to add folder')
        }
      } catch (err) {
        setError(String(err))
      } finally {
        setOperationLoading(false)
      }
    },
    [chartId, namespace, closeContextMenu]
  )

  const handleDelete = useCallback(
    async (node: FileNode) => {
      if (!chartId) return
      setShowDeleteConfirm(null)
      closeContextMenu()
      setOperationLoading(true)
      setError(null)
      try {
        const result = await window.api.helm.deleteChartFile(chartId, namespace, node.path)
        if (result.success) {
          setFiles(result.data as unknown as FileNode[])
          if (selectedFile === node.path || selectedFile?.startsWith(node.path + '/')) {
            setSelectedFile(null)
            setFileContent('')
            setOriginalContent('')
          }
          setSuccessMsg(`Deleted ${node.isDir ? 'folder' : 'file'}: ${node.name}`)
          setTimeout(() => setSuccessMsg(null), 2000)
        } else {
          setError(result.error || 'Failed to delete')
        }
      } catch (err) {
        setError(String(err))
      } finally {
        setOperationLoading(false)
      }
    },
    [chartId, namespace, selectedFile, closeContextMenu]
  )

  const handleReplaceSubchartFromUrl = useCallback(
    async (subchartPath: string) => {
      if (!chartId || !subchartUrl) return
      setOperationLoading(true)
      setError(null)
      try {
        const result = await window.api.helm.replaceSubchart(
          chartId,
          namespace,
          subchartPath,
          subchartUrl,
          undefined
        )
        if (result.success) {
          setFiles(result.data as unknown as FileNode[])
          setSuccessMsg('Subchart replaced successfully')
          setTimeout(() => setSuccessMsg(null), 2000)
        } else {
          setError(result.error || 'Failed to replace subchart')
        }
      } catch (err) {
        setError(String(err))
      } finally {
        setOperationLoading(false)
        setShowSubchartUrlDialog(null)
        setSubchartUrl('')
      }
    },
    [chartId, namespace, subchartUrl]
  )

  const handleReplaceSubchartFromFile = useCallback(
    async (subchartPath: string) => {
      if (!chartId) return
      closeContextMenu()
      setOperationLoading(true)
      setError(null)
      try {
        const pickResult = await window.api.helm.selectLocalChart()
        if (!pickResult.success || !pickResult.data) return
        const result = await window.api.helm.replaceSubchart(
          chartId,
          namespace,
          subchartPath,
          undefined,
          pickResult.data
        )
        if (result.success) {
          setFiles(result.data as unknown as FileNode[])
          setSuccessMsg('Subchart replaced successfully')
          setTimeout(() => setSuccessMsg(null), 2000)
        } else {
          setError(result.error || 'Failed to replace subchart')
        }
      } catch (err) {
        setError(String(err))
      } finally {
        setOperationLoading(false)
      }
    },
    [chartId, namespace, closeContextMenu]
  )

  const isSubchartDir = useCallback((node: FileNode): boolean => {
    if (!node.isDir) return false
    const parts = node.path.split('/')
    return parts.length >= 2 && parts[parts.length - 2] === 'charts'
  }, [])

  const hasUnsavedChanges = fileContent !== originalContent

  return (
    <div className="flex flex-col gap-4" onClick={closeContextMenu}>
      {/* Chart Info + Download */}
      <div className="rounded-md border p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-semibold">Chart:</h3>
            <Badge variant="secondary">{chartName}</Badge>
            <Badge variant="outline">{chartVersion}</Badge>
            {isCached && chartId && <Badge className="bg-success text-success-foreground">Cached</Badge>}
          </div>
          <div className="flex items-center gap-2">
            {isCached && chartId && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleClearCache}
                className="gap-1 text-destructive hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Cache
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="gap-1"
            >
              <Settings2 className="h-3.5 w-3.5" />
              {showAdvanced ? 'Hide' : 'Settings'}
            </Button>
            <Button
              onClick={handleDownload}
              disabled={downloading}
              className="gap-2"
              size="sm"
            >
              {downloading ? <Spinner /> : <Download className="h-4 w-4" />}
              {downloading ? 'Downloading...' : 'Download Chart'}
            </Button>
          </div>
        </div>

        {showAdvanced && (
          <div className="mt-3 space-y-2 border-t pt-3">
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">Nexus Base URL</label>
              <input
                type="text"
                value={nexusUrl}
                onChange={(e) => setNexusUrl(e.target.value)}
                placeholder="https://nexus.example.com"
                className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">
                Or paste a direct .tgz download URL (overrides Nexus search)
              </label>
              <input
                type="text"
                value={directUrl}
                onChange={(e) => setDirectUrl(e.target.value)}
                placeholder="https://nexus.example.com/repository/charts/dop-tools-10.4.0.tgz"
                className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>
        )}
      </div>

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

      {/* File Browser */}
      {chartId && files.length > 0 && (
        <div className="flex gap-4" style={{ height: 'calc(100vh - 340px)', minHeight: '400px' }}>
          {/* File Tree */}
          <div className="w-64 shrink-0 overflow-auto rounded-md border p-2">
            <FileTree
              nodes={files}
              selectedFile={selectedFile}
              onSelect={handleSelectFile}
              onContextMenu={handleContextMenu}
            />
          </div>

          {/* File Editor */}
          <div className="flex flex-1 flex-col gap-2">
            {selectedFile ? (
              <>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm text-muted-foreground">{selectedFile}</span>
                  <div className="flex gap-2">
                    {hasUnsavedChanges && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleSaveFile}
                        disabled={saving}
                        className="gap-1"
                      >
                        {saving ? <Spinner /> : <Save className="h-3.5 w-3.5" />}
                        Save
                      </Button>
                    )}
                  </div>
                </div>
                {loadingFile ? (
                  <div className="flex h-full items-center justify-center">
                    <Spinner />
                  </div>
                ) : (
                  <CodeEditor
                    value={fileContent}
                    onChange={setFileContent}
                    language={selectedFile ? detectLanguage(selectedFile) : 'plain'}
                    style={{ height: 'calc(100vh - 400px)', minHeight: '350px' }}
                  />
                )}
              </>
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground">
                <p>Select a file from the tree to view/edit</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Additional Overrides + Upgrade Button */}
      {chartId && (
        <div className="border-t pt-3">
          {additionalOverrides.length > 0 && (
            <div className="mb-3 rounded-md border">
              <button
                onClick={() => setShowOverrides(!showOverrides)}
                className="flex w-full items-center gap-2 px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                {showOverrides ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                Additional Overrides ({additionalOverrides.length})
                <span className="ml-auto text-xs text-muted-foreground">
                  Merged on top of chart values (later overrides earlier)
                </span>
              </button>
              {showOverrides && (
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
          <div className="flex justify-end gap-2">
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
                  setShowOverrides(true)
                  setActiveOverrideId(id)
                } catch { /* cancelled */ }
              }}
              className="gap-2"
            >
              <FilePlus className="h-4 w-4" />
              Add Override File
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const id = `override-${Date.now()}`
                setAdditionalOverrides((prev) => [...prev, { id, label: `override-${prev.length + 1}.yaml`, content: '' }])
                setShowOverrides(true)
                setActiveOverrideId(id)
              }}
              className="gap-2"
            >
              <Plus className="h-4 w-4" />
              Add Override
            </Button>
            <Button onClick={handleUpgradeFromChart} disabled={upgrading} className="gap-2">
              {upgrading ? <Spinner /> : <Upload className="h-4 w-4" />}
              {upgrading ? 'Upgrading...' : 'Upgrade with this Chart'}
            </Button>
          </div>
        </div>
      )}

      {/* Context Menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          node={contextMenu.node}
          isSubchart={isSubchartDir(contextMenu.node)}
          onAddFile={() => handleAddFile(contextMenu.node.path)}
          onAddFolder={() => handleAddFolder(contextMenu.node.path)}
          onDelete={() => setShowDeleteConfirm(contextMenu.node)}
          onReplaceFromUrl={() => {
            setSubchartUrl('')
            setShowSubchartUrlDialog(contextMenu.node.path)
            closeContextMenu()
          }}
          onReplaceFromFile={() => handleReplaceSubchartFromFile(contextMenu.node.path)}
          onClose={closeContextMenu}
        />
      )}

      {/* Delete Confirmation */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-[400px] rounded-lg border bg-background p-6 shadow-xl">
            <h3 className="mb-2 text-lg font-semibold">Delete {showDeleteConfirm.isDir ? 'Folder' : 'File'}</h3>
            <p className="mb-4 text-sm text-muted-foreground">
              Are you sure you want to delete <strong>{showDeleteConfirm.name}</strong>?
              {showDeleteConfirm.isDir && ' This will delete all contents inside.'}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setShowDeleteConfirm(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => handleDelete(showDeleteConfirm)}
                disabled={operationLoading}
                className="gap-1"
              >
                {operationLoading ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />}
                Delete
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Subchart URL Dialog */}
      {showSubchartUrlDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="w-[500px] rounded-lg border bg-background p-6 shadow-xl">
            <h3 className="mb-2 text-lg font-semibold">Replace Subchart from URL</h3>
            <p className="mb-4 text-sm text-muted-foreground">
              Provide a .tgz URL to replace the subchart at <strong>{showSubchartUrlDialog}</strong>.
            </p>
            <input
              type="text"
              value={subchartUrl}
              onChange={(e) => setSubchartUrl(e.target.value)}
              onKeyDown={(e) =>
                e.key === 'Enter' && handleReplaceSubchartFromUrl(showSubchartUrlDialog)
              }
              placeholder="https://nexus.example.com/repository/charts/subchart-1.0.0.tgz"
              className="h-9 w-full rounded-md border bg-transparent px-3 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              autoFocus
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowSubchartUrlDialog(null)
                  setSubchartUrl('')
                }}
                disabled={operationLoading}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => handleReplaceSubchartFromUrl(showSubchartUrlDialog)}
                disabled={operationLoading || !subchartUrl}
                className="gap-1"
              >
                {operationLoading ? <Spinner /> : <RefreshCw className="h-3.5 w-3.5" />}
                {operationLoading ? 'Replacing...' : 'Replace'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {operationLoading && !showDeleteConfirm && !showSubchartUrlDialog && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/20">
          <div className="rounded-lg border bg-background p-4 shadow-lg">
            <Spinner />
          </div>
        </div>
      )}
    </div>
  )
}

function ContextMenu({
  x,
  y,
  node,
  isSubchart,
  onAddFile,
  onAddFolder,
  onDelete,
  onReplaceFromUrl,
  onReplaceFromFile,
  onClose
}: {
  x: number
  y: number
  node: FileNode
  isSubchart: boolean
  onAddFile: () => void
  onAddFolder: () => void
  onDelete: () => void
  onReplaceFromUrl: () => void
  onReplaceFromFile: () => void
  onClose: () => void
}): JSX.Element {
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  useEffect(() => {
    if (!menuRef.current) return
    const rect = menuRef.current.getBoundingClientRect()
    const viewW = window.innerWidth
    const viewH = window.innerHeight
    if (rect.right > viewW) menuRef.current.style.left = `${x - rect.width}px`
    if (rect.bottom > viewH) menuRef.current.style.top = `${y - rect.height}px`
  }, [x, y])

  const itemClass =
    'flex w-full items-center gap-2 rounded px-3 py-1.5 text-sm hover:bg-accent cursor-pointer text-left'

  return (
    <div
      ref={menuRef}
      className="fixed z-50 min-w-[180px] rounded-md bg-popover p-1 shadow-lg border"
      style={{ left: x, top: y }}
      onClick={(e) => e.stopPropagation()}
    >
      {node.isDir && (
        <>
          <button className={itemClass} onClick={onAddFile}>
            <FilePlus className="h-3.5 w-3.5 text-muted-foreground" />
            Add File
          </button>
          <button className={itemClass} onClick={onAddFolder}>
            <FolderPlus className="h-3.5 w-3.5 text-muted-foreground" />
            Add Folder
          </button>
          {isSubchart && (
            <>
              <div className="my-1 border-t" />
              <button className={itemClass} onClick={onReplaceFromUrl}>
                <Link className="h-3.5 w-3.5 text-muted-foreground" />
                Replace from URL
              </button>
              <button className={itemClass} onClick={onReplaceFromFile}>
                <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />
                Replace from Local File
              </button>
            </>
          )}
          <div className="my-1 border-t" />
        </>
      )}
      <button
        className={`${itemClass} text-destructive hover:text-destructive`}
        onClick={onDelete}
      >
        <Trash2 className="h-3.5 w-3.5" />
        Delete {node.isDir ? 'Folder' : 'File'}
      </button>
    </div>
  )
}

function FileTree({
  nodes,
  selectedFile,
  onSelect,
  onContextMenu,
  depth = 0
}: {
  nodes: FileNode[]
  selectedFile: string | null
  onSelect: (path: string) => void
  onContextMenu: (e: React.MouseEvent, node: FileNode) => void
  depth?: number
}): JSX.Element {
  return (
    <div>
      {nodes.map((node) => (
        <FileTreeNode
          key={node.path}
          node={node}
          selectedFile={selectedFile}
          onSelect={onSelect}
          onContextMenu={onContextMenu}
          depth={depth}
        />
      ))}
    </div>
  )
}

function FileTreeNode({
  node,
  selectedFile,
  onSelect,
  onContextMenu,
  depth
}: {
  node: FileNode
  selectedFile: string | null
  onSelect: (path: string) => void
  onContextMenu: (e: React.MouseEvent, node: FileNode) => void
  depth: number
}): JSX.Element {
  const [expanded, setExpanded] = useState(false)

  if (node.isDir) {
    return (
      <div>
        <button
          onClick={() => setExpanded(!expanded)}
          onContextMenu={(e) => onContextMenu(e, node)}
          className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-sm hover:bg-accent"
          style={{ paddingLeft: `${depth * 12 + 4}px` }}
        >
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          )}
          <FolderOpen className="h-3.5 w-3.5 shrink-0 text-yellow-500" />
          <span className="truncate">{node.name}</span>
        </button>
        {expanded && node.items && (
          <FileTree
            nodes={node.items}
            selectedFile={selectedFile}
            onSelect={onSelect}
            onContextMenu={onContextMenu}
            depth={depth + 1}
          />
        )}
      </div>
    )
  }

  const isSelected = selectedFile === node.path
  return (
    <button
      onClick={() => onSelect(node.path)}
      onContextMenu={(e) => onContextMenu(e, node)}
      className={`flex w-full items-center gap-1 rounded px-1 py-0.5 text-sm ${
        isSelected ? 'bg-primary/10 text-primary' : 'hover:bg-accent'
      }`}
      style={{ paddingLeft: `${depth * 12 + 4}px` }}
    >
      <span className="w-3.5" />
      <File className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className="truncate">{node.name}</span>
    </button>
  )
}
