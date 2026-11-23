import { newId, type CombatBonus, type CombatParticipant } from '../../data/combat';
import { isEnemyOf } from '../../data/combatTraits';

/**
 * \u00abFuera de combate con campeones enemigos\u00bb (Haunt): marca oculta en los bonus del participante (buff, source champcombat).
 * Se renueva a CHAMP_COMBAT_TURNS cuando hace o recibe da\u00f1o, o aplica o recibe un control, de un campe\u00f3n / player enemigo.
 * Baja 1 al empezar cada turno suyo (como las duraciones): turnos fuera de combate = CHAMP_COMBAT_TURNS - turns.
 * Sin marca (inicio del combate o nunca) = fuera de combate. Se borra al empezar un combate (es un buff de combate).
 */
export const CHAMP_COMBAT_SOURCE = 'champcombat';
export const CHAMP_COMBAT_TURNS = 99;

export const isChampionCombatMarker = (bonus: CombatBonus): boolean => bonus.source === CHAMP_COMBAT_SOURCE;
const isChampionLike = (entry: Pick<CombatParticipant, 'kind'>): boolean => entry.kind === 'champion' || entry.kind === 'player';

/** Turnos propios desde su \u00faltimo combate con campeones enemigos (Infinity = ninguno en este combate). */
export function turnsOutOfChampionCombat(participant: Pick<CombatParticipant, 'bonuses'>): number {
  const marker = (participant.bonuses ?? []).find(isChampionCombatMarker);
  if (!marker || typeof marker.turns !== 'number') return Infinity;
  return Math.max(0, CHAMP_COMBAT_TURNS - marker.turns);
}

/** \u00bfSe cumple la condici\u00f3n \u00abFuera de combate con campeones enemigos durante X turnos\u00bb? (sin dato = s\u00ed). */
export const outOfCombatOk = (rule: { outOfCombatTurns?: number }, turnsOut: number | undefined): boolean =>
  !rule.outOfCombatTurns || turnsOut === undefined || turnsOut >= rule.outOfCombatTurns;

/** Bonus con la marca renovada; null si ya estaba reci\u00e9n puesta (no hace falta guardar). */
export function withChampionCombatMarker(bonuses: CombatBonus[] | undefined): CombatBonus[] | null {
  const list = bonuses ?? [];
  const had = list.find(isChampionCombatMarker);
  if (had && had.turns === CHAMP_COMBAT_TURNS) return null;
  return [...list.filter(bonus => !isChampionCombatMarker(bonus)), { id: had?.id ?? newId(), stat: 'buff', amount: 0, turns: CHAMP_COMBAT_TURNS, source: CHAMP_COMBAT_SOURCE, label: 'En combate con campeones' }];
}

/** Qui\u00e9nes entran en combate: a y los de bIds que son campeones / players enemigos suyos (vac\u00edo si a no es campe\u00f3n / player o no hay ninguno). */
export function championCombatPair(participants: CombatParticipant[], aId: string, bIds: string[]): string[] {
  const a = participants.find(entry => entry.id === aId);
  if (!a || !isChampionLike(a)) return [];
  const foes = [...new Set(bIds)].filter(id => { const b = participants.find(entry => entry.id === id); return !!b && isChampionLike(b) && isEnemyOf(a, b); });
  return foes.length ? [a.id, ...foes] : [];
}

/** Al guardar los bonus de una acci\u00f3n (lista tomada antes): se queda la marca m\u00e1s reciente (la de ahora si la acci\u00f3n no la tra\u00eda). */
export function keepChampionCombatMarker(next: CombatBonus[], fresh: CombatBonus[]): CombatBonus[] {
  const now = fresh.find(isChampionCombatMarker);
  if (!now) return next;
  const had = next.find(isChampionCombatMarker);
  if (had && (had.turns ?? 0) >= (now.turns ?? 0)) return next;
  return [...next.filter(bonus => !isChampionCombatMarker(bonus)), now];
}
