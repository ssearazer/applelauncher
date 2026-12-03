import {
  Anvil, Axe, Bomb, Bug, Castle, Cloud, Cog, Compass, Cpu, Crown, Fish, Flame, Gem, Ghost, Hammer, Heart, Leaf, Map, Moon, Mountain, Music,
  PawPrint, Pickaxe, Rocket, Shield, Skull, Sun, Sword, Swords, TreePine, Users, WandSparkles, Wheat, Zap, Car, Boxes, type LucideIcon
} from 'lucide-react'
import type { PackIcon } from '../../shared/types'

/** The pictures a profile can wear. 'block' is drawn by components/Block.tsx on the home screen and as a cube elsewhere. */
export const PACK_GLYPH: Record<PackIcon, LucideIcon> = {
  block: Boxes, sword: Sword, swords: Swords, shield: Shield, pickaxe: Pickaxe, axe: Axe, hammer: Hammer, anvil: Anvil,
  zap: Zap, cpu: Cpu, cog: Cog, flame: Flame, leaf: Leaf, tree: TreePine, wheat: Wheat, paw: PawPrint, fish: Fish,
  skull: Skull, ghost: Ghost, crown: Crown, castle: Castle, gem: Gem, wand: WandSparkles, rocket: Rocket, car: Car,
  compass: Compass, map: Map, mountain: Mountain, sun: Sun, moon: Moon, cloud: Cloud, heart: Heart, users: Users,
  music: Music, bomb: Bomb, bug: Bug
}
