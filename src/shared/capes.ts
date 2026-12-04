/** Supporter capes: 64×32 Minecraft cape textures in renderer/src/assets/capes, the same ones as on applelauncher.site. */
export const CAPES = ['apple', 'aurora', 'sunset', 'ocean', 'gold', 'night'] as const
export type Cape = (typeof CAPES)[number]
export const isCape = (v: unknown): v is Cape => typeof v === 'string' && (CAPES as readonly string[]).includes(v)
