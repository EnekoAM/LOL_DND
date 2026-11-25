import { isControlEffectName } from '../../data/combatTraits';
import { newId, type CombatEffect, type CombatParticipant } from '../../data/combat';
import type { ComboBreakerSettings } from '../../data/party';
import { isImmobilizingEffectName } from './itemCombatHooks';

/**
 * Ruptura de control (Combo Breaker), solo campeones y players. Números en el grupo (party.comboBreaker):
 * al empezar su turno se apunta si estaba inmovilizado; si lo estuvo en requiredTurns de sus últimos
 * windowTurns turnos, se limpia de todo CC y queda «Inmune a CC» immuneTurns turnos.
 * Tenacidad (rollTenacity): al empezar su turno, por cada CC activo 1d100; si sale ≤ tenacidad total %, se lo quita.
 */
export const COMBO_SOURCE_PREFIX = 'combo:';
export const COMBO_IMMUNE_NAME = 'Inmune a CC';
export const COMBO_HISTORY_MAX = 10;

/** ¿Es un control (CC)? Inmovilizaciones + ralentizar, silenciar, cegar, provocar, asustar, capturar... */
export function isCcEffectName(name: string): boolean {
  return isControlEffectName(name) || isImmobilizingEffectName(name);
}

/** Solo campeones y players (no NPC / monstruos). */
export function comboBreakerApplies(participant: CombatParticipant): boolean {
  return participant.kind === 'player' || participant.kind === 'champion';
}

/** Tiene activa la inmunidad a CC de la Ruptura. */
export function isCcImmune(participant: CombatParticipant | undefined): boolean {
  return !!participant && (participant.effects ?? []).some(effect => (effect.duration ?? 0) > 0 && (effect.source ?? '').startsWith(COMBO_SOURCE_PREFIX));
}

/** ¿Está ahora inmovilizado (estado de inmovilización activo, sin contar la propia inmunidad)? */
export function isImmobilizedNow(participant: CombatParticipant): boolean {
  return (participant.effects ?? []).some(effect => (effect.duration ?? 0) > 0 && !(effect.source ?? '').startsWith(COMBO_SOURCE_PREFIX) && isImmobilizingEffectName(effect.name ?? ''));
}

export type TenacityRoll = { effect: CombatEffect; roll: number; removed: boolean };

/**
 * Tenacidad en combate: por cada control activo (inmovilizar, silenciar, cegar, ralentizar...; no la inmunidad ni quemaduras)
 * se tira 1d100; si sale ≤ tenacidad (%), se le quita ese control. Con tenacidad 0 no se tira nada.
 */
export function rollTenacity(participant: CombatParticipant, tenacityPct: number, rng: () => number = Math.random): { participant: CombatParticipant; rolls: TenacityRoll[] } {
  const pct = Math.max(0, Math.min(100, Number.isFinite(tenacityPct) ? tenacityPct : 0));
  if (pct <= 0 || participant.defeated) return { participant, rolls: [] };
  const rolls: TenacityRoll[] = [];
  for (const effect of participant.effects ?? []) {
    if ((effect.duration ?? 0) <= 0 || (effect.source ?? '').startsWith(COMBO_SOURCE_PREFIX) || !isCcEffectName(effect.name ?? '')) continue;
    const roll = 1 + Math.floor(rng() * 100);
    rolls.push({ effect, roll, removed: roll <= pct });
  }
  if (!rolls.some(entry => entry.removed)) return { participant, rolls };
  const gone = new Set(rolls.filter(entry => entry.removed).map(entry => entry.effect.id));
  return { participant: { ...participant, effects: participant.effects.filter(effect => !gone.has(effect.id)) }, rolls };
}

/** Quita el historial (al morir). */
export function withoutComboBreaker(participant: CombatParticipant): CombatParticipant {
  if (!participant.comboBreaker) return participant;
  const { comboBreaker: _drop, ...rest } = participant;
  return rest;
}

export type ComboBreakerTrigger = {
  /** Controles quitados. */
  removed: string[];
  /** Turnos inmovilizado en la ventana. */
  hits: number;
  window: number;
  immuneTurns: number;
};

/**
 * Al empezar el turno de participant: before = como estaba antes de bajar duraciones, after = ya con las duraciones bajadas.
 * Devuelve el participante con el historial al día y, si salta la Ruptura, ya limpio de CC y con la inmunidad puesta.
 */
export function comboBreakerStep(
  before: CombatParticipant,
  after: CombatParticipant,
  settings: ComboBreakerSettings,
): { participant: CombatParticipant; trigger?: ComboBreakerTrigger } {
  if (!comboBreakerApplies(before) || before.defeated) return { participant: after };
  const window = Math.max(1, Math.min(COMBO_HISTORY_MAX, settings.windowTurns));
  const required = Math.max(1, Math.min(window, settings.requiredTurns));
  const immune = isCcImmune(before);
  const bit = !immune && isImmobilizedNow(before) ? 1 : 0;
  const history = [...(before.comboBreaker?.history ?? []), bit].slice(-window);
  const hits = history.reduce((sum, value) => sum + value, 0);
  if (immune || hits < required) return { participant: { ...after, comboBreaker: { history } } };
  const removed: string[] = [];
  const kept: CombatEffect[] = [];
  for (const effect of after.effects ?? []) {
    if ((effect.source ?? '').startsWith(COMBO_SOURCE_PREFIX)) continue;
    if (isCcEffectName(effect.name ?? '')) removed.push(effect.name);
    else kept.push(effect);
  }
  const immuneTurns = Math.max(0, Math.min(10, Math.trunc(settings.immuneTurns)));
  const effects = immuneTurns > 0
    ? [...kept, { id: newId(), name: COMBO_IMMUNE_NAME, duration: immuneTurns, source: `${COMBO_SOURCE_PREFIX}${before.id}` }]
    : kept;
  return {
    participant: { ...after, effects, comboBreaker: { history: [] } },
    trigger: { removed, hits, window, immuneTurns },
  };
}
