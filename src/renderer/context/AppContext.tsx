import { createContext, useContext, useReducer, ReactNode, useEffect, useCallback } from 'react'

type View = 'connection' | 'namespace' | 'dashboard' | 'release-detail' | 'replace-chart' | 'url-upgrade' | 'deploy-from-namespace' | 'install-chart'

const KUBECONFIG_STORAGE_KEY = 'helmer-kubeconfig-path'

interface AppState {
  view: View
  contexts: KubeContext[]
  selectedContext: KubeContext | null
  connected: boolean
  connectionInfo: { gitVersion: string; platform: string } | null
  namespaces: KubeNamespace[]
  selectedNamespace: string
  releases: HelmRelease[]
  selectedRelease: HelmRelease | null
  loading: boolean
  error: string | null
  startupError: StartupError | null
  kubeconfigPath: string
  cacheSize: number | null
}

type AppAction =
  | { type: 'SET_VIEW'; view: View }
  | { type: 'SET_CONTEXTS'; contexts: KubeContext[] }
  | { type: 'SET_SELECTED_CONTEXT'; context: KubeContext }
  | { type: 'SET_CONNECTED'; info: { gitVersion: string; platform: string } }
  | { type: 'SET_DISCONNECTED' }
  | { type: 'SET_NAMESPACES'; namespaces: KubeNamespace[] }
  | { type: 'SET_SELECTED_NAMESPACE'; namespace: string }
  | { type: 'SET_RELEASES'; releases: HelmRelease[] }
  | { type: 'SET_SELECTED_RELEASE'; release: HelmRelease | null }
  | { type: 'SET_LOADING'; loading: boolean }
  | { type: 'SET_ERROR'; error: string | null }
  | { type: 'SET_STARTUP_ERROR'; error: StartupError }
  | { type: 'SET_KUBECONFIG_PATH'; path: string }
  | { type: 'SET_CACHE_SIZE'; size: number | null }

const initialState: AppState = {
  view: 'connection',
  contexts: [],
  selectedContext: null,
  connected: false,
  connectionInfo: null,
  namespaces: [],
  selectedNamespace: '',
  releases: [],
  selectedRelease: null,
  loading: false,
  error: null,
  startupError: null,
  kubeconfigPath: localStorage.getItem(KUBECONFIG_STORAGE_KEY) || '',
  cacheSize: null
}

function reducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SET_VIEW':
      return { ...state, view: action.view, error: null }
    case 'SET_CONTEXTS':
      return { ...state, contexts: action.contexts }
    case 'SET_SELECTED_CONTEXT':
      return { ...state, selectedContext: action.context }
    case 'SET_CONNECTED':
      return { ...state, connected: true, connectionInfo: action.info }
    case 'SET_DISCONNECTED':
      return {
        ...state,
        connected: false,
        connectionInfo: null,
        namespaces: [],
        selectedNamespace: '',
        releases: [],
        selectedRelease: null,
        view: 'connection'
      }
    case 'SET_NAMESPACES':
      return { ...state, namespaces: action.namespaces }
    case 'SET_SELECTED_NAMESPACE':
      return { ...state, selectedNamespace: action.namespace }
    case 'SET_RELEASES':
      return { ...state, releases: action.releases }
    case 'SET_SELECTED_RELEASE':
      return { ...state, selectedRelease: action.release }
    case 'SET_LOADING':
      return { ...state, loading: action.loading }
    case 'SET_ERROR':
      return { ...state, error: action.error }
    case 'SET_STARTUP_ERROR':
      return { ...state, startupError: action.error }
    case 'SET_KUBECONFIG_PATH':
      if (action.path) {
        localStorage.setItem(KUBECONFIG_STORAGE_KEY, action.path)
      } else {
        localStorage.removeItem(KUBECONFIG_STORAGE_KEY)
      }
      return { ...state, kubeconfigPath: action.path }
    case 'SET_CACHE_SIZE':
      return { ...state, cacheSize: action.size }
    default:
      return state
  }
}

interface AppContextValue {
  state: AppState
  dispatch: React.Dispatch<AppAction>
  connect: (context: KubeContext) => Promise<void>
  disconnect: () => void
  selectNamespace: (ns: string) => Promise<void>
  loadReleases: () => Promise<void>
  viewRelease: (release: HelmRelease) => void
  goBack: () => void
  refreshCacheSize: () => Promise<void>
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ children }: { children: ReactNode }): JSX.Element {
  const [state, dispatch] = useReducer(reducer, initialState)

  useEffect(() => {
    window.api.onStartupError((error) => {
      dispatch({ type: 'SET_STARTUP_ERROR', error })
    })
  }, [])

  useEffect(() => {
    window.api.kube.setKubeconfigPath(state.kubeconfigPath)
  }, [state.kubeconfigPath])

  const refreshCacheSize = useCallback(async () => {
    try {
      const result = await window.api.helm.getCacheSize()
      if (result.success && result.data) {
        dispatch({ type: 'SET_CACHE_SIZE', size: result.data.sizeBytes })
      }
    } catch {
      // Silently ignore cache size fetch errors
    }
  }, [])

  useEffect(() => {
    if (state.connected && state.view === 'dashboard') {
      refreshCacheSize()
    }
  }, [state.view, state.connected, refreshCacheSize])

  const connect = useCallback(async (context: KubeContext) => {
    dispatch({ type: 'SET_LOADING', loading: true })
    dispatch({ type: 'SET_ERROR', error: null })
    try {
      const result = await window.api.kube.testConnection(context.name)
      if (!result.success) {
        dispatch({ type: 'SET_ERROR', error: result.error || 'Connection failed' })
        return
      }
      dispatch({ type: 'SET_SELECTED_CONTEXT', context })
      dispatch({ type: 'SET_CONNECTED', info: result.data! })

      const nsResult = await window.api.kube.getNamespaces(context.name)
      if (nsResult.success && nsResult.data) {
        dispatch({ type: 'SET_NAMESPACES', namespaces: nsResult.data })
      }
      dispatch({ type: 'SET_VIEW', view: 'namespace' })
      refreshCacheSize()
    } catch (err) {
      dispatch({ type: 'SET_ERROR', error: String(err) })
    } finally {
      dispatch({ type: 'SET_LOADING', loading: false })
    }
  }, [refreshCacheSize])

  const disconnect = useCallback(() => {
    dispatch({ type: 'SET_DISCONNECTED' })
  }, [])

  const selectNamespace = useCallback(async (ns: string) => {
    dispatch({ type: 'SET_SELECTED_NAMESPACE', namespace: ns })
    dispatch({ type: 'SET_LOADING', loading: true })
    dispatch({ type: 'SET_ERROR', error: null })
    try {
      const result = await window.api.helm.listReleases(ns)
      if (!result.success) {
        dispatch({ type: 'SET_ERROR', error: result.error || 'Failed to list releases' })
        return
      }
      dispatch({ type: 'SET_RELEASES', releases: result.data || [] })
      dispatch({ type: 'SET_VIEW', view: 'dashboard' })
      refreshCacheSize()
    } catch (err) {
      dispatch({ type: 'SET_ERROR', error: String(err) })
    } finally {
      dispatch({ type: 'SET_LOADING', loading: false })
    }
  }, [refreshCacheSize])

  const loadReleases = useCallback(async () => {
    if (!state.selectedNamespace) return
    dispatch({ type: 'SET_LOADING', loading: true })
    try {
      const result = await window.api.helm.listReleases(state.selectedNamespace)
      if (result.success && result.data) {
        dispatch({ type: 'SET_RELEASES', releases: result.data })
      }
    } catch (err) {
      dispatch({ type: 'SET_ERROR', error: String(err) })
    } finally {
      dispatch({ type: 'SET_LOADING', loading: false })
    }
  }, [state.selectedNamespace])

  const viewRelease = useCallback((release: HelmRelease) => {
    dispatch({ type: 'SET_SELECTED_RELEASE', release })
    dispatch({ type: 'SET_VIEW', view: 'release-detail' })
  }, [])

  const goBack = useCallback(() => {
    if (state.view === 'replace-chart' || state.view === 'url-upgrade') {
      dispatch({ type: 'SET_VIEW', view: 'release-detail' })
    } else if (state.view === 'deploy-from-namespace' || state.view === 'install-chart') {
      dispatch({ type: 'SET_VIEW', view: 'dashboard' })
    } else if (state.view === 'release-detail') {
      dispatch({ type: 'SET_SELECTED_RELEASE', release: null })
      dispatch({ type: 'SET_VIEW', view: 'dashboard' })
    } else if (state.view === 'dashboard') {
      dispatch({ type: 'SET_VIEW', view: 'namespace' })
    } else if (state.view === 'namespace') {
      dispatch({ type: 'SET_DISCONNECTED' })
    }
  }, [state.view])

  return (
    <AppContext.Provider
      value={{ state, dispatch, connect, disconnect, selectNamespace, loadReleases, viewRelease, goBack, refreshCacheSize }}
    >
      {children}
    </AppContext.Provider>
  )
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
