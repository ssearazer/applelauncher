// Opening another player's profile or a forum topic from anywhere (search, friends, posts): the page picks it up.
let pendingUser: number | undefined
let pendingTopic: number | undefined

export function openUser(id: number) {
  pendingUser = id
  window.dispatchEvent(new Event('al-open-user'))
}
export const takeUser = () => { const v = pendingUser; pendingUser = undefined; return v }

export function openTopic(id: number) {
  pendingTopic = id
  window.dispatchEvent(new Event('al-open-topic'))
}
export const takeTopic = () => { const v = pendingTopic; pendingTopic = undefined; return v }

/** A picture made small enough for the site: centre-cropped to w×h, JPEG, quality lowered until it fits. */
export async function shrinkImage(file: File, w: number, h: number, max: number): Promise<string> {
  // animated avatars stay as they are (a supporter perk; the site checks the size and the code)
  if (file.type === 'image/gif') {
    if (file.size > max) throw new Error('too_big')
    return toBase64(new Uint8Array(await file.arrayBuffer()))
  }
  const img = await createImageBitmap(file)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const k = Math.max(w / img.width, h / img.height)
  const sw = w / k, sh = h / k
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, w, h)
  for (let q = 0.9; q >= 0.4; q -= 0.1) {
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q))
    if (blob && blob.size <= max) return toBase64(new Uint8Array(await blob.arrayBuffer()))
  }
  throw new Error('too_big')
}
function toBase64(b: Uint8Array) {
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}
