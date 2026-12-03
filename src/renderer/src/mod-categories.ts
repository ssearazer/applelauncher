/** Names of Modrinth's category tags; CurseForge categories come with their own (English) names. */
const LABELS: Record<string, { ru: string; en: string }> = {
  'adventure': { ru: 'Приключения', en: 'Adventure' },
  'cursed': { ru: 'Странное', en: 'Cursed' },
  'decoration': { ru: 'Декор', en: 'Decoration' },
  'economy': { ru: 'Экономика', en: 'Economy' },
  'equipment': { ru: 'Снаряжение', en: 'Equipment' },
  'food': { ru: 'Еда', en: 'Food' },
  'game-mechanics': { ru: 'Механики', en: 'Game mechanics' },
  'library': { ru: 'Библиотеки', en: 'Library' },
  'magic': { ru: 'Магия', en: 'Magic' },
  'management': { ru: 'Управление', en: 'Management' },
  'minigame': { ru: 'Мини-игры', en: 'Minigame' },
  'mobs': { ru: 'Мобы', en: 'Mobs' },
  'optimization': { ru: 'Оптимизация', en: 'Optimization' },
  'social': { ru: 'Социальное', en: 'Social' },
  'storage': { ru: 'Хранение', en: 'Storage' },
  'technology': { ru: 'Технологии', en: 'Technology' },
  'transportation': { ru: 'Транспорт', en: 'Transportation' },
  'utility': { ru: 'Утилиты', en: 'Utility' },
  'worldgen': { ru: 'Генерация мира', en: 'World generation' },
  'challenging': { ru: 'Сложные', en: 'Challenging' },
  'combat': { ru: 'Бои', en: 'Combat' },
  'kitchen-sink': { ru: 'Всё сразу', en: 'Kitchen sink' },
  'lightweight': { ru: 'Лёгкие', en: 'Lightweight' },
  'multiplayer': { ru: 'Мультиплеер', en: 'Multiplayer' },
  'quests': { ru: 'Квесты', en: 'Quests' },
}

const pretty = (id: string) => id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())

export function categoryLabel(c: { id: string; label?: string }, lang: string): string {
  return c.label ?? LABELS[c.id]?.[lang === 'en' ? 'en' : 'ru'] ?? pretty(c.id)
}
