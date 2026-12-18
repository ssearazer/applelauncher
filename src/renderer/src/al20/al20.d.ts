export const SPLASH_END: number
export function splashSound(): () => void
export function playSplash(host: HTMLElement, opts?: { en?: boolean }): () => void
interface EndButton { label: string; href?: string; onClick?: () => void; keep?: boolean }
export function playTour(host: HTMLElement, opts?: { en?: boolean; sound?: boolean; end?: { text: string; primary?: EndButton; secondary?: EndButton }; onClose?: () => void }): () => void
export function playAll(opts?: { en?: boolean; sound?: boolean; end?: { text: string; primary?: EndButton; secondary?: EndButton }; onClose?: () => void }): void
