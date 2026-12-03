// Проверка ключа OpenRouter. Запуск:  node test-openrouter.mjs sk-or-v1-...
// Нужен Node 18+. Берёт список бесплатных моделей и пробует их по очереди.
const key = process.argv[2]
if (!key || !key.startsWith('sk-or-')) {
  console.log('Использование: node test-openrouter.mjs sk-or-v1-ВАШ_КЛЮЧ (настоящий ключ, не заменитель)')
  process.exit(1)
}

const H = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }

// 1. Сам ключ
try {
  const r = await fetch('https://openrouter.ai/api/v1/key', { headers: H })
  console.log(`\n=== Проверка ключа: HTTP ${r.status}`)
  console.log((await r.text()).slice(0, 500))
} catch (e) {
  console.log('Сетевая ошибка:', e.message)
  process.exit(1)
}

// 2. Бесплатные модели
const list = await (await fetch('https://openrouter.ai/api/v1/models')).json()
const free = list.data
  .filter((m) => m.id.endsWith(':free') && /text/.test(JSON.stringify(m.architecture?.output_modalities ?? ['text'])))
  .sort((a, b) => (b.context_length ?? 0) - (a.context_length ?? 0))
console.log(`\nБесплатных моделей: ${free.length}`)
console.log(free.slice(0, 15).map((m) => `  ${m.id} (контекст ${m.context_length})`).join('\n'))

// 3. Пробуем ответить JSON-командой, как требует агент
const prompt =
  'Reply with exactly ONE JSON object and nothing else, no markdown: {"action":"set_target","minecraft":"1.21.1","loader":"fabric"}'
let ok = 0
for (const m of free.slice(0, 8)) {
  try {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: H,
      body: JSON.stringify({ model: m.id, messages: [{ role: 'user', content: prompt }], max_tokens: 200, temperature: 0.2 })
    })
    const text = await r.text()
    let reply = ''
    try { reply = JSON.parse(text).choices?.[0]?.message?.content ?? '' } catch {}
    const json = /\{[\s\S]*\}/.test(reply)
    console.log(`\n=== ${m.id}: HTTP ${r.status}${r.ok ? (json ? ' | JSON: да' : ' | JSON: нет') : ''}`)
    console.log((r.ok ? reply : text).slice(0, 300))
    if (r.ok && json) ok++
  } catch (e) {
    console.log(`\n=== ${m.id}: сетевая ошибка: ${e.message}`)
  }
}
console.log(`\nИтого моделей, ответивших JSON-ом: ${ok}`)
