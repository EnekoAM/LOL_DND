import type { CombatBonus, CombatParticipant } from '../../data/combat';

/**
 * Quemaduras (reglas \u00abQuemadura\u00bb, Inflamar): bonus buff en el QUEMADO, source burn:<efecto>:<portador>|<tipo>,
 * amount = da\u00f1o por tramo, turns = tramos que quedan. Al empezar el turno del quemado se hace un tramo (con el portador
 * como atacante) y baja 1 (tickCombatTrackers); a 0 se quita. Reaplicar el mismo efecto del mismo portador renueva (no se acumula).
 */
export const BURN_PREFIX = 'burn:';
/** Venenos (reglas «Veneno»): mismo mecanismo que la quemadura, source poison:<efecto>:<portador>|<tipo>. */
export const POISON_PREFIX = 'poison:';
export type BurnType = 'physical' | 'magic' | 'true';
export type BurnTick = { label: string; amount: number; attackerId?: string; type: BurnType; left: number; poison?: boolean };

const WORD: Record<BurnType, string> = { physical: 'f\u00edsico', magic: 'm\u00e1gico', true: 'verdadero' };
export const burnWord = (type: BurnType): string => WORD[type];

export const burnSource = (base: string, attackerId: string, type: BurnType, poison = false): string => {
  const prefix = poison ? POISON_PREFIX : BURN_PREFIX;
  const tail = `:${attackerId}|${type}`;
  return `${prefix}${base.slice(0, Math.max(1, 80 - prefix.length - tail.length))}${tail}`;
};
/** Daño en el tiempo de reglas: quemadura o veneno. */
export const isBurn = (bonus: CombatBonus): boolean => bonus.stat === 'buff' && ((bonus.source ?? '').startsWith(BURN_PREFIX) || (bonus.source ?? '').startsWith(POISON_PREFIX));
export const isPoison = (bonus: CombatBonus): boolean => bonus.stat === 'buff' && (bonus.source ?? '').startsWith(POISON_PREFIX);
/** ¿Tiene algún veneno activo? (para condiciones «si está envenenado»). */
export const isPoisoned = (participant: Pick<CombatParticipant, 'bonuses'> | undefined): boolean =>
  (participant?.bonuses ?? []).some(bonus => isPoison(bonus) && (typeof bonus.turns !== 'number' || bonus.turns > 0));

export function parseBurn(bonus: CombatBonus): { attackerId?: string; type: BurnType } {
  const src = bonus.source ?? '';
  const rest = src.slice(src.startsWith(POISON_PREFIX) ? POISON_PREFIX.length : BURN_PREFIX.length);
  const bar = rest.lastIndexOf('|');
  const head = bar >= 0 ? rest.slice(0, bar) : rest;
  const raw = bar >= 0 ? rest.slice(bar + 1) : 'magic';
  const colon = head.lastIndexOf(':');
  const attackerId = colon >= 0 ? head.slice(colon + 1) : '';
  return { ...(attackerId ? { attackerId } : {}), type: raw === 'physical' || raw === 'true' ? raw : 'magic' };
}

/** Tramos que tocan al empezar el turno del quemado (de sus bonus ANTES de bajar turnos). */
export function burnTicks(before: CombatParticipant | undefined): BurnTick[] {
  return (before?.bonuses ?? [])
    .filter(bonus => isBurn(bonus) && typeof bonus.turns === 'number' && bonus.turns > 0 && bonus.amount > 0)
    .map(bonus => ({ label: bonus.label ?? (isPoison(bonus) ? 'Veneno' : 'Quemadura'), amount: bonus.amount, ...parseBurn(bonus), left: (bonus.turns as number) - 1, ...(isPoison(bonus) ? { poison: true } : {}) }));
}

/**
 * Da\u00f1o diferido (reglas \u00abDiferir da\u00f1o recibido\u00bb, Ignorar el dolor): bonus buff en el portador, source defer:<efecto>:<portador>,
 * amount = da\u00f1o guardado que queda, turns = tramos que quedan. Al empezar su turno recibe ceil(guardado / tramos) como
 * da\u00f1o verdadero (sin atacante) y se guarda el resto; cada golpe nuevo suma al guardado y vuelve a repartir.
 */
export const DEFER_PREFIX = 'defer:';
export const deferSource = (base: string, ownerId: string): string => `${DEFER_PREFIX}${base}:${ownerId}`.slice(0, 80);
export const isDeferred = (bonus: CombatBonus): boolean => bonus.stat === 'buff' && (bonus.source ?? '').startsWith(DEFER_PREFIX);
export type DeferTick = { label: string; amount: number; left: number };

/** Tramos del da\u00f1o diferido al empezar el turno (before: antes de bajar turnos; after: ya bajados). Devuelve los bonus con lo que queda. */
export function deferTicks(before: CombatParticipant | undefined, after: CombatParticipant | undefined): { ticks: DeferTick[]; bonuses?: CombatBonus[] } {
  const olds = (before?.bonuses ?? []).filter(bonus => isDeferred(bonus) && typeof bonus.turns === 'number' && bonus.turns > 0 && bonus.amount > 0);
  if (olds.length === 0 || !after) return { ticks: [] };
  const ticks: DeferTick[] = [];
  const left = new Map<string, number>();
  for (const old of olds) {
    const amount = Math.ceil(old.amount / (old.turns as number));
    const rest = Math.max(0, old.amount - amount);
    ticks.push({ label: old.label ?? 'Da\u00f1o diferido', amount, left: rest });
    left.set(old.id, rest);
  }
  const bonuses = (after.bonuses ?? [])
    .map(bonus => (left.has(bonus.id) ? { ...bonus, amount: left.get(bonus.id) as number } : bonus))
    .filter(bonus => !(left.has(bonus.id) && bonus.amount <= 0));
  return { ticks, bonuses };
}

/** Texto del chip: \u00abQuemadura Inflamar (de Ahri): 1 m\u00e1gico al empezar su turno \u00b7 1 t.\u00bb. */
export function burnText(bonus: CombatBonus): string {
  const { type } = parseBurn(bonus);
  return `${isPoison(bonus) ? 'Veneno' : 'Quemadura'} ${bonus.label ?? ''}: ${bonus.amount} ${WORD[type]} al empezar su turno${typeof bonus.turns === 'number' ? ` \u00b7 ${bonus.turns} t.` : ''}`;
}
