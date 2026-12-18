// The launcher's window. It does no downloading itself: it asks the program around it (Rust, Python or C++) through call(),
// and the program tells it what is happening through window.__event(). The list of calls is in native/README.md.
'use strict'

/* ---------- talking to the program ---------- */

let nextId = 1
const waiting = new Map()
// Rust (wry) answers here
window.__reply = (id, raw) => {
  const w = waiting.get(id)
  if (!w) return
  waiting.delete(id)
  settle(raw, w.resolve, w.reject)
}
function settle(raw, resolve, reject) {
  const r = typeof raw === 'string' ? JSON.parse(raw) : raw
  if (r && r.error) reject(new Error(r.error))
  else resolve(r ? r.ok : null)
}

/** Ask the program to do something; resolves with its answer or fails with its error text. */
function call(method, args = {}) {
  const json = JSON.stringify(args)
  return new Promise((resolve, reject) => {
    if (window.pywebview && window.pywebview.api) {
      // Python (pywebview)
      window.pywebview.api.call(method, json).then((raw) => settle(raw, resolve, reject), reject)
    } else if (typeof window.__call === 'function') {
      // C++ (webview): the bound function returns the answer
      window.__call(method, json).then((raw) => settle(raw, resolve, reject), reject)
    } else if (window.ipc) {
      // Rust (wry)
      const id = nextId++
      waiting.set(id, { resolve, reject })
      window.ipc.postMessage(JSON.stringify({ id, method, args: json }))
    } else reject(new Error('no program around the page'))
  })
}

/** The program is ready a moment after the page: wait for its bridge. */
function hostReady() {
  return new Promise((resolve) => {
    const ok = () => (window.pywebview && window.pywebview.api) || typeof window.__call === 'function' || window.ipc
    if (ok()) return resolve()
    window.addEventListener('pywebviewready', () => resolve())
    const t = setInterval(() => ok() && (clearInterval(t), resolve()), 30)
  })
}

const listeners = new Set()
window.__event = (e) => listeners.forEach((f) => f(typeof e === 'string' ? JSON.parse(e) : e))

/* ---------- words ---------- */

const EN = !/^ru|^uk|^be|^kk/i.test(navigator.language || 'ru')
const T = (ru, en) => (EN ? en : ru)

/* ---------- icons (Lucide, ISC licence) ---------- */

const ICON = {
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  packs: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  servers: '<rect width="20" height="8" x="2" y="2" rx="2"/><rect width="20" height="8" x="2" y="14" rx="2"/><path d="M6 6h.01"/><path d="M6 18h.01"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3" fill="currentColor"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>'
}
const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const $ = (s, el = document) => el.querySelector(s)

/* ---------- what the launcher knows ---------- */

let brand = null
let state = { accounts: [], account: '', profiles: [], profile: '', servers: [], ram: 4096, maxRam: 8192 }
let page = 'home'
let run = { phase: 'idle', text: '', done: 0, total: 0 }

function toast(text) {
  const el = $('#toast')
  el.textContent = text
  el.hidden = false
  clearTimeout(toast.t)
  toast.t = setTimeout(() => (el.hidden = true), 3500)
}
async function attempt(f) {
  try {
    return await f()
  } catch (e) {
    toast(e.message || String(e))
  }
}

/** Colours, corners, font and size from the builder go onto <html>, where style.css reads them. */
function applyLook() {
  const html = document.documentElement
  const look = brand.look || {}
  html.lang = EN ? 'en' : 'ru'
  html.dataset.theme = brand.theme === 'light' ? 'light' : 'dark'
  html.dataset.nav = look.nav || 'sidebar'
  html.dataset.corners = look.corners || 'soft'
  html.dataset.font = look.font || 'system'
  html.dataset.density = look.density || 'normal'
  html.style.setProperty('--accent', brand.accent)
  html.style.setProperty('--accent-text', `var(--accent-fg, ${textOn(brand.accent)})`)
  if (brand.background) html.style.setProperty('--bg-image', `linear-gradient(#000a, #000c), url("${brand.background}")`)
  $('#brand-css').textContent = brand.css || ''
  document.title = brand.name
}
function textOn(hex) {
  const n = parseInt(hex.slice(1), 16)
  const lin = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const l = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  return l > 0.4 ? '#000' : '#fff'
}

/* ---------- the start animation ---------- */

function intro() {
  const kind = (brand.look && brand.look.intro) || 'reveal'
  if (kind === 'none') return
  const el = $('#intro')
  const chars = [...brand.name]
  const step = { reveal: 0.05, zoom: 0.045, type: 0.085, blocks: 0.09 }[kind] || 0.05
  const at = { reveal: 0.9, zoom: 0.9, type: 0.6, blocks: 0.45 }[kind] || 0.9
  el.className = `intro-${kind}`
  el.innerHTML = `${kind === 'zoom' ? '<span class="ring"></span>' : ''}<img src="${brand.icon}" alt="" />
    <div class="name">${chars.map((c, i) => `<span style="animation-delay:${(at + i * step).toFixed(2)}s">${esc(c)}</span>`).join('')}</div>`
  el.hidden = false
  const close = () => {
    el.classList.add('out')
    setTimeout(() => (el.hidden = true), 450)
  }
  el.onclick = close
  setTimeout(close, (at + chars.length * step + 1.3) * 1000)
}

/* ---------- the menu ---------- */

const PAGES = () => [
  ['home', T('Главная', 'Home')],
  ...(brand.features.includes('packs') ? [['packs', T('Сборки', 'Profiles')]] : []),
  ...(brand.features.includes('servers') ? [['servers', T('Серверы', 'Servers')]] : []),
  ['settings', T('Настройки', 'Settings')]
]

function renderNav() {
  const nav = $('#nav')
  const account = state.accounts.find((a) => a.id === state.account)
  nav.innerHTML = `
    <div class="brand-row"><img src="${brand.icon}" alt="" /><span>${esc(brand.name)}</span></div>
    ${PAGES().map(([id, name]) => `<button class="nav-item" data-go="${id}" ${page === id ? 'aria-current="page"' : ''} title="${esc(name)}">${icon(id)}<span>${esc(name)}</span></button>`).join('')}
    <div class="spacer"></div>
    <button class="nav-item" data-account title="${esc(account ? account.name : T('Войти', 'Sign in'))}">${icon('user')}<span>${esc(account ? account.name : T('Войти', 'Sign in'))}</span></button>`
  nav.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go)))
  nav.querySelector('[data-account]').onclick = accountsDialog
}

function go(p) {
  page = p
  render()
}

function render() {
  renderNav()
  const main = $('#main')
  main.innerHTML = { home: homePage, packs: packsPage, servers: serversPage, settings: settingsPage }[page]()
  bind[page] && bind[page](main)
}

/* ---------- pages ---------- */

const profileOf = () => state.profiles.find((p) => p.id === state.profile) || state.profiles[0]
const loaderName = (l) => ({ vanilla: 'Vanilla', fabric: 'Fabric', quilt: 'Quilt' })[l] || l

function playBlock() {
  const busy = run.phase === 'working' || run.phase === 'running'
  const label = run.phase === 'working' ? T('Подготовка…', 'Preparing…') : run.phase === 'running' ? T('Игра запущена', 'Playing') : T('Играть', 'Play')
  const pct = run.total ? Math.round((run.done / run.total) * 100) : 0
  return `
    <button class="btn primary big" data-play ${busy ? 'disabled' : ''}>${icon('play')} ${label}</button>
    ${run.phase === 'working' ? `<div style="width:300px" class="col"><div class="progress"><i style="width:${pct}%"></i></div><div class="small muted ellipsis">${esc(run.text)}</div></div>` : ''}`
}

function homePage() {
  const p = profileOf()
  const pick = state.profiles.length > 1 ? `<select class="select" data-profile style="width:auto">${state.profiles.map((x) => `<option value="${x.id}" ${x.id === (p && p.id) ? 'selected' : ''}>${esc(x.name)} · ${esc(x.minecraft)}</option>`).join('')}</select>` : p ? `<span class="small muted">${esc(p.name)} · ${esc(p.minecraft)} ${loaderName(p.loader)}</span>` : ''
  const server = brand.server && brand.server.address ? `<span class="small muted">${esc(brand.server.address)}</span>` : ''
  if ((brand.look && brand.look.home) === 'focus')
    return `<div class="focus-home"><div class="glow"></div><img class="logo" src="${brand.icon}" alt="" />
      <div class="col" style="gap:6px"><h1>${esc(brand.name)}</h1>${brand.welcome ? `<p class="muted">${esc(brand.welcome)}</p>` : ''}</div>
      <div class="col" style="align-items:center">${playBlock()}${server}${pick}</div></div>`
  return `<div class="hero"><div class="col" style="gap:6px"><h1>${esc(brand.welcome || brand.name)}</h1>${server || `<span class="muted">${esc(brand.name)}</span>`}</div>
      <div class="col" style="align-items:flex-end">${playBlock()}${pick}</div></div>
    ${brand.features.includes('packs') ? `<h3 style="margin:8px 0 12px">${T('Сборки', 'Profiles')}</h3><div class="grid">${state.profiles.map(profileCard).join('')}</div>` : ''}`
}
const profileCard = (p) => `<div class="list-item ${p.id === state.profile ? 'on' : ''}" data-select="${p.id}" style="cursor:pointer">${icon('packs')}<div class="grow"><div class="ellipsis" style="font-weight:600">${esc(p.name)}</div><div class="small muted">${esc(p.minecraft)} · ${loaderName(p.loader)}</div></div></div>`

function packsPage() {
  return `<h1 class="page-title">${T('Сборки', 'Profiles')}</h1><p class="page-sub">${T('Версия Minecraft и загрузчик модов. Файлы скачаются при первом запуске.', 'A Minecraft version and a mod loader. Files download on first start.')}</p>
    <div class="col">${state.profiles.map((p) => `<div class="list-item ${p.id === state.profile ? 'on' : ''}">${icon('packs')}<div class="grow" data-select="${p.id}" style="cursor:pointer"><div style="font-weight:600">${esc(p.name)}</div><div class="small muted">${esc(p.minecraft)} · ${loaderName(p.loader)}</div></div><button class="btn ghost" data-remove="${p.id}" title="${T('Удалить', 'Remove')}">${icon('trash')}</button></div>`).join('')}</div>
    <div class="card col" style="margin-top:20px"><h3>${T('Новая сборка', 'New profile')}</h3>
      <div class="row"><label class="field grow">${T('Название', 'Name')}<input class="input" data-name placeholder="${T('Моя сборка', 'My profile')}" maxlength="40" /></label></div>
      <div class="row"><label class="field grow">Minecraft<select class="select" data-version><option>${T('Загрузка…', 'Loading…')}</option></select></label>
      <label class="field grow">${T('Загрузчик', 'Loader')}<select class="select" data-loader><option value="vanilla">Vanilla</option><option value="fabric">Fabric</option><option value="quilt">Quilt</option></select></label></div>
      <div><button class="btn primary" data-add>${icon('plus')} ${T('Создать', 'Create')}</button></div></div>`
}

function serversPage() {
  return `<h1 class="page-title">${T('Серверы', 'Servers')}</h1><p class="page-sub">${T('Кнопка «Играть» сразу подключит к серверу.', 'Play connects straight to the server.')}</p>
    <div class="col">${state.servers.map((s, i) => `<div class="list-item">${icon('servers')}<div class="grow"><div style="font-weight:600">${esc(s.name || s.address)}</div><div class="small muted">${esc(s.address)}</div></div>
      <button class="btn primary" data-join="${i}">${icon('play')} ${T('Играть', 'Play')}</button><button class="btn ghost" data-drop="${i}" title="${T('Удалить', 'Remove')}">${icon('trash')}</button></div>`).join('') || `<p class="muted">${T('Пока пусто', 'Nothing yet')}</p>`}</div>
    <div class="card row" style="margin-top:20px"><input class="input" data-sname placeholder="${T('Название', 'Name')}" style="max-width:200px" /><input class="input" data-saddr placeholder="mc.example.com" /><button class="btn" data-sadd>${icon('plus')} ${T('Добавить', 'Add')}</button></div>`
}

function settingsPage() {
  const gb = (mb) => (mb / 1024).toFixed(1).replace('.0', '')
  return `<h1 class="page-title">${T('Настройки', 'Settings')}</h1><p class="page-sub">${esc(brand.name)}</p>
    <div class="card col" style="max-width:560px">
      <label class="field">${T('Память для игры', 'Memory for the game')}: <b data-ramv>${gb(state.ram)} ${T('ГБ', 'GB')}</b>
        <input type="range" data-ram min="1024" max="${state.maxRam}" step="512" value="${state.ram}" style="accent-color:var(--accent)" /></label>
      <div class="row"><button class="btn" data-folder>${icon('folder')} ${T('Открыть папку игры', 'Open game folder')}</button></div>
      <p class="small muted">${T('Сделано в конструкторе AppleLauncher', 'Made with the AppleLauncher builder')} · ${esc(brand.engine || '')}</p>
    </div>`
}

const bind = {
  home(main) {
    const b = $('[data-play]', main)
    if (b) b.onclick = () => play()
    const s = $('[data-profile]', main)
    if (s) s.onchange = () => save({ profile: s.value })
    main.querySelectorAll('[data-select]').forEach((el) => (el.onclick = () => save({ profile: el.dataset.select })))
  },
  packs(main) {
    call('versions').then((list) => {
      const sel = $('[data-version]', main)
      if (sel) sel.innerHTML = list.map((v) => `<option>${esc(v)}</option>`).join('')
    }, (e) => toast(e.message))
    main.querySelectorAll('[data-select]').forEach((el) => (el.onclick = () => save({ profile: el.dataset.select })))
    main.querySelectorAll('[data-remove]').forEach((el) => (el.onclick = () => attempt(async () => ((state = await call('removeProfile', { id: el.dataset.remove })), render()))))
    $('[data-add]', main).onclick = () =>
      attempt(async () => {
        const minecraft = $('[data-version]', main).value
        const loader = $('[data-loader]', main).value
        const name = $('[data-name]', main).value.trim() || `${loaderName(loader)} ${minecraft}`
        state = await call('addProfile', { name, minecraft, loader })
        toast(T('Сборка создана', 'Profile created'))
        render()
      })
  },
  servers(main) {
    main.querySelectorAll('[data-join]').forEach((el) => (el.onclick = () => play(state.servers[+el.dataset.join].address)))
    main.querySelectorAll('[data-drop]').forEach((el) => (el.onclick = () => save({ servers: state.servers.filter((_, i) => i !== +el.dataset.drop) })))
    $('[data-sadd]', main).onclick = () => {
      const address = $('[data-saddr]', main).value.trim()
      if (!address) return toast(T('Впиши адрес сервера', 'Type the server address'))
      save({ servers: [...state.servers, { name: $('[data-sname]', main).value.trim() || address, address }] })
    }
  },
  settings(main) {
    const r = $('[data-ram]', main)
    r.oninput = () => ($('[data-ramv]', main).textContent = `${(r.value / 1024).toFixed(1).replace('.0', '')} ${T('ГБ', 'GB')}`)
    r.onchange = () => save({ ram: +r.value })
    $('[data-folder]', main).onclick = () => attempt(() => call('openFolder'))
  }
}

async function save(patch) {
  await attempt(async () => {
    state = await call('save', patch)
    render()
  })
}

/* ---------- playing ---------- */

async function play(server) {
  if (!state.accounts.find((a) => a.id === state.account)) return accountsDialog()
  if (!profileOf()) return toast(T('Сначала создай сборку', 'Create a profile first'))
  const address = server || (brand.server && brand.server.address) || ''
  run = { phase: 'working', text: T('Подготовка…', 'Preparing…'), done: 0, total: 0 }
  render()
  const ok = await attempt(() => call('play', { profile: profileOf().id, server: address }))
  if (ok === undefined) {
    run = { phase: 'idle' }
    render()
  }
}

listeners.add((e) => {
  if (e.type === 'progress') {
    run = { phase: 'working', text: e.text, done: e.done || 0, total: e.total || 0 }
    // only the progress bar changes: no full repaint on every file
    const bar = $('.progress > i')
    const txt = $('.progress + div')
    if (bar && txt && page === 'home') {
      bar.style.width = `${run.total ? Math.round((run.done / run.total) * 100) : 0}%`
      txt.textContent = run.text
    } else if (page === 'home') render()
  } else if (e.type === 'running') {
    run = { phase: 'running' }
    page === 'home' && render()
  } else if (e.type === 'exit') {
    run = { phase: 'idle' }
    if (e.code) toast(T(`Игра закрылась с ошибкой (код ${e.code}). Подробности в папке игры, logs/latest.log`, `The game closed with an error (code ${e.code}). See logs/latest.log in the game folder`))
    page === 'home' && render()
  } else if (e.type === 'error') {
    run = { phase: 'idle' }
    toast(e.message)
    render()
  }
})

/* ---------- accounts ---------- */

function accountsDialog() {
  const m = $('#modal')
  const offline = brand.auth !== 'microsoft'
  const microsoft = brand.auth !== 'offline'
  m.innerHTML = `<div class="box" role="dialog" aria-label="${T('Аккаунты', 'Accounts')}"><h2>${T('Аккаунты', 'Accounts')}</h2>
    <div class="col">${state.accounts.map((a) => `<div class="list-item ${a.id === state.account ? 'on' : ''}"><div class="grow" data-use="${a.id}" style="cursor:pointer"><div style="font-weight:600">${esc(a.name)}</div><div class="small muted">${a.type === 'microsoft' ? 'Microsoft' : T('Без пароля', 'Offline')}</div></div><button class="btn ghost" data-out="${a.id}" title="${T('Выйти', 'Sign out')}">${icon('trash')}</button></div>`).join('')}</div>
    ${offline ? `<div class="row"><input class="input" data-nick placeholder="${T('Ник', 'Nickname')}" maxlength="16" /><button class="btn primary" data-offline>${T('Войти', 'Sign in')}</button></div>` : ''}
    ${microsoft ? `<button class="btn ${offline ? '' : 'primary'}" data-ms>${T('Войти через Microsoft', 'Sign in with Microsoft')}</button>` : ''}
    <div data-mscode></div>
    <button class="btn ghost" data-close>${T('Закрыть', 'Close')}</button></div>`
  m.hidden = false
  const close = () => {
    m.hidden = true
    call('cancelLogin').catch(() => {})
  }
  m.onclick = (e) => e.target === m && close()
  $('[data-close]', m).onclick = close
  m.querySelectorAll('[data-use]').forEach((el) => (el.onclick = async () => (await save({ account: el.dataset.use }), accountsDialog())))
  m.querySelectorAll('[data-out]').forEach((el) => (el.onclick = () => attempt(async () => ((state = await call('logout', { id: el.dataset.out })), render(), accountsDialog()))))
  const nick = $('[data-nick]', m)
  if (nick) {
    const go = () =>
      attempt(async () => {
        if (!/^[A-Za-z0-9_]{3,16}$/.test(nick.value)) return toast(T('Ник: 3–16 латинских букв, цифр или _', 'Nickname: 3–16 latin letters, digits or _'))
        state = await call('loginOffline', { name: nick.value })
        m.hidden = true
        render()
      })
    $('[data-offline]', m).onclick = go
    nick.onkeydown = (e) => e.key === 'Enter' && go()
    nick.focus()
  }
  const ms = $('[data-ms]', m)
  if (ms)
    ms.onclick = () =>
      attempt(async () => {
        ms.disabled = true
        try {
          state = await call('loginMicrosoft')
          m.hidden = true
          toast(T('Готово, ты вошёл', 'Signed in'))
          render()
        } finally {
          ms.disabled = false
        }
      })
}
listeners.add((e) => {
  if (e.type !== 'mscode') return
  const box = $('[data-mscode]')
  if (box)
    box.innerHTML = `<div class="col"><p class="small muted">${T('Открой страницу и введи код:', 'Open the page and type the code:')}</p><div class="code">${esc(e.code)}</div>
      <button class="btn primary" data-open>${T('Открыть страницу входа', 'Open the sign-in page')}</button></div>`
  const b = $('[data-open]')
  if (b) b.onclick = () => call('openUrl', { url: e.url })
})

/* ---------- start ---------- */

;(async () => {
  await hostReady()
  try {
    brand = await call('brand')
    applyLook()
    intro()
    state = await call('state')
    render()
  } catch (e) {
    document.body.innerHTML = `<p style="padding:40px">${esc(e.message)}</p>`
  }
})()
