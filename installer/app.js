'use strict'
// Screens of the installer: 0 welcome, 1 folder, 2 options, 3 installing, 4 result
const $ = (id) => document.getElementById(id)

const TEXT = {
  ru: {
    bar: 'Установка',
    tag: 'Минималистичный лаунчер Minecraft: Java Edition',
    version: 'Версия {v}',
    welcomeNote: 'Установка займёт меньше минуты и не требует прав администратора.',
    folderTitle: 'Куда установить?',
    folderText: 'Выберите папку для программы. Права администратора не нужны.',
    browse: 'Обзор…',
    checking: 'Проверяем папку…',
    willInstall: 'Будет установлено в: {p}',
    existing: 'AppleLauncher уже стоит в этой папке: файлы обновятся.',
    space: 'Нужно около {n} МБ свободного места.',
    e_invalid: 'Укажите полный путь на диске, например C:\\Users\\Имя\\AppData\\Local\\Programs\\AppleLauncher',
    e_root: 'Нельзя ставить в корень диска. Выберите папку.',
    e_admin: 'Эта папка защищена Windows и требует прав администратора. Выберите другую.',
    e_denied: 'Нет доступа к этой папке. Выберите другую.',
    e_space: 'Недостаточно места на диске: нужно около {n} МБ.',
    optTitle: 'Параметры',
    optDesktop: 'Ярлык на рабочем столе',
    pPlay: 'Играть в Minecraft',
    pPlayText: 'Обычный лаунчер: сборки, моды, серверы',
    pBuild: 'Сделать свой лаунчер',
    pBuildText: 'Откроется конструктор. AppleLauncher потом можно удалить',
    doneBuild: 'AppleLauncher установлен. Сейчас откроется конструктор: собери свой лаунчер, а AppleLauncher после этого можно удалить.',
    runBuild: 'Открыть конструктор лаунчера',
    optStart: 'Ярлык в меню «Пуск»',
    sumFolder: 'Папка',
    sumVersion: 'Версия',
    sumSpace: 'Место на диске',
    back: 'Назад',
    next: 'Далее',
    install: 'Установить',
    installing: 'Установка…',
    st1: 'Подготовка…',
    st2: 'Копирование файлов…',
    st3: 'Завершаем установку…',
    dontClose: 'Не закрывайте окно, пока идёт установка.',
    doneTitle: 'Готово',
    doneText: 'AppleLauncher установлен.',
    doneDry: 'Тестовый запуск закончен: на компьютер ничего не установлено.',
    run: 'Запустить AppleLauncher',
    finish: 'Завершить',
    failTitle: 'Не удалось установить',
    f_payload: 'В установщике нет файлов программы. Скачайте установщик заново.',
    f_exit: 'Установка завершилась с ошибкой (код {c}). Если антивирус блокирует файлы, добавьте установщик в исключения и повторите.',
    f_busy: 'Старую версию не удалось заменить: её файлы заняты программой «{n}». Закройте её и нажмите «Повторить».',
    f_timeout: 'Установка идёт слишком долго и была остановлена. Повторите попытку.',
    f_spawn: 'Не удалось запустить установку. Возможно, файл заблокировал антивирус.',
    retry: 'Повторить',
    close: 'Закрыть',
    log: 'Открыть журнал',
    dry: 'Тестовый режим: на компьютер ничего не устанавливается'
  },
  en: {
    bar: 'Setup',
    tag: 'A minimal launcher for Minecraft: Java Edition',
    version: 'Version {v}',
    welcomeNote: 'Setup takes under a minute and needs no administrator rights.',
    folderTitle: 'Where to install?',
    folderText: 'Choose a folder for the program. No administrator rights needed.',
    browse: 'Browse…',
    checking: 'Checking the folder…',
    willInstall: 'Will be installed to: {p}',
    existing: 'AppleLauncher is already in this folder: its files will be updated.',
    space: 'About {n} MB of free space is needed.',
    e_invalid: 'Enter a full path on a drive, for example C:\\Users\\Name\\AppData\\Local\\Programs\\AppleLauncher',
    e_root: 'You cannot install into the root of a drive. Choose a folder.',
    e_admin: 'Windows protects this folder and it needs administrator rights. Choose another one.',
    e_denied: 'No access to this folder. Choose another one.',
    e_space: 'Not enough disk space: about {n} MB is needed.',
    optTitle: 'Options',
    optDesktop: 'Desktop shortcut',
    pPlay: 'Play Minecraft',
    pPlayText: 'The usual launcher: profiles, mods, servers',
    pBuild: 'Make my own launcher',
    pBuildText: 'Opens the builder. You can remove AppleLauncher afterwards',
    doneBuild: 'AppleLauncher is installed. The builder opens next: make your launcher, then you can remove AppleLauncher.',
    runBuild: 'Open the launcher builder',
    optStart: 'Start menu shortcut',
    sumFolder: 'Folder',
    sumVersion: 'Version',
    sumSpace: 'Disk space',
    back: 'Back',
    next: 'Next',
    install: 'Install',
    installing: 'Installing…',
    st1: 'Preparing…',
    st2: 'Copying files…',
    st3: 'Finishing up…',
    dontClose: 'Please do not close this window during installation.',
    doneTitle: 'All done',
    doneText: 'AppleLauncher is installed.',
    doneDry: 'Test run finished: nothing was installed on this computer.',
    run: 'Launch AppleLauncher',
    finish: 'Finish',
    failTitle: 'Installation failed',
    f_payload: 'The installer has no program files inside. Download it again.',
    f_exit: 'Setup ended with an error (code {c}). If an antivirus blocks the files, add the installer to its exclusions and try again.',
    f_busy: 'The old version could not be replaced: its files are in use by "{n}". Close it and press Retry.',
    f_timeout: 'Setup took too long and was stopped. Please try again.',
    f_spawn: 'Could not start the setup. An antivirus may have blocked the file.',
    retry: 'Retry',
    close: 'Close',
    log: 'Open the log',
    dry: 'Test mode: nothing is installed on this computer'
  }
}

const state = { lang: /^(ru|uk|be)/i.test(navigator.language) ? 'ru' : 'en', step: 0, info: null, dir: '', check: null, installedTo: '', failed: false, checkId: 0, busy: false }
const tr = (k, vars = {}) => (TEXT[state.lang][k] ?? k).replace(/\{(\w+)\}/g, (_, n) => String(vars[n] ?? ''))
const STEPS = 5
const builder = () => document.querySelector('input[name=purpose]:checked')?.value === 'builder'

/* ---------- text ---------- */

function paintName() {
  const box = $('name')
  if (box.childElementCount) return // the letters keep their animation when the language changes
  // the same timings as the launcher's intro: the letters appear one by one under the finished apple
  const parts = [['Apple', 'a'], ['Launcher', 'b']]
  parts.forEach(([word, cls], p) => {
    ;[...word].forEach((ch, i) => {
      const s = document.createElement('span')
      s.className = `l ${cls}`
      s.textContent = ch
      s.style.setProperty('--d', `${2.1 + (p ? 5 : 0) * 0.05 + i * 0.05}s`)
      box.appendChild(s)
    })
  })
}

function paintText() {
  document.documentElement.lang = state.lang
  document.title = `AppleLauncher ${tr('bar')}`
  $('barTitle').textContent = `AppleLauncher · ${tr('bar')}`
  for (const b of $('lang').children) b.setAttribute('aria-pressed', String(b.dataset.lang === state.lang))
  const set = (id, k, v) => ($(id).textContent = tr(k, v))
  set('tag', 'tag')
  set('folderTitle', 'folderTitle')
  set('folderText', 'folderText')
  set('browse', 'browse')
  set('optTitle', 'optTitle')
  set('optDesktopText', 'optDesktop')
  set('optStartText', 'optStart')
  set('pPlay', 'pPlay')
  set('pPlayText', 'pPlayText')
  set('pBuild', 'pBuild')
  set('pBuildText', 'pBuildText')
  set('dontClose', 'dontClose')
  set('optRunText', builder() ? 'runBuild' : 'run')
  set('openLog', 'log')
  if (state.info) {
    $('welcomeMeta').textContent = `${tr('version', { v: state.info.version })} · ${tr('welcomeNote')}`
    if (state.info.dry) {
      $('dry').hidden = false
      $('dry').textContent = tr('dry')
    }
  }
  paintDirNote()
  paintSummary()
  paintStage()
  paintResult()
  paintButtons()
}

function paintDirNote() {
  const note = $('dirNote')
  const c = state.check
  note.classList.toggle('err', !!c && !c.ok)
  $('dir').classList.toggle('bad', !!c && !c.ok)
  if (!c) return void (note.textContent = state.busy ? tr('checking') : '')
  if (!c.ok) return void (note.textContent = tr(`e_${c.error}`, { n: c.needMb }))
  note.textContent = [tr('willInstall', { p: c.target }), c.existing ? tr('existing') : tr('space', { n: c.needMb })].join('\n')
  note.style.whiteSpace = 'pre-line'
}

function paintSummary() {
  const c = state.check
  const box = $('summary')
  box.textContent = ''
  if (!c || !c.ok || !state.info) return
  const row = (label, value, mono) => {
    const d = document.createElement('div')
    const b = document.createElement('b')
    b.textContent = `${label}: `
    const v = document.createElement('span')
    v.textContent = value
    if (mono) v.className = 'path'
    d.append(b, v)
    box.appendChild(d)
  }
  row(tr('sumFolder'), c.target, true)
  row(tr('sumVersion'), state.info.version)
  row(tr('sumSpace'), `~${c.needMb} MB`)
}

/* ---------- navigation ---------- */

function show(n) {
  const prev = state.step
  state.step = n
  // the new page slides in from the side it comes from, its parts one after another
  const main = document.querySelector('main')
  main.dataset.dir = n >= prev ? 'fwd' : 'back'
  document.querySelectorAll('main > section').forEach((s) => {
    const on = Number(s.dataset.step) === n
    s.hidden = !on
    if (on) [...s.children].forEach((c, i) => c.style.setProperty('--i', String(i)))
  })
  $('cubes').classList.toggle('off', n !== 0)
  $('dots').replaceChildren(...Array.from({ length: STEPS - 1 }, (_, i) => Object.assign(document.createElement('i'), { className: i === Math.min(n, 3) ? 'on' : '' })))
  paintButtons()
  if (n === 1) $('dir').focus()
}

function paintButtons() {
  const back = $('back')
  const next = $('next')
  const n = state.step
  back.hidden = n === 0 || n === 3 || (n === 4 && !state.failed)
  next.hidden = n === 3
  back.textContent = n === 4 ? tr('close') : tr('back')
  next.textContent = n === 2 ? tr('install') : n === 4 ? (state.failed ? tr('retry') : tr('finish')) : tr('next')
  next.disabled = n === 1 && !(state.check && state.check.ok)
}

async function runCheck() {
  const id = ++state.checkId
  state.busy = true
  state.check = null
  paintDirNote()
  paintButtons()
  const r = await window.setup.checkDir(state.dir)
  if (id !== state.checkId) return // the player kept typing
  state.busy = false
  state.check = r
  paintDirNote()
  paintSummary()
  paintButtons()
}
let checkTimer
const scheduleCheck = () => {
  clearTimeout(checkTimer)
  state.check = null
  state.checkId++
  paintButtons()
  checkTimer = setTimeout(runCheck, 300)
}

/* ---------- installing ---------- */

let progress = 0
/* the big number counts up smoothly to the real progress */
let shown = 0
let counting = 0
function countTo() {
  cancelAnimationFrame(counting)
  const step = () => {
    const target = Math.round(progress * 100)
    shown += Math.max(1, Math.round((target - shown) * 0.18))
    if (shown >= target) shown = target
    $('pct').textContent = String(shown)
    if (shown < target) counting = requestAnimationFrame(step)
  }
  counting = requestAnimationFrame(step)
}
function setProgress(p) {
  if (p === 0) shown = 0
  progress = Math.max(progress, Math.min(1, p))
  countTo()
  $('fill').style.width = `${Math.round(progress * 100)}%`
  $('track').setAttribute('aria-valuenow', String(Math.round(progress * 100)))
  paintStage()
}
function paintStage() {
  const key = progress < 0.12 ? 'st1' : progress < 0.9 ? 'st2' : 'st3'
  $('stage').textContent = `${tr(key)} ${Math.round(progress * 100)}%`
  $('instTitle').textContent = tr('installing')
}

let result = null
function paintResult() {
  const r = result
  if (!r) return
  $('markOk').hidden = !r.ok
  $('markBad').hidden = r.ok
  $('runRow').hidden = !r.ok || !!r.dry
  $('openLog').hidden = r.ok
  if (r.ok) {
    $('doneTitle').textContent = tr('doneTitle')
    $('doneText').textContent = r.dry ? tr('doneDry') : builder() ? tr('doneBuild') : tr('doneText')
  } else {
    $('doneTitle').textContent = tr('failTitle')
    if (r.error === 'exit' && r.busy?.length) $('doneText').textContent = tr('f_busy', { n: r.busy.join('», «') })
    else {
      const key = r.error in { payload: 1, exit: 1, timeout: 1, spawn: 1 } ? `f_${r.error}` : `e_${r.error}`
      $('doneText').textContent = tr(key, { c: r.code, n: r.needMb })
    }
  }
}

async function startInstall() {
  progress = 0
  result = null
  state.failed = false
  setProgress(0)
  show(3)
  const off = window.setup.onProgress(setProgress)
  const r = await window.setup.install({ dir: state.dir, desktop: $('optDesktop').checked, startmenu: $('optStart').checked })
  off()
  if (r.ok) {
    setProgress(1)
    await new Promise((res) => setTimeout(res, 500))
    state.installedTo = r.target
  }
  state.failed = !r.ok
  result = r
  paintResult()
  show(4)
  if (r.ok) burst()
}

/* ---------- decoration ---------- */

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const rnd = (a, b) => a + Math.random() * (b - a)
/** a few outlined blocks rising slowly behind the welcome screen */
function spawnCubes() {
  if (reduced) return
  const box = $('cubes')
  for (let i = 0; i < 14; i++) {
    const c = document.createElement('i')
    c.style.setProperty('--x', `${rnd(2, 96)}%`)
    c.style.setProperty('--s', `${Math.round(rnd(7, 16))}px`)
    c.style.setProperty('--t', `${rnd(9, 16)}s`)
    c.style.setProperty('--d', `${rnd(0, 10)}s`)
    c.style.setProperty('--r', `${Math.round(rnd(-220, 220))}deg`)
    box.appendChild(c)
  }
}
/** blocks fly out of the tick when the installation succeeds */
function burst() {
  if (reduced) return
  const box = $('burst')
  const mark = $('markOk').getBoundingClientRect()
  const host = box.parentElement.getBoundingClientRect()
  box.style.setProperty('--y', `${mark.top - host.top + mark.height / 2}px`)
  box.replaceChildren()
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rnd(-0.15, 0.15)
    const d = rnd(70, 150)
    const c = document.createElement('i')
    if (i % 3 === 0) c.className = 'o'
    c.style.setProperty('--s', `${Math.round(rnd(5, 10))}px`)
    c.style.setProperty('--x', `${Math.cos(a) * d}px`)
    c.style.setProperty('--y2', `${Math.sin(a) * d * 0.75 + 30}px`)
    c.style.setProperty('--r', `${Math.round(rnd(-300, 300))}deg`)
    c.style.setProperty('--d', `${0.45 + rnd(0, 0.12)}s`)
    box.appendChild(c)
  }
}

/* ---------- events ---------- */

$('next').addEventListener('click', async () => {
  const n = state.step
  if (n === 0) show(1)
  else if (n === 1) {
    clearTimeout(checkTimer)
    await runCheck() // the folder may have changed since the last check
    if (state.check && state.check.ok) {
      paintSummary()
      show(2)
    }
  } else if (n === 2) void startInstall()
  else if (n === 4) {
    if (state.failed) void startInstall()
    else void window.setup.finish($('optRun').checked, state.installedTo, builder())
  }
})
$('back').addEventListener('click', () => {
  const n = state.step
  if (n === 4) void window.setup.close()
  else if (n > 0) show(n - 1)
})
$('browse').addEventListener('click', async () => {
  const picked = await window.setup.pickDir(state.dir)
  if (picked) {
    state.dir = picked
    $('dir').value = picked
    void runCheck()
  }
})
$('dir').addEventListener('input', (e) => {
  state.dir = e.target.value
  scheduleCheck()
})
$('purpose').addEventListener('change', () => paintText())
$('openLog').addEventListener('click', () => void window.setup.openLog())
$('min').addEventListener('click', () => void window.setup.minimize())
$('close').addEventListener('click', () => void window.setup.close())
$('lang').addEventListener('click', (e) => {
  const l = e.target instanceof HTMLElement && e.target.dataset.lang
  if (l) {
    state.lang = l
    paintText()
  }
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !$('next').hidden && !$('next').disabled && !(e.target instanceof HTMLButtonElement)) $('next').click()
})

;(async () => {
  paintName()
  spawnCubes()
  state.info = await window.setup.info()
  state.dir = state.info.defaultDir
  $('dir').value = state.dir
  paintText()
  show(0)
  void runCheck() // the default folder is checked in the background
})()
