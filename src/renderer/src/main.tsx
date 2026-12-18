import { MotionConfig } from 'framer-motion'
import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { AiProvider } from './ai-session'
import { CrashScreen } from './components/CrashScreen'
import { AppProvider, useApp } from './state'
import './styles.css'
import { applyLook, brand } from './brand'

if (brand) {
  document.title = brand.name
  applyLook()
}

function Motion({ children }: { children: React.ReactNode }) {
  const { settings } = useApp()
  useEffect(() => {
    document.documentElement.classList.toggle('no-motion', !settings.animations)
    document.documentElement.lang = settings.language
  }, [settings.animations, settings.language])
  return <MotionConfig reducedMotion={settings.animations ? 'user' : 'always'}>{children}</MotionConfig>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <CrashScreen>
      <AppProvider>
        <AiProvider>
          <Motion>
            <App />
          </Motion>
        </AiProvider>
      </AppProvider>
    </CrashScreen>
  </StrictMode>
)
