import { useState, useEffect } from 'react'
import { AppProvider, useApp } from '@/context/AppContext'
import { ThemeProvider } from '@/context/ThemeContext'
import { ToastProvider } from '@/components/ui/toast'
import { Layout } from '@/components/Layout'
import { SplashScreen } from '@/components/SplashScreen'
import { ConnectionPage } from '@/components/ConnectionPage'
import { NamespaceSelector } from '@/components/NamespaceSelector'
import { ReleasesTable } from '@/components/ReleasesTable'
import { ReleaseDetail } from '@/components/ReleaseDetail'
import { ReplaceChart } from '@/components/ReplaceChart'
import { UrlUpgrade } from '@/components/UrlUpgrade'
import { DeployFromNamespace } from '@/components/DeployFromNamespace'
import { InstallChart } from '@/components/InstallChart'

function CurrentView(): JSX.Element {
  const { state } = useApp()

  switch (state.view) {
    case 'connection':
      return <ConnectionPage />
    case 'namespace':
      return <NamespaceSelector />
    case 'dashboard':
      return <ReleasesTable />
    case 'release-detail':
      return <ReleaseDetail />
    case 'replace-chart':
      return <ReplaceChart />
    case 'url-upgrade':
      return <UrlUpgrade />
    case 'deploy-from-namespace':
      return <DeployFromNamespace />
    case 'install-chart':
      return <InstallChart />
    default:
      return <ConnectionPage />
  }
}

export default function App(): JSX.Element {
  const [showSplash, setShowSplash] = useState(true)
  const [splashFading, setSplashFading] = useState(false)

  useEffect(() => {
    const fadeTimer = setTimeout(() => setSplashFading(true), 3700)
    const hideTimer = setTimeout(() => setShowSplash(false), 4000)
    return () => {
      clearTimeout(fadeTimer)
      clearTimeout(hideTimer)
    }
  }, [])

  return (
    <ThemeProvider>
      <AppProvider>
        <ToastProvider>
          {showSplash && <SplashScreen fading={splashFading} />}
          <Layout>
            <CurrentView />
          </Layout>
        </ToastProvider>
      </AppProvider>
    </ThemeProvider>
  )
}
