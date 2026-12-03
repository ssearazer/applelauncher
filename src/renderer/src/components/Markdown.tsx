import type { ReactNode } from 'react'
import { api, useApp } from '../state'

/**
 * A small markdown renderer for mod descriptions: headings, lists, quotes, code, bold, italic, links.
 * It builds React elements only (React escapes all text), so nothing in a description can inject markup or scripts.
 * Links open in the system browser, https only.
 */
export function Markdown({ text }: { text: string }) {
  const { attempt } = useApp()
  const open = (url: string) => void attempt(() => api.app.openLink(url))

  const inline = (src: string, key: string): ReactNode[] => {
    const out: ReactNode[] = []
    // order matters: code, links, bold, italic, bare urls
    const re = /`([^`]+)`|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)|\*\*([^*]+)\*\*|(?<![\w*])\*([^*\n]+)\*(?![\w*])|(https:\/\/[^\s<>()]+)/g
    let last = 0
    let m: RegExpExecArray | null
    let i = 0
    while ((m = re.exec(src))) {
      if (m.index > last) out.push(src.slice(last, m.index))
      const k = `${key}-${i++}`
      if (m[1] !== undefined) out.push(<code key={k} className="rounded bg-hover px-1 py-0.5 font-mono text-[12px]">{m[1]}</code>)
      else if (m[3]) out.push(<LinkButton key={k} url={m[3]} onOpen={open}>{m[2]}</LinkButton>)
      else if (m[4] !== undefined) out.push(<strong key={k} className="font-semibold text-fg">{m[4]}</strong>)
      else if (m[5] !== undefined) out.push(<em key={k}>{m[5]}</em>)
      else if (m[6]) out.push(<LinkButton key={k} url={m[6]} onOpen={open}>{m[6].replace(/^https:\/\//, '').slice(0, 60)}</LinkButton>)
      last = m.index + m[0].length
    }
    if (last < src.length) out.push(src.slice(last))
    return out
  }

  const lines = text.split('\n')
  const blocks: ReactNode[] = []
  let para: string[] = []
  let list: { ordered: boolean; items: string[] } | undefined
  let code: string[] | undefined
  const flushPara = () => {
    if (para.length) blocks.push(<p key={`p${blocks.length}`} className="mb-2.5">{inline(para.join(' '), `p${blocks.length}`)}</p>)
    para = []
  }
  const flushList = () => {
    if (!list) return
    const Tag = list.ordered ? 'ol' : 'ul'
    blocks.push(
      <Tag key={`l${blocks.length}`} className={`mb-2.5 space-y-1 pl-5 ${list.ordered ? 'list-decimal' : 'list-disc'}`}>
        {list.items.map((it, i) => <li key={i}>{inline(it, `l${blocks.length}-${i}`)}</li>)}
      </Tag>
    )
    list = undefined
  }

  for (const raw of lines) {
    const line = raw.trimEnd()
    if (code) {
      if (line.trim().startsWith('```')) {
        blocks.push(<pre key={`c${blocks.length}`} className="mb-2.5 overflow-x-auto rounded-[10px] border border-line bg-bg p-3 font-mono text-[12px]">{code.join('\n')}</pre>)
        code = undefined
      } else code.push(raw)
      continue
    }
    if (line.trim().startsWith('```')) { flushPara(); flushList(); code = []; continue }
    const h = /^(#{1,6})\s+(.*)$/.exec(line)
    const li = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/.exec(line)
    const quote = /^>\s?(.*)$/.exec(line)
    if (!line.trim()) { flushPara(); flushList() }
    else if (h) {
      flushPara(); flushList()
      blocks.push(<h4 key={`h${blocks.length}`} className={`mb-1.5 mt-3 font-semibold text-fg ${h[1].length <= 2 ? 'text-[15px]' : 'text-[13.5px]'}`}>{inline(h[2], `h${blocks.length}`)}</h4>)
    } else if (/^\s*([-*_])\s*(\1\s*){2,}$/.test(line)) { flushPara(); flushList(); blocks.push(<hr key={`r${blocks.length}`} className="my-3 border-line" />) }
    else if (li) {
      flushPara()
      const ordered = li[1] !== undefined
      if (list && list.ordered !== ordered) flushList()
      list ??= { ordered, items: [] }
      list.items.push(li[2])
    } else if (quote) {
      flushPara(); flushList()
      blocks.push(<blockquote key={`q${blocks.length}`} className="mb-2.5 border-l-2 border-line pl-3 italic">{inline(quote[1], `q${blocks.length}`)}</blockquote>)
    } else { flushList(); para.push(line.trim()) }
  }
  if (code) blocks.push(<pre key="cend" className="mb-2.5 overflow-x-auto rounded-[10px] border border-line bg-bg p-3 font-mono text-[12px]">{code.join('\n')}</pre>)
  flushPara(); flushList()
  return <div className="selectable text-[13px] leading-relaxed text-muted">{blocks}</div>
}

function LinkButton({ url, onOpen, children }: { url: string; onOpen: (u: string) => void; children: ReactNode }) {
  return <button type="button" onClick={() => onOpen(url)} title={url} className="text-fg underline underline-offset-2 hover:opacity-80">{children}</button>
}
