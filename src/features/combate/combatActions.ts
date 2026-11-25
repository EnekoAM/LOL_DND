import type { Champion } from '../../data/champions';
import type { CombatBonus, CombatParticipant } from '../../data/combat';
import type { Player } from '../../data/players';
import { championDamageContext } from '../calculos/championDamage';
import { playerTotalLine } from '../calculos/playerTotals';
import { numericStat } from './combatAbilityUse';
import type { StatLine } from '../calculos/statLine';
import { actionLimitsFromNpcStats, minAuraAbSpeFor, type AbilityLike } from '../../data/combatTraits';
import type { Npc } from '../../data/npcs';

export type ActionLimits = { attacks?: number; abilities?: number };

const positive = (value: unknown): number | undefined => {
  const n = numericStat(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined;
};

/**
 * Ataques / habilidades por turno = columnas Attacks / Abilities del TOTAL de la ficha
 * (tabla de rol al nivel + equipo + extra), igual que en Cálculos. NPCs/custom: sin dato.
 */
export function actionLimits(player: Player | null, champion: Champion | null, level: number, extra: StatLine[] = []): ActionLimits {
  if (player) {
    const total = playerTotalLine(player.sheet, player.equipamiento, level, extra);
    return { attacks: positive(total.atkSpe), abilities: positive(total.abSpe) };
  }
  if (champion) {
    const { stats } = championDamageContext(champion, extra);
    return { attacks: positive(stats.atkSpe), abilities: positive(stats.abSpe) };
  }
  return {};
}

/** Límites de un participante, incluyendo NPCs (atkSpe/abSpe de su ficha + bonus). */
export function actionLimitsFor(player: Player | null, champion: Champion | null, npc: (Pick<Npc, 'stats' | 'abilities'> & { abilities?: AbilityLike[] }) | null, level: number, extra: StatLine[] = [], auraBonuses?: { bonuses?: CombatBonus[] }): ActionLimits {
  if (player || champion) return actionLimits(player, champion, level, extra);
  if (npc) {
    const minAb = auraBonuses ? minAuraAbSpeFor({ bonuses: auraBonuses.bonuses }, npc.abilities ?? []) : undefined;
    return actionLimitsFromNpcStats(npc.stats, extra, minAb);
  }
  return {};
}

/** Lo que le queda este turno: guardado en el combate o, si no, el máximo. */
export function actionsLeft(participant: CombatParticipant, limits: ActionLimits): ActionLimits {
  return {
    attacks: participant.actionsLeft?.attacks ?? limits.attacks,
    abilities: participant.actionsLeft?.abilities ?? limits.abilities,
  };
}

/** Stat marcador: no es una columna de la ficha; sustituye el máximo de ataques del turno. */
export const FIXED_ATTACKS_STAT = 'fixedAttacks';

/** El mayor «número de ataques fijo» activo en los bonus. */
export function fixedAttacksOverride(bonuses: CombatBonus[] | undefined): number | undefined {
  let best: number | undefined;
  for (const bonus of bonuses ?? []) {
    if (bonus.stat !== FIXED_ATTACKS_STAT) continue;
    const value = Math.floor(bonus.amount);
    if (value > 0 && (best === undefined || value > best)) best = value;
  }
  return best;
}

/** Sustituye Attacks de la ficha mientras hay un override activo (no lo suma). */
export function withFixedAttacks(limits: ActionLimits, bonuses: CombatBonus[] | undefined): ActionLimits {
  const override = fixedAttacksOverride(bonuses);
  if (!override) return limits;
  return { ...limits, attacks: override };
}

/**
 * Conserva los ataques ya gastados este turno al cambiar el máximo
 * (p. ej. al encender o apagar un interruptor a mitad de turno).
 */
export function leftoverAfterAttackLimitChange(
  prevMax: number | undefined,
  prevLeft: number | undefined,
  nextMax: number | undefined,
): number | undefined {
  if (nextMax === undefined) return prevLeft;
  const spent = prevMax !== undefined && prevLeft !== undefined ? Math.max(0, prevMax - prevLeft) : 0;
  return Math.max(0, nextMax - spent);
}
