import type { Theme } from './themes'
import type { Season } from './types'

/**
 * «Тема по календарю» (supporters): the theme follows the date. New Year and Halloween get their own themes,
 * the rest of the year the season's theme; winter keeps the player's dark or light preference.
 */
export function calendarTheme(date: Date, dark: boolean): { theme: Theme; season: Season } {
  const m = date.getMonth() + 1
  const d = date.getDate()
  if ((m === 12 && d >= 20) || (m === 1 && d <= 10)) return { theme: 'newyear', season: 'winter' }
  if ((m === 10 && d >= 25) || (m === 11 && d <= 2)) return { theme: 'halloween', season: 'autumn' }
  if (m === 12 || m <= 2) return { theme: dark ? 'winter-night' : 'winter', season: 'winter' }
  if (m <= 5) return { theme: 'spring', season: 'spring' }
  if (m <= 8) return { theme: 'summer', season: 'summer' }
  return { theme: 'autumn', season: 'autumn' }
}
