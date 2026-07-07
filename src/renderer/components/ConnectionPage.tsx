import { useEffect, useState, useCallback } from 'react'
import { useApp } from '@/context/AppContext'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from './ui/card'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Spinner } from './ui/spinner'
import { Server, User, Globe, Plug, AlertTriangle, FolderOpen, RotateCcw } from 'lucide-react'

export function ConnectionPage(): JSX.Element {
  const { state, dispatch, connect } = useApp()
  const [loading, setLoading] = useState(true)

  const loadContexts = useCallback(async () => {
    setLoading(true)
    dispatch({ type: 'SET_ERROR', error: null })
    await window.api.kube.setKubeconfigPath(state.kubeconfigPath)
    const result = await window.api.kube.getContexts()
    if (result.success && result.data) {
      dispatch({ type: 'SET_CONTEXTS', contexts: result.data })
    } else {
      dispatch({
        type: 'SET_ERROR',
        error: result.error || 'Failed to read kubeconfig. Is the config file present?'
      })
    }
    setLoading(false)
  }, [dispatch, state.kubeconfigPath])

  useEffect(() => {
    loadContexts()
  }, [loadContexts])

  const handleBrowseKubeconfig = useCallback(async () => {
    const result = await window.api.kube.selectKubeconfigFile()
    if (result.success && result.data) {
      dispatch({ type: 'SET_KUBECONFIG_PATH', path: result.data })
      await window.api.kube.setKubeconfigPath(result.data)
      loadContexts()
    }
  }, [dispatch, loadContexts])

  const handleResetKubeconfig = useCallback(async () => {
    dispatch({ type: 'SET_KUBECONFIG_PATH', path: '' })
    await window.api.kube.setKubeconfigPath('')
    loadContexts()
  }, [dispatch, loadContexts])

  if (state.startupError) {
    return (
      <div className="flex h-full items-center justify-center">
        <Card className="w-[500px]">
          <CardHeader>
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-8 w-8 text-destructive" />
              <div>
                <CardTitle>Setup Required</CardTitle>
                <CardDescription>{state.startupError.message}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Helmer requires the <code className="rounded bg-secondary px-1.5 py-0.5">helm</code> CLI
              (v3+) to be installed and available on your system PATH.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-center">
          <Spinner className="mb-4" />
          <p className="text-muted-foreground">Reading kubeconfig...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-8 text-center">
        <h2 className="text-3xl font-bold tracking-tight">Connect to Cluster</h2>
        <p className="mt-2 text-muted-foreground">
          Select a kubeconfig context to connect to your OpenShift cluster.
        </p>
      </div>

      <Card className="mb-6">
        <CardContent className="flex items-center gap-3 p-4">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-muted-foreground mb-1">Kubeconfig File</p>
            <p className="text-sm truncate" title={state.kubeconfigPath || undefined}>
              {state.kubeconfigPath || 'Default (~/.kube/config)'}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={handleBrowseKubeconfig}>
            <FolderOpen className="mr-2 h-4 w-4" /> Browse
          </Button>
          {state.kubeconfigPath && (
            <Button variant="ghost" size="sm" onClick={handleResetKubeconfig}>
              <RotateCcw className="mr-2 h-4 w-4" /> Reset to Default
            </Button>
          )}
        </CardContent>
      </Card>

      {state.contexts.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <Globe className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
            <p className="text-muted-foreground">
              No contexts found in kubeconfig. Run{' '}
              <code className="rounded bg-secondary px-1.5 py-0.5">oc login</code> first.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {state.contexts.map((ctx) => (
            <Card
              key={ctx.name}
              className="cursor-pointer transition-colors hover:border-primary/50 hover:bg-secondary/30"
            >
              <CardContent className="flex items-center justify-between p-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <Server className="h-4 w-4 text-primary flex-shrink-0" />
                    <span className="font-medium truncate">{ctx.cluster}</span>
                    {ctx.isCurrent && <Badge variant="outline">current</Badge>}
                  </div>
                  <div className="flex items-center gap-4 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <User className="h-3 w-3" /> {ctx.user}
                    </span>
                    <span className="flex items-center gap-1">
                      <Globe className="h-3 w-3" /> {ctx.server}
                    </span>
                  </div>
                </div>
                <Button
                  onClick={() => connect(ctx)}
                  disabled={state.loading}
                  className="ml-4 flex-shrink-0"
                >
                  {state.loading ? (
                    <Spinner className="mr-2" />
                  ) : (
                    <Plug className="mr-2 h-4 w-4" />
                  )}
                  Connect
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
