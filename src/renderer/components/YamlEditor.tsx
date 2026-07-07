import { useState, useCallback, useEffect, ReactNode } from 'react'
import { Button } from './ui/button'
import { Spinner } from './ui/spinner'
import { CodeEditor } from './ui/code-editor'
import { AlertCircle, CheckCircle, Upload, Plus, FilePlus, X, ChevronDown, ChevronRight } from 'lucide-react'
import jsYaml from 'js-yaml'

interface AdditionalOverride {
  id: string
  label: string
  content: string
}

interface YamlEditorProps {
  initialValue: string
  onUpgrade: (yamlValues: string, additionalValues?: string[]) => Promise<void>
  readOnly?: boolean
  extraActions?: ReactNode
}

export function YamlEditor({ initialValue, onUpgrade, readOnly, extraActions }: YamlEditorProps): JSX.Element {
  const [value, setValue] = useState(initialValue)
  const [error, setError] = useState<string | null>(null)
  const [upgrading, setUpgrading] = useState(false)
  const [upgradeResult, setUpgradeResult] = useState<{ success: boolean; message: string } | null>(
    null
  )
  const [additionalOverrides, setAdditionalOverrides] = useState<AdditionalOverride[]>([])
  const [showAdditional, setShowAdditional] = useState(false)
  const [activeOverrideId, setActiveOverrideId] = useState<string | null>(null)

  useEffect(() => {
    setValue(initialValue)
    setError(null)
    setUpgradeResult(null)
  }, [initialValue])

  const validate = useCallback((yaml: string) => {
    try {
      jsYaml.load(yaml)
      setError(null)
      return true
    } catch (e) {
      const yamlError = e as jsYaml.YAMLException
      const mark = yamlError.mark
      setError(
        mark
          ? `Line ${mark.line + 1}, Column ${mark.column + 1}: ${yamlError.reason}`
          : yamlError.message
      )
      return false
    }
  }, [])

  const handleChange = useCallback(
    (newValue: string) => {
      setValue(newValue)
      setUpgradeResult(null)
      validate(newValue)
    },
    [validate]
  )

  const handleUpgrade = useCallback(async () => {
    if (!validate(value)) return
    for (const ov of additionalOverrides) {
      try {
        jsYaml.load(ov.content)
      } catch (e) {
        const yamlError = e as jsYaml.YAMLException
        setError(`Error in "${ov.label}": ${yamlError.message}`)
        return
      }
    }
    setUpgrading(true)
    setUpgradeResult(null)
    try {
      const additional = additionalOverrides
        .map((o) => o.content)
        .filter((c) => c.trim() !== '')
      await onUpgrade(value, additional.length > 0 ? additional : undefined)
      setUpgradeResult({ success: true, message: 'Upgrade successful!' })
    } catch (err) {
      setUpgradeResult({ success: false, message: String(err) })
    } finally {
      setUpgrading(false)
    }
  }, [value, validate, onUpgrade, additionalOverrides])

  const handleAddOverrideFile = useCallback(async () => {
    try {
      const result = await window.api.helm.selectOverrideFile()
      if (!result.success || !result.data) return
      const { fileName, content } = result.data
      const id = `override-${Date.now()}`
      setAdditionalOverrides((prev) => [...prev, { id, label: fileName, content }])
      setShowAdditional(true)
      setActiveOverrideId(id)
    } catch {
      // file picker cancelled or read failed
    }
  }, [])

  const handleAddOverrideEditor = useCallback(() => {
    const id = `override-${Date.now()}`
    setAdditionalOverrides((prev) => [...prev, { id, label: `override-${prev.length + 1}.yaml`, content: '' }])
    setShowAdditional(true)
    setActiveOverrideId(id)
  }, [])

  const handleRemoveOverride = useCallback((id: string) => {
    setAdditionalOverrides((prev) => prev.filter((o) => o.id !== id))
    setActiveOverrideId((curr) => (curr === id ? null : curr))
  }, [])

  const handleOverrideContentChange = useCallback((id: string, content: string) => {
    setAdditionalOverrides((prev) =>
      prev.map((o) => (o.id === id ? { ...o, content } : o))
    )
  }, [])

  return (
    <div className="flex flex-col gap-3" style={{ height: 'calc(100vh - 320px)' }}>
      <div className="flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          {error && (
            <div className="flex items-center gap-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="font-mono">{error}</span>
            </div>
          )}
          {upgradeResult && (
            <div
              className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm ${
                upgradeResult.success
                  ? 'bg-success/10 text-success'
                  : 'bg-destructive/10 text-destructive'
              }`}
            >
              {upgradeResult.success ? (
                <CheckCircle className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{upgradeResult.message}</span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {extraActions}
          {!readOnly && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={handleAddOverrideFile}
                className="gap-2"
                title="Add override values from a .yaml file on disk"
              >
                <FilePlus className="h-4 w-4" />
                Add File
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleAddOverrideEditor}
                className="gap-2"
                title="Add an empty override values editor"
              >
                <Plus className="h-4 w-4" />
                Add Override
              </Button>
              <Button
                onClick={handleUpgrade}
                disabled={upgrading || !!error}
                className="gap-2"
              >
                {upgrading ? <Spinner /> : <Upload className="h-4 w-4" />}
                {upgrading ? 'Upgrading...' : 'Upgrade'}
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        <CodeEditor
          value={value}
          onChange={readOnly ? undefined : handleChange}
          readOnly={readOnly}
          language="yaml"
          style={{ height: '100%' }}
        />
      </div>

      {additionalOverrides.length > 0 && (
        <div className="shrink-0 rounded-md border">
          <button
            onClick={() => setShowAdditional(!showAdditional)}
            className="flex w-full items-center gap-2 px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            {showAdditional ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            Additional Overrides ({additionalOverrides.length})
            <span className="ml-auto text-xs text-muted-foreground">
              These are merged on top of the main values (later files override earlier)
            </span>
          </button>
          {showAdditional && (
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
                      onClick={(e) => { e.stopPropagation(); handleRemoveOverride(ov.id) }}
                      className="ml-1 rounded p-0.5 hover:bg-destructive/20 hover:text-destructive"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
              {activeOverrideId && (
                <div style={{ height: '200px' }}>
                  <CodeEditor
                    value={additionalOverrides.find((o) => o.id === activeOverrideId)?.content || ''}
                    onChange={(v) => handleOverrideContentChange(activeOverrideId, v)}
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
  )
}
