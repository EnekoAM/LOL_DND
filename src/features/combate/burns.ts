import type { CombatBonus, CombatParticipant } from '../../data/combat';

/**
 * Quemaduras (reglas \u00abQuemadura\u00bb, Inflamar): bonus buff en el QUEMADO, source burn:<efecto>:<portador>|<tipo>,
 * amount = da\u00f1o por tramo, turns = tramos que quedan. Al empezar el turno del quemado se hace un tramo (con el portador
 * como atacante) y baja 1 (tickCombatTrackers); a 0 se quita. Reaplicar el mismo efecto del mismo portador renueva (no se acumula).
 */
export const BURN_PREFIX = 'burn:';
export type BurnType = 'physical' | 'magic' | 'true';
export type BurnTick = { label: string; amount: number; attackerId?: string; type: BurnType; left: number };

const WORD: Record<BurnType, string> = { physical: 'f\u00edsico', magic: 'm\u00e1gico', true: 'verdadero' };
export const burnWord = (type: BurnType): string => WORD[type];

export const burnSource = (base: string, attackerId: string, type: BurnType): string => {
  const tail = `:${attackerId}|${type}`;
  return `${BURN_PREFIX}${base.slice(0, Math.max(1, 80 - BURN_PREFIX.length - tail.length))}${tail}`;
};
export const isBurn = (bonus: CombatBonus): boolean => bonus.stat === 'buff' && (bonus.source ?? '').startsWith(BURN_PREFIX);

export function parseBurn(bonus: CombatBonus): { attackerId?: string; type: BurnType } {
  const rest = (bonus.source ?? '').slice(BURN_PREFIX.length);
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
    .map(bonus => ({ label: bonus.label ?? 'Quemadura', amount: bonus.amount, ...parseBurn(bonus), left: (bonus.turns as number) - 1 }));
}

/** Texto del chip: \u00abQuemadura Inflamar (de Ahri): 1 m\u00e1gico al empezar su turno \u00b7 1 t.\u00bb. */
export function burnText(bonus: CombatBonus): string {
  const { type } = parseBurn(bonus);
  return `Quemadura ${bonus.label ?? ''}: ${bonus.amount} ${WORD[type]} al empezar su turno${typeof bonus.turns === 'number' ? ` \u00b7 ${bonus.turns} t.` : ''}`;
}
