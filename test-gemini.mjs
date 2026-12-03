// Проверка ключа Gemini. Запуск:  node test-gemini.mjs ВАШ_КЛЮЧ   (или задайте GEMINI_API_KEY)
// Показывает, какие модели из ai-config.ts отвечают этому ключу.
const key = process.argv[2] || process.env.GEMINI_API_KEY
if (!key) {
  console.log('Использование: node test-gemini.mjs ВАШ_КЛЮЧ')
  process.exit(1)
}
const models = ['gemini-2.5-flash', 'gemini-2.5-flash-lite']
for (const model of models) {
  const t0 = Date.now()
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Reply with one JSON object: {"ok":true}' }] }],
        generationConfig: { maxOutputTokens: 50, responseMimeType: 'application/json', thinkingConfig: { thinkingBudget: 0 } }
      })
    })
    const body = await r.text()
    if (r.ok) console.log(`OK   ${model}  ${Date.now() - t0} мс  ${(JSON.parse(body).candidates?.[0]?.content?.parts?.[0]?.text ?? '').trim()}`)
    else console.log(`FAIL ${model}  HTTP ${r.status}  ${body.replace(/\s+/g, ' ').slice(0, 220)}`)
  } catch (e) {
    console.log(`FAIL ${model}  ${e.message}`)
  }
}
