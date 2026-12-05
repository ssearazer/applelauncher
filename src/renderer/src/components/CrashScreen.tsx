import { Component, type ErrorInfo, type ReactNode } from 'react'
import { api } from '../state'

/*
 * The last line of defence: an error while drawing the window shows this screen instead of an empty window.
 * The error counts towards the offer to go back to an earlier version (main/stability.ts).
 * It sits outside the app's state, so the texts are picked by the page language the app set last.
 */
const TEXT = {
  ru: { title: 'Что-то пошло не так', text: 'В окне лаунчера произошла ошибка. Обычно помогает перезагрузка. Если ошибка повторяется, можно вернуться к прошлой версии лаунчера.', reload: 'Перезагрузить', back: 'Вернуться к прошлой версии' },
  en: { title: 'Something went wrong', text: 'The launcher window ran into an error. Reloading usually helps. If it keeps happening, you can go back to the previous version of the launcher.', reload: 'Reload', back: 'Go back to the previous version' }
}

export class CrashScreen extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void api.app.reportCrash(`${error.name}: ${error.message}`.slice(0, 400), `${error.stack ?? ''}\n${info.componentStack ?? ''}`.slice(0, 8000)).catch(() => undefined)
  }

  render() {
    if (!this.state.error) return this.props.children
    const t = TEXT[document.documentElement.lang === 'en' ? 'en' : 'ru']
    const btn = 'rounded-lg px-3.5 py-2 text-[13px] font-medium transition-opacity hover:opacity-85'
    return (
      <div role="alert" className="grid h-screen place-items-center p-8 text-fg">
        <div className="max-w-md text-center">
          <h1 className="mb-2 text-[20px] font-semibold">{t.title}</h1>
          <p className="mb-5 text-[13px] text-muted">{t.text}</p>
          <p className="mb-5 truncate font-mono text-[11px] text-muted" title={this.state.error.message}>{this.state.error.message}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button className={`${btn} bg-accent text-accent-fg`} onClick={() => location.reload()}>{t.reload}</button>
            <button className={`${btn} border border-line`} onClick={() => void api.app.rollback().catch(() => undefined)}>{t.back}</button>
          </div>
        </div>
      </div>
    )
  }
}
