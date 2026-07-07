import { useState, useMemo } from 'react'
import { useApp } from '@/context/AppContext'
import { Button } from './ui/button'
import { Spinner } from './ui/spinner'
import { Search, Layers, ArrowRight, XCircle } from 'lucide-react'

export function NamespaceSelector(): JSX.Element {
  const { state, dispatch } = useApp()
  const [search, setSearch] = useState('')
  const [entering, setEntering] = useState<string | null>(null)
  const [accessError, setAccessError] = useState<string | null>(null)

  const filtered = useMemo(() => {
    if (!search) return state.namespaces
    const lower = search.toLowerCase()
    return state.namespaces.filter((ns) => ns.name.toLowerCase().includes(lower))
  }, [state.namespaces, search])

  const handleClick = async (nsName: string): Promise<void> => {
    if (state.loading || entering) return
    setEntering(nsName)
    dispatch({ type: 'SET_ERROR', error: null })
    try {
      const result = await window.api.helm.listReleases(nsName)
      if (!result.success) {
        const errMsg = result.error || 'Failed to list releases'
        const isForbidden =
          /forbidden|unauthorized|access denied|cannot list|is forbidden|permission denied/i.test(errMsg)
        if (isForbidden) {
          setAccessError(
            `You do not have access to namespace "${nsName}". Please check your permissions and try again.`
          )
        } else {
          dispatch({ type: 'SET_ERROR', error: errMsg })
        }
        return
      }
      dispatch({ type: 'SET_SELECTED_NAMESPACE', namespace: nsName })
      dispatch({ type: 'SET_RELEASES', releases: result.data || [] })
      dispatch({ type: 'SET_VIEW', view: 'dashboard' })
    } catch (err) {
      const errMsg = String(err)
      const isForbidden =
        /forbidden|unauthorized|access denied|cannot list|is forbidden|permission denied/i.test(errMsg)
      if (isForbidden) {
        setAccessError(
          `You do not have access to namespace "${nsName}". Please check your permissions and try again.`
        )
      } else {
        dispatch({ type: 'SET_ERROR', error: errMsg })
      }
    } finally {
      setEntering(null)
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-8 text-center">
        <h2 className="text-3xl font-bold tracking-tight">Select Namespace</h2>
        <p className="mt-2 text-muted-foreground">
          Search and click a namespace to enter.
        </p>
      </div>

      <div className="mb-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search namespaces..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
            className="h-10 w-full rounded-md border bg-transparent pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
      </div>

      <div className="max-h-[calc(100vh-280px)] overflow-auto rounded-lg border">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">
            No namespaces match your search.
          </div>
        ) : (
          filtered.map((ns) => (
            <div
              key={ns.name}
              onClick={() => handleClick(ns.name)}
              className={`flex cursor-pointer items-center gap-3 border-b px-4 py-3 transition-colors last:border-b-0 hover:bg-primary/10 ${
                entering === ns.name ? 'bg-primary/10' : ''
              }`}
            >
              {entering === ns.name ? (
                <Spinner className="h-4 w-4 flex-shrink-0" />
              ) : (
                <Layers className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
              )}
              <span className="text-sm">{ns.name}</span>
              <ArrowRight className="ml-auto h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              <span className="ml-auto text-xs text-muted-foreground">{ns.status}</span>
            </div>
          ))
        )}
      </div>
      <p className="mt-2 text-center text-xs text-muted-foreground">
        {filtered.length} namespace{filtered.length !== 1 ? 's' : ''} available
      </p>

      {accessError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/50" onClick={() => setAccessError(null)} />
          <div className="relative z-50 w-full max-w-md rounded-lg border bg-background p-6 shadow-lg">
            <div className="mb-3 flex items-center gap-2 text-destructive">
              <XCircle className="h-5 w-5" />
              <h3 className="text-lg font-semibold">Access Denied</h3>
            </div>
            <p className="text-sm text-muted-foreground">{accessError}</p>
            <div className="mt-5 flex justify-end">
              <Button size="sm" onClick={() => setAccessError(null)}>
                OK
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
