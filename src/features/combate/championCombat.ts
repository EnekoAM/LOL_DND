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

/**
 * \u00abSin recibir da\u00f1o en N turnos (M de no campeones)\u00bb (Coraz\u00f3n de Warmog): marcas ocultas como la de combate con campeones.
 * Se renuevan a CHAMP_COMBAT_TURNS al recibir da\u00f1o (de un campe\u00f3n / player o sin atacante conocido; o de NPC / monstruos)
 * y bajan 1 al empezar cada turno del portador: turnos sin da\u00f1o = CHAMP_COMBAT_TURNS - turns. Sin marca = ninguno.
 */
export const DAMAGE_TAKEN_SOURCE = { champion: 'dmgtaken:champ', other: 'dmgtaken:other' } as const;
const HIDDEN_MARKERS: readonly string[] = [CHAMP_COMBAT_SOURCE, DAMAGE_TAKEN_SOURCE.champion, DAMAGE_TAKEN_SOURCE.other];
/** Marcas ocultas del combate (no se ense\u00f1an como bonus). */
export const isHiddenCombatMarker = (bonus: CombatBonus): boolean => HIDDEN_MARKERS.includes(bonus.source ?? '');

/** Turnos propios desde el \u00faltimo da\u00f1o recibido de campeones (o sin atacante) / de no campeones (Infinity = ninguno). */
export function turnsSinceDamageTaken(participant: Pick<CombatParticipant, 'bonuses'>): { champion: number; other: number } {
  const since = (source: string) => {
    const marker = (participant.bonuses ?? []).find(bonus => bonus.source === source);
    return !marker || typeof marker.turns !== 'number' ? Infinity : Math.max(0, CHAMP_COMBAT_TURNS - marker.turns);
  };
  return { champion: since(DAMAGE_TAKEN_SOURCE.champion), other: since(DAMAGE_TAKEN_SOURCE.other) };
}

/** \u00bfSe cumple \u00abSin recibir da\u00f1o en N turnos (M de no campeones)\u00bb? Sin M vale N para todo; sin dato = s\u00ed. */
export const noDamageOk = (rule: { noDamageTurns?: number; noDamageTurnsNonChampion?: number }, since: { champion: number; other: number } | undefined): boolean =>
  !rule.noDamageTurns || !since || (since.champion >= rule.noDamageTurns && since.other >= (rule.noDamageTurnsNonChampion ?? rule.noDamageTurns));

/** Bonus con la marca de da\u00f1o recibido renovada; null si ya estaba reci\u00e9n puesta. */
export function withDamageTakenMarker(bonuses: CombatBonus[] | undefined, fromChampion: boolean): CombatBonus[] | null {
  const list = bonuses ?? [];
  const source = fromChampion ? DAMAGE_TAKEN_SOURCE.champion : DAMAGE_TAKEN_SOURCE.other;
  const had = list.find(bonus => bonus.source === source);
  if (had && had.turns === CHAMP_COMBAT_TURNS) return null;
  return [...list.filter(bonus => bonus.source !== source), { id: had?.id ?? newId(), stat: 'buff', amount: 0, turns: CHAMP_COMBAT_TURNS, source, label: fromChampion ? 'Da\u00f1o recibido de campeones' : 'Da\u00f1o recibido de no campeones' }];
}

/** Al guardar los bonus de una acci\u00f3n (lista tomada antes): se quedan las marcas ocultas m\u00e1s recientes (las de ahora si la acci\u00f3n no las tra\u00eda). */
export function keepChampionCombatMarker(next: CombatBonus[], fresh: CombatBonus[]): CombatBonus[] {
  let out = next;
  for (const source of HIDDEN_MARKERS) {
    const now = fresh.find(bonus => bonus.source === source);
    if (!now) continue;
    const had = out.find(bonus => bonus.source === source);
    if (had && (had.turns ?? 0) >= (now.turns ?? 0)) continue;
    out = [...out.filter(bonus => bonus.source !== source), now];
  }
  return out;
}
