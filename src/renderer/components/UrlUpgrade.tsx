import { useApp } from '@/context/AppContext'
import { ChartBrowser } from './ChartBrowser'

export function UrlUpgrade(): JSX.Element {
  const { state, goBack } = useApp()
  const release = state.selectedRelease
  const namespace = state.selectedNamespace

  const chartId = window.__urlUpgradeChartId
  const chartName = window.__urlUpgradeChartName
  const chartVersion = window.__urlUpgradeChartVersion

  if (!release || !chartId || !chartName || !chartVersion) {
    return (
      <div className="flex h-48 items-center justify-center text-muted-foreground">
        <p>Missing chart data. Please go back and try again.</p>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-4 flex items-center gap-2">
        <button onClick={goBack} className="text-sm text-muted-foreground hover:text-foreground">
          ← Back to {release.name}
        </button>
      </div>
      <h2 className="mb-4 text-xl font-bold">Upgrade from URL</h2>
      <ChartBrowser
        releaseName={release.name}
        namespace={namespace}
        chartName={chartName}
        chartVersion={chartVersion}
        initialChartId={chartId}
      />
    </div>
  )
}
