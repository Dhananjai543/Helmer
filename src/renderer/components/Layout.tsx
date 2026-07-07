import { ReactNode } from 'react'
import { useApp } from '@/context/AppContext'
import { useTheme } from '@/context/ThemeContext'
import {
  Anchor,
  Server,
  LogOut,
  ChevronLeft,
  RefreshCw,
  Layers,
  Sun,
  Moon,
  HardDrive
} from 'lucide-react'
import { Button } from './ui/button'
import { Badge } from './ui/badge'

function formatCacheSize(bytes: number | null): string {
  if (bytes === null) return '...'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function Layout({ children }: { children: ReactNode }): JSX.Element {
  const { state, disconnect, goBack, loadReleases } = useApp()
  const { theme, toggleTheme } = useTheme()

  const showBackButton = state.view !== 'connection'
  const showRefresh = state.view === 'dashboard'

  return (
    <div className="flex h-screen flex-col">
      <header className="flex h-14 items-center justify-between border-b px-4">
        <div className="flex items-center gap-3">
          {showBackButton && (
            <Button variant="ghost" size="icon" onClick={goBack}>
              <ChevronLeft className="h-5 w-5" />
            </Button>
          )}
          <Anchor className="h-6 w-6 text-primary" />
          <h1 className="text-lg font-bold tracking-tight">Helmer</h1>
        </div>

        <div className="flex items-center gap-3">
          {state.connected && state.selectedContext && (
            <>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Server className="h-4 w-4" />
                <span className="max-w-[200px] truncate">{state.selectedContext.cluster}</span>
              </div>
              {state.selectedNamespace && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Layers className="h-4 w-4" />
                  <span>{state.selectedNamespace}</span>
                </div>
              )}
              <Badge variant="success">Connected</Badge>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground" title="Local cache size (~/.helmer)">
                <HardDrive className="h-3.5 w-3.5" />
                <span>{formatCacheSize(state.cacheSize)}</span>
              </div>
              {showRefresh && (
                <Button variant="ghost" size="icon" onClick={loadReleases} disabled={state.loading}>
                  <RefreshCw className={`h-4 w-4 ${state.loading ? 'animate-spin' : ''}`} />
                </Button>
              )}
              <Button variant="ghost" size="icon" onClick={disconnect} title="Disconnect">
                <LogOut className="h-4 w-4" />
              </Button>
            </>
          )}
          <Button variant="ghost" size="icon" onClick={toggleTheme} title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </div>
      </header>

      <main className="flex-1 overflow-auto p-6">{children}</main>

      {state.error && (
        <footer className="border-t bg-destructive/10 px-4 py-2">
          <p className="text-sm text-destructive">{state.error}</p>
        </footer>
      )}
    </div>
  )
}
