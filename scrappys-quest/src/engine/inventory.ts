import { BELT_ORDER, CONSUMABLES, GEAR_BY_ID } from '../content/items';
import { derive } from './character';
import { buyPrice, isConsumable, sellValue } from './items';
import type { Character, Item, Slot } from './types';

// Drinks and radios stack into their own belt slot; gear takes the first empty pocket.
export function addItem(c: Character, item: Item): boolean {
  if (isConsumable(item)) {
    const slot = beltSlot(item.base);
    if (slot < 0) return false;
    const max = CONSUMABLES[item.base]?.stack ?? 1;
    const held = c.belt[slot];
    const room = max - (held?.count ?? 0);
    if (room <= 0) return false;
    const moved = Math.min(room, item.count ?? 1);
    if (held) held.count = (held.count ?? 1) + moved;
    else c.belt[slot] = { ...item, count: moved };
    item.count = (item.count ?? 1) - moved;
    return (item.count ?? 0) <= 0;
  }
  const empty = c.inventory.indexOf(null);
  if (empty < 0) return false;
  c.inventory[empty] = item;
  return true;
}

// Whether all of this item fits: a drink or radio in its belt slot, gear in an empty pocket.
export function hasRoom(c: Character, item: Item): boolean {
  if (!isConsumable(item)) return c.inventory.includes(null);
  const slot = beltSlot(item.base);
  return slot >= 0 && (c.belt[slot]?.count ?? 0) + (item.count ?? 1) <= (CONSUMABLES[item.base]?.stack ?? 1);
}

export function beltSlot(base: string): number {
  return (BELT_ORDER as readonly string[]).indexOf(base);
}

// Older saves kept drinks in any belt slot and radios in the pockets: sort them into the fixed
// slots. Anything past a full stack stays in the pockets, where a click moves it over later.
export function sortBelt(c: Character) {
  const loose = [...c.belt, ...c.inventory].filter((it): it is Item => !!it && isConsumable(it));
  c.belt = BELT_ORDER.map(() => null);
  c.inventory = c.inventory.map((it) => (it && isConsumable(it) ? null : it));
  for (const it of loose) {
    if (addItem(c, it)) continue;
    const empty = c.inventory.indexOf(null);
    if (empty >= 0) c.inventory[empty] = it;
  }
}

// Moves a drink or radio from the pockets onto its belt slot, as much as fits.
export function beltFromInventory(c: Character, index: number): boolean {
  const item = c.inventory[index];
  if (!item || !isConsumable(item)) return false;
  const before = item.count ?? 1;
  const done = addItem(c, item);
  if (done) c.inventory[index] = null;
  return done || (item.count ?? 1) < before;
}

export function slotOf(item: Item): Slot | null {
  return GEAR_BY_ID[item.base]?.slot ?? null;
}

export function canWear(c: Character, item: Item): boolean {
  return slotOf(item) !== null && c.level >= item.level;
}

// Wears an item from the inventory, swapping out whatever was there.
export function equipFromInventory(c: Character, index: number): boolean {
  const item = c.inventory[index];
  if (!item || !canWear(c, item)) return false;
  const slot = slotOf(item) as Slot;
  c.inventory[index] = c.equipment[slot] ?? null;
  c.equipment[slot] = item;
  return true;
}

export function unequip(c: Character, slot: Slot): boolean {
  const item = c.equipment[slot];
  if (!item) return false;
  const empty = c.inventory.indexOf(null);
  if (empty < 0) return false;
  c.inventory[empty] = item;
  delete c.equipment[slot];
  return true;
}

export function moveBetween(from: (Item | null)[], index: number, to: (Item | null)[]): boolean {
  const item = from[index];
  if (!item) return false;
  const empty = to.indexOf(null);
  if (empty < 0) return false;
  to[empty] = item;
  from[index] = null;
  return true;
}

export function sell(c: Character, index: number): number {
  const item = c.inventory[index];
  if (!item) return 0;
  const value = sellValue(item);
  c.acorns += value;
  c.inventory[index] = null;
  return value;
}

export function buy(c: Character, item: Item, consumableBase?: string): boolean {
  const price = buyPrice(item);
  if (c.acorns < price) return false;
  const copy: Item = consumableBase ? { ...item, uid: c.nextUid++, count: 1 } : item;
  if (!addItem(c, copy)) return false;
  c.acorns -= price;
  return true;
}

// Uses one from a stack in the belt or inventory. Returns what was used.
export function useOne(list: (Item | null)[], index: number): Item | null {
  const item = list[index];
  if (!item) return null;
  item.count = (item.count ?? 1) - 1;
  if (item.count <= 0) list[index] = null;
  return item;
}

export function heroMaxes(c: Character) {
  const d = derive(c);
  return { maxPep: d.maxPep, maxHustle: d.maxHustle };
}

export function countOf(c: Character, base: string): number {
  return [...c.belt, ...c.inventory].reduce((n, it) => n + (it?.base === base ? (it.count ?? 1) : 0), 0);
}
