import { logCombat } from './combatConsole';
import { noDamageOk, outOfCombatOk } from './championCombat';
import type { CombatBonus, CombatParticipant, SourcedEffectInput } from '../../data/combat';
import { participantChampion } from '../../data/combatSheet';
import { PLAYERS } from '../../data/players';
import type { NamedEffectData } from '../../data/namedEffectDescriptions';
import { equippedItems } from './combatBonuses';
import { abilityBreakSource, rankValue } from '../../data/abilityMechanics';
import { activeNamedEffects, combatExtraLines, effectCounterMax, fireEffectRules, minScalingCheck, participantContext, selfHpOk, SHIELD_CUT_PREFIX, VULNERABLE_PREFIX, poolAmount, rangedFactor, rangedNote, ruleAmount, type EffectCallbacks, type EffectContext, type EffectTriggerName } from './effectRules';
import type { ResultChip } from './combatResult';
import { participantAbilities } from './abilityRules';
import { participantHp, type TargetDamage } from './combatHp';
import type { Item } from '../../data/items';
import { newBonusId } from './combatBonuses';
import { ruleMatchesRange, type EffectRule } from '../../data/effectBonus';
import { isMelee, parseLinkSource } from './effectRules';

/** Ítems equipados del participante (player, campeón o ficha). */
export function participantItems(participant: CombatParticipant): Item[] {
  if (participant.kind === 'player') {
    const player = PLAYERS.find(entry => entry.name === (participant.sourceId ?? participant.name));
    return equippedItems(player?.equipamiento);
  }
  const champion = participantChampion(participant);
  if (champion?.equipamiento?.length) return equippedItems(champion.equipamiento);
  const sheet = (participant as CombatParticipant & { sheet?: { equipamiento?: string[] } }).sheet;
  return equippedItems(sheet?.equipamiento);
}

const fold = (value: string): string => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const IMMOBILIZE_KEYS = [
  'aturdimiento', 'lanzado al aire', 'lanzado por los aires', 'levantado', 'enraizamiento',
  'encantado', 'encanto', 'miedo', 'provocacion', 'supresion',
  'stun', 'root', 'charm', 'fear', 'taunt', 'suppression', 'airborne', 'knock up', 'knockup',
  'inmovilizacion', 'inmovilizado', 'inmovil',
];

/** Inmovilizaciones del LoL (aturdir, enraizar, lanzar / empujar, suprimir, dormir, encantar, asustar, provocar, estasis); no ralentizar / silenciar / cegar. */
const IMMOBILIZE_EXTRA = ['aturdid', 'enraizad', 'suprimid', 'dormid', 'sueno', 'sleep', 'asustad', 'aterrad', 'huida', 'flee', 'provocad', 'encantad', 'derribad', 'lanzad', 'empujad', 'empuje', 'suspendid', 'suspension', 'estasis', 'stasis', 'berserk', 'snare', 'knockback'];
export function isImmobilizingEffectName(name: string): boolean {
  const folded = fold(name);
  if (folded.includes('ralent') || folded.includes('slow')) return false;
  return IMMOBILIZE_KEYS.some(key => folded.includes(key)) || IMMOBILIZE_EXTRA.some(key => folded.includes(key));
}

/**
 * % de Vulnerable del objetivo (estados de reglas «Vulnerable» activos; distintos efectos se suman, el mismo se renueva).
 * Los que llevan tipos (source vuln:<efecto>|magic) solo cuentan con un golpe de esos tipos (Deshacer: m\u00e1gico).
 */
export function vulnerablePct(participant: CombatParticipant, damageType?: string, attackerId?: string): number {
  let total = 0;
  for (const effect of participant.effects ?? []) {
    const source = effect.source ?? '';
    if ((effect.duration ?? 0) <= 0 || !source.startsWith(VULNERABLE_PREFIX)) continue;
    const bar = source.lastIndexOf('|');
    // \u00abSolo de quien lo aplica\u00bb (vuln:<efecto>@<portador>): solo cuenta con el da\u00f1o de ese portador.
    const at = source.indexOf('@');
    if (at >= 0 && source.slice(at + 1, bar > at ? bar : source.length) !== attackerId) continue;
    if (bar >= 0 && !(damageType && source.slice(bar + 1).split(',').includes(damageType))) continue;
    if (typeof effect.value === 'number' && Number.isFinite(effect.value) && effect.value > 0) total += effect.value;
  }
  return Math.min(500, total);
}

/** El objetivo está inmovilizado (CC que impide moverse) o marcado por Mandato. */
export function isImmobilized(participant: CombatParticipant): boolean {
  for (const effect of participant.effects ?? []) {
    if ((effect.duration ?? 0) <= 0) continue;
    const name = fold(effect.name ?? '');
    if (name.includes('mandato')) return true;
    if (IMMOBILIZE_KEYS.some(key => name === key || name.includes(key))) return true;
  }
  return false;
}

/** % de reducción de curación si el objetivo tiene Heridas graves (el valor del efecto, o 40 % si no hay). */
/** \u00bfEstado de \u00abReducci\u00f3n de escudos recibidos\u00bb? (shieldcut:...) */
export const isShieldCutSource = (source: string | undefined): boolean => (source ?? '').startsWith(SHIELD_CUT_PREFIX);
/** % que se quita a los escudos que recibe (estados shieldcut activos): el mayor, no se suman (varios portadores). */
export function shieldCutPct(participant: CombatParticipant): number {
  let best = 0;
  for (const effect of participant.effects ?? []) {
    if (!isShieldCutSource(effect.source) || !((effect.duration ?? 0) > 0)) continue;
    const value = typeof effect.value === 'number' && Number.isFinite(effect.value) ? effect.value : 0;
    best = Math.max(best, Math.min(99, value));
  }
  return best;
}

export function grievousCutPct(participant: CombatParticipant): number {
  for (const effect of participant.effects ?? []) {
    if (fold(effect.name ?? '').includes('heridas graves')) {
      const value = typeof effect.value === 'number' && Number.isFinite(effect.value) ? effect.value : 40;
      return Math.max(0, Math.min(100, value));
    }
  }
  for (const bonus of participant.bonuses ?? []) {
    if (fold(bonus.label ?? '').includes('heridas graves')) {
      const value = typeof bonus.amount === 'number' && bonus.amount > 0 && bonus.amount <= 100 ? bonus.amount : 40;
      return Math.max(0, Math.min(100, value));
    }
  }
  return 0;
}

/**
 * Reglas de v\u00ednculo de los portadores que han vinculado a este participante (Sacrificio): \u00abRedirige\u00bb (con tipo de da\u00f1o, y
 * \u00ab% de vida por encima de\u00bb del portador) o \u00abCura\u00bb. Portadores vivos; vinculo activo (estado link:<efecto>@<portador>).
 */
export type LinkPlan = { bearer: CombatParticipant; pct: number; name: string; base: string; championTargetsOnly: boolean; /** \u00abPregunta antes de aplicar\u00bb (Sacrificio: \u00bfentra en el portador? tirada a mano). */ confirmPrompt?: string };
export function linkPlans(linked: CombatParticipant, participants: CombatParticipant[], data: NamedEffectData, kind: 'link-redirect' | 'link-heal', damageType?: 'physical' | 'magic' | 'true'): LinkPlan[] {
  const out: LinkPlan[] = [];
  for (const fx of linked.effects ?? []) {
    if (!(fx.duration > 0)) continue;
    const link = parseLinkSource(fx.source);
    if (!link || link.bearerId === linked.id) continue;
    const bearer = participants.find(p => p.id === link.bearerId);
    if (!bearer || bearer.defeated) continue;
    const hp = participantHp(bearer);
    if (hp && hp.current <= 0) continue;
    for (const effect of activeNamedEffects(participantItems(bearer), data)) {
      for (const rule of effect.config.rules) {
        if (rule.kind !== kind) continue;
        if (rule.linkEffect && rule.linkEffect !== link.base) continue;
        if (kind === 'link-redirect') {
          if (!damageType) continue;
          if (rule.damageTypes?.length ? !rule.damageTypes.includes(damageType) : damageType === 'true') continue;
          if (rule.hpAbovePct != null && hp && typeof hp.max === 'number' && hp.max > 0 && !((hp.current / hp.max) * 100 > rule.hpAbovePct)) continue;
        }
        const pct = Math.max(0, Math.min(100, typeof rule.flat === 'number' ? rule.flat : 0));
        if (!pct) continue;
        out.push({ bearer, pct, name: effect.name, base: link.base, championTargetsOnly: rule.championTargetsOnly === true, ...(rule.confirmPrompt ? { confirmPrompt: rule.confirmPrompt } : {}) });
      }
    }
  }
  return out;
}

/**
 * \u00abDiferir da\u00f1o recibido\u00bb (Ignorar el dolor): % del golpe (tras mitigaciones) que se guarda para recibirlo como da\u00f1o verdadero
 * en turnos. Tipos: los de la regla (vac\u00edo = f\u00edsico y m\u00e1gico). Varios efectos: el mayor (no se suman). null = nada.
 */
export function incomingDeferPlan(participant: CombatParticipant, data: NamedEffectData, level: number, damageType: 'physical' | 'magic' | 'true'): { pct: number; turns: number; base: string; name: string } | null {
  let best: { pct: number; turns: number; base: string; name: string } | null = null;
  let melee: boolean | undefined;
  for (const effect of activeNamedEffects(participantItems(participant), data)) {
    for (const rule of effect.config.rules) {
      if (rule.kind !== 'defer-damage') continue;
      if (rule.damageTypes?.length ? !rule.damageTypes.includes(damageType) : damageType === 'true') continue;
      melee ??= isMelee(participant, level);
      if (!ruleMatchesRange(rule, melee)) continue;
      const pct = Math.max(0, Math.min(100, typeof rule.flat === 'number' ? rule.flat : 0));
      if (!pct) continue;
      const turns = Math.max(1, Math.min(99, Math.round(rule.duration && rule.duration > 0 ? rule.duration : 2)));
      if (!best || pct > best.pct) best = { pct, turns, base: effect.base, name: effect.name };
    }
  }
  return best;
}

/** Suma la reducción de daño de las reglas de los ítems (plating: 10% de AA, etc.). */
export function incomingDamageReductionPct(participant: CombatParticipant, data: NamedEffectData, vs: 'aa' | 'all'): number {
  let total = 0;
  for (const effect of activeNamedEffects(participantItems(participant), data)) {
    for (const rule of effect.config.rules) {
      if (rule.kind !== 'damage-reduction') continue;
      const against = rule.vs ?? 'all';
      if (against !== 'all' && against !== vs) continue;
      const amount = typeof rule.flat === 'number' ? rule.flat : 0;
      if (amount) total += amount;
    }
  }
  return Math.max(0, Math.min(100, total));
}

/**
 * Resiliencia: \u00abReducci\u00f3n de da\u00f1o\u00bb solo de golpes cr\u00edticos recibidos (\u00edtems y habilidades del que recibe). Reduce el golpe
 * cr\u00edtico entero (como en el LoL). Varias fuentes: multiplicativas (30% y 20% \u2192 \u00d7 0,7 \u00d7 0,8 = 44% menos); una por efecto.
 */
export function incomingCritReduction(participant: CombatParticipant, data: NamedEffectData, level: number): { pct: number; factor: number; names: string[] } {
  const effects = [...activeNamedEffects(participantItems(participant), data), ...(participantContext(participant, level)?.abilityEffects ?? [])];
  let factor = 1;
  const names: string[] = [];
  const seen = new Set<string>();
  for (const effect of effects) {
    if (seen.has(effect.base)) continue;
    for (const rule of effect.config.rules) {
      if (rule.kind !== 'damage-reduction' || rule.vs !== 'crit') continue;
      const pct = Math.max(0, Math.min(100, typeof rule.flat === 'number' ? rule.flat : 0));
      if (!pct) continue;
      seen.add(effect.base);
      factor *= 1 - pct / 100;
      names.push(`${effect.name} ${pct}%`);
      break;
    }
  }
  return { pct: Math.round((1 - factor) * 10000) / 100, factor, names };
}

/** % de daño extra (Mandato) si el objetivo está inmovilizado o marcado. */
export function itemDamageAmpPct(target: CombatParticipant, data: NamedEffectData, attacker?: CombatParticipant): number {
  if (!isImmobilized(target)) return 0;
  let amp = 0;
  if (attacker) {
    for (const effect of activeNamedEffects(participantItems(attacker), data)) {
      for (const rule of effect.config.rules) {
        if (rule.damageAmpPct) amp = Math.max(amp, rule.damageAmpPct);
      }
    }
  }
  if (!amp) {
    for (const effect of target.effects ?? []) {
      if ((effect.duration ?? 0) > 0 && fold(effect.name ?? '').includes('mandato')) {
        const value = typeof effect.value === 'number' && Number.isFinite(effect.value) ? effect.value : 7;
        amp = Math.max(amp, value);
      }
    }
  }
  return amp;
}

/** El atacante tiene Llamasombría (crít. de daño mágico/verdadero a esta potencia bajo el umbral de vida). */
export function cinderbloomCrit(
  attacker: CombatParticipant | undefined,
  target: CombatParticipant,
  data: NamedEffectData,
  damageType: 'physical' | 'magic' | 'true' | undefined,
  critical: boolean,
  critMult: number,
): { apply: boolean; potency: number; factor: number; threshold: number } {
  const none = { apply: false, potency: 0, factor: 1, threshold: 40 };
  if (!critical || !attacker || (damageType !== 'magic' && damageType !== 'true')) return none;
  let potency = 0;
  let threshold = 40;
  for (const effect of activeNamedEffects(participantItems(attacker), data)) {
    for (const rule of effect.config.rules) {
      if (rule.critPotencyPct) {
        potency = Math.max(potency, rule.critPotencyPct);
        if (rule.targetHpBelowPct != null) threshold = rule.targetHpBelowPct;
      }
    }
  }
  if (!potency) return none;
  const hp = participantHp(target);
  const pct = hp && hp.max ? (hp.current / hp.max) * 100 : 100;
  const marked = (target.effects ?? []).some(effect => (effect.duration ?? 0) > 0 && fold(effect.name ?? '').includes('llamasombria'));
  if (pct > threshold && !marked) return { ...none, potency, threshold };
  return { apply: true, potency, factor: 1 + (Math.max(1, critMult) - 1) * (potency / 100), threshold };
}

/**
 * Reglas «Amplifica el daño» del atacante que valen para este golpe (Llamasombría): tipo de daño marcado y vida del
 * objetivo ANTES del golpe por debajo del umbral. Una por efecto con nombre (pasiva única). pct = % extra.
 */
export function damageAmpRules(
  attacker: CombatParticipant,
  target: CombatParticipant,
  data: NamedEffectData,
  damageType: 'physical' | 'magic' | 'true',
  level: number,
  /** Origen del golpe (\u00abSolo da\u00f1o de\u00bb): habilidad, AA o ninguno (objetos / reglas). */
  source?: 'ability' | 'attack',
): { name: string; pct: number; why: string; stacked?: boolean }[] {
  const context = participantContext(attacker, level);
  const effects = [...activeNamedEffects(participantItems(attacker), data), ...(context?.abilityEffects ?? [])];
  const hp = participantHp(target);
  const hpPct = hp && typeof hp.max === 'number' && hp.max > 0 ? (hp.current / hp.max) * 100 : 100;
  const out: { name: string; pct: number; why: string; stacked?: boolean }[] = [];
  const seen = new Set<string>();
  for (const effect of effects) {
    if (seen.has(effect.base)) continue;
    for (const [index, rule] of effect.config.rules.entries()) {
      if (rule.kind !== 'damage-amp') continue;
      if (rule.ampSource && rule.ampSource !== source) continue;
      if (rule.damageTypes?.length && !rule.damageTypes.includes(damageType)) continue;
      if (rule.targetHpBelowPct != null && !(hpPct < rule.targetHpBelowPct)) continue;
      if (rule.championTargetsOnly && target.kind !== 'champion' && target.kind !== 'player') continue;
      if (!outOfCombatOk(rule, context?.ctx.outOfCombatTurns)) continue;
      if (!noDamageOk(rule, context?.ctx.damageTakenTurns)) continue;
      if (context && !minScalingCheck(rule, context.ctx).ok) continue;
      if (!selfHpOk(rule, context?.ctx)) continue;
      // Vida adicional del objetivo (Recuerdos de lord Dominik): +1% cada X (hacia abajo), hasta el tope.
      if (rule.ampPerTargetBonusHp && rule.ampPerTargetBonusHp > 0) {
        const bonusHp = Math.max(0, Number(participantContext(target, level)?.ctx.stats.bonus?.hp ?? 0) || 0);
        const steps = Math.floor(bonusHp / rule.ampPerTargetBonusHp + 1e-9);
        const pct = rule.ampMaxPct ? Math.min(rule.ampMaxPct, steps) : steps;
        if (!(pct > 0)) continue;
        seen.add(effect.base);
        out.push({ name: effect.name, pct, why: `vida adicional ${Math.round(bonusHp * 100) / 100}${rule.ampMaxPct && steps >= rule.ampMaxPct ? `, m\u00e1x. ${rule.ampMaxPct}%` : ''}`, stacked: true });
        break;
      }
      // Con disparador: cargas del portador (bonus fx:<efecto>:<regla>, amount = % por carga).
      if (rule.trigger !== 'always') {
        const marker = (attacker.bonuses ?? []).find(bonus => bonus.source === `fx:${effect.base}:${index}`);
        const stacks = marker && (marker.turns === undefined || marker.turns > 0) ? Math.max(0, marker.stacks ?? 1) : 0;
        const per = Number(marker?.amount ?? 0);
        if (!(stacks > 0) || !(per > 0)) continue;
        seen.add(effect.base);
        out.push({ name: effect.name, pct: Math.round(per * stacks * 100) / 100, why: `${stacks} carga${stacks === 1 ? '' : 's'} \u00d7 ${per}%`, stacked: true });
        break;
      }
      // \u00abSiempre\u00bb con contador del efecto (Corrupci\u00f3n del Vac\u00edo): \u00abRequiere el m\u00e1ximo de otra regla\u00bb = contador lleno;
      // \u00abEscala con el contador\u00bb = % \u00d7 contador / m\u00e1ximo (a 0 no se aplica).
      let ampCtx = context?.ctx;
      let counterWhy = '';
      if (context && (rule.counterScale || rule.requiresMaxStacks) && effect.config.rules.some(other => other.kind === 'effect-counter')) {
        const count = Math.max(0, context.ctx.effectCounters?.[effect.base] ?? 0);
        const max = effectCounterMax(effect, context.ctx.level);
        if (rule.requiresMaxStacks && count < max) continue;
        if (rule.counterScale && !(count > 0)) continue;
        ampCtx = { ...context.ctx, effectCounter: count, effectCounterMax: max };
        counterWhy = `${Math.round(count * 100) / 100}/${Math.round(max * 100) / 100} cargas`;
      }
      const pct = ampCtx ? Math.round(ruleAmount(rule, ampCtx) * 100) / 100 : (rule.flat ?? 0);
      if (!(pct > 0)) continue;
      seen.add(effect.base);
      if (counterWhy) {
        out.push({ name: effect.name, pct, why: counterWhy, stacked: true });
        break;
      }
      const selfPct = Math.round(context?.ctx.hpPct ?? 100);
      const selfWhy = rule.hpAbovePct != null ? `tu vida ${selfPct}% > ${rule.hpAbovePct}%` : rule.hpBelowPct != null ? `tu vida ${selfPct}% < ${rule.hpBelowPct}%` : '';
      out.push({ name: effect.name, pct, why: rule.targetHpBelowPct != null ? `vida ${Math.round(hpPct)}% < ${rule.targetHpBelowPct}%` : selfWhy || 'siempre' });
      break;
    }
  }
  return out;
}

export function hasCinderbloom(participant: CombatParticipant, data: NamedEffectData): boolean {
  return activeNamedEffects(participantItems(participant), data).some(effect => effect.config.rules.some(rule => !!rule.critPotencyPct));
}

export type ReactiveHooks = {
  level: number;
  effectData: NamedEffectData;
  callbacks: EffectCallbacks;
  participants: CombatParticipant[];
};

/** Dispara reglas reactivas (al recibir daño, vida baja, cada turno, al recibir un AA) del portador. */
export async function fireReactiveItemEffects(
  trigger: Extract<EffectTriggerName, 'on-champion-combat' | 'each-turn' | 'hp-below' | 'on-damage-taken' | 'on-attacked' | 'on-ultimate-use' | 'on-enemy-ultimate-use' | 'combat-start' | 'combat-entry' | 'when-ready' | 'on-survived-hit' | 'on-death' | 'on-ally-heal-shield'>,
  bearer: CombatParticipant,
  hooks: ReactiveHooks,
  targetIds: string[] = [],
  incomingDamage = 0,
  /** Tipo y autor del da\u00f1o recibido (\u00abSolo da\u00f1o recibido de...\u00bb). */
  incoming?: { type?: 'physical' | 'magic' | 'true'; fromId?: string },
  /** Datos extra del disparo (\u00abAl curar o escudar a un aliado\u00bb: cura / escudo dado). */
  extraCtx?: Partial<EffectContext>,
): Promise<CombatBonus[] | undefined> {
  const items = participantItems(bearer);
  const baseCtx = participantContext(bearer, hooks.level);
  const itemEffects = activeNamedEffects(items, hooks.effectData);
  const effects = [...itemEffects, ...(baseCtx?.abilityEffects ?? [])].filter(effect => effect.config.rules.some(rule => rule.trigger === trigger));
  if (!effects.length) return undefined;
  const base = participantContext(bearer, hooks.level);
  if (!base) return undefined;
  // \u00abRequiere (escalado) \u2265 X\u00bb y escalados con la vida m\u00e1x.: con las stats completas (reglas \u00abSiempre\u00bb y cargas incluidas;
  // Vitalidad de Warmog cuenta para el Coraz\u00f3n de Warmog, Mataencantos, Renacer...).
  const needsFull = effects.some(effect => effect.config.rules.some(rule => rule.trigger === trigger && (rule.minScaling || rule.ratios?.some(ratio => ratio.stat === 'hp'))));
  const fullStats = needsFull ? participantContext(bearer, hooks.level, combatExtraLines(bearer, hooks.level, hooks.effectData))?.ctx.stats : undefined;
  const ctxBase = fullStats ? { ...base.ctx, fullStats } : base.ctx;
  const result = await fireEffectRules({
    trigger,
    effects,
    ctx: extraCtx ? { ...ctxBase, ...extraCtx } : ctxBase,
    bonuses: bearer.bonuses,
    targetIds,
    participants: hooks.participants,
    level: hooks.level,
    callbacks: hooks.callbacks,
    bearer: { id: bearer.id, name: bearer.name },
    incomingDamage,
    incomingType: incoming?.type,
    incomingFromId: incoming?.fromId,
  });
  if (result.log.length || result.notes.length || result.manual.length) {
    logCombat({
      title: trigger === 'each-turn' ? `Pasivas de turno · ${bearer.name}` : trigger === 'on-ultimate-use' ? `R · ${bearer.name}` : trigger === 'on-ally-heal-shield' ? `Cura / escudo a un aliado · ${bearer.name}` : trigger === 'on-champion-combat' ? `Combate con campeones · ${bearer.name}` : `Ítems · ${bearer.name}`,
      actor: bearer.name,
      lines: [...result.log, ...result.manual.map(text => `${text} (a mano)`)],
    });
  }
  return result.changed ? result.bonuses : undefined;
}

const DEAL_LABEL = { physical: 'físico', magic: 'mágico', true: 'verdadero' } as const;

/**
 * Tras hacer daño con tipo conocido: reacciona el ATACANTE (reglas "Al infligir daño físico / mágico / verdadero"
 * de sus ítems y habilidades). El "% daño" de la regla usa el daño infligido. Devuelve bonus nuevos y el deshacer.
 */
export async function fireDealtDamageEffects(
  attacker: CombatParticipant,
  damageType: 'physical' | 'magic' | 'true',
  targetId: string,
  dealt: number,
  hooks: ReactiveHooks,
  /** stackOnly: da\u00f1o de reglas de \u00edtems (fromRule): solo \u00abAl infligir da\u00f1o o aplicar control\u00bb. */
  opts?: { stackOnly?: boolean; /** Da\u00f1o antes de las reducciones del objetivo (escalado \u00abDa\u00f1o antes de mitigaci\u00f3n\u00bb). */ preMitigation?: number },
): Promise<{ bonuses?: CombatBonus[]; undo?: () => Promise<void> }> {
  if (!DEAL_LABEL[damageType] || !(dealt > 0)) return {};
  const base = participantContext(attacker, hooks.level);
  if (!base) return {};
  const all = [...activeNamedEffects(participantItems(attacker), hooks.effectData), ...base.abilityEffects];
  let bonuses = attacker.bonuses;
  let changed = false;
  const undos: (() => Promise<void>)[] = [];
  // Una vez por instancia de daño: primero «Al infligir daño <tipo>» y luego «Al infligir daño» (cualquier tipo).
  // Da\u00f1o de reglas de \u00edtems (stackOnly): \u00abAl infligir da\u00f1o o aplicar control\u00bb y las \u00abAl infligir da\u00f1o\u00bb con \u00abTambi\u00e9n con da\u00f1o de \u00edtems\u00bb.
  const dealTriggers: ('on-deal-any' | 'on-deal-or-cc')[] = opts?.stackOnly ? ['on-deal-or-cc', 'on-deal-any'] : ['on-deal-any', 'on-deal-or-cc'];
  // \u00abTipo de da\u00f1o infligido\u00bb de la regla: las que no incluyen este tipo no saltan (ni gastan el CD).
  const typed = all.map(effect => (effect.config.rules.some(rule => rule.dealtDamageTypes?.length && !rule.dealtDamageTypes.includes(damageType))
    ? { ...effect, config: { ...effect.config, rules: effect.config.rules.map(rule => (rule.dealtDamageTypes?.length && !rule.dealtDamageTypes.includes(damageType) ? { ...rule, trigger: 'deal-type-off' as EffectRule['trigger'] } : rule)) } }
    : effect));
  for (const trigger of dealTriggers) {
    const pool = opts?.stackOnly && trigger === 'on-deal-any'
      ? typed.filter(effect => effect.config.rules.some(rule => rule.trigger === 'on-deal-any' && rule.dealItemDamage)).map(effect => ({
        ...effect,
        // Las dem\u00e1s reglas \u00abAl infligir da\u00f1o\u00bb de ese efecto no saltan con da\u00f1o de \u00edtems (se conserva el orden de las reglas).
        config: { ...effect.config, rules: effect.config.rules.map(rule => (rule.trigger === 'on-deal-any' && !rule.dealItemDamage ? { ...rule, trigger: 'item-damage-off' as EffectRule['trigger'] } : rule)) },
      }))
      : typed;
    const effects = pool.filter(effect => effect.config.rules.some(rule => rule.trigger === trigger));
    if (!effects.length) continue;
    const result = await fireEffectRules({
      trigger,
      effects,
      ctx: { ...base.ctx, dealt, ...(opts?.preMitigation ? { preMitigation: opts.preMitigation } : {}) },
      bonuses,
      targetIds: [targetId],
      participants: hooks.participants,
      level: hooks.level,
      callbacks: hooks.callbacks,
      bearer: { id: attacker.id, name: attacker.name },
      incomingDamage: dealt,
    });
    if (result.changed) { bonuses = result.bonuses; changed = true; }
    undos.push(...result.undos);
    const lines = result.log.map(line => line.replace(/ recibido\b/g, ' infligido'));
    if (lines.length) logCombat({ title: trigger === 'on-deal-or-cc' ? `Al infligir da\u00f1o o aplicar control \u2014 ${attacker.name}` : `Al infligir daño ${DEAL_LABEL[damageType]} — ${attacker.name}`, actor: attacker.name, lines });
  }
  return {
    ...(changed && bonuses ? { bonuses } : {}),
    ...(undos.length ? { undo: async () => { for (const undo of undos.reverse()) await undo(); } } : {}),
  };
}

/**
 * Al RECIBIR un control (estado de CC) de un enemigo: reglas \u00abAl recibir control\u00bb del controlado (Firmeza: +2 al ser inmovilizado).
 * fromId = quien lo aplica (sin dato: \u00abSolo de campeones\u00bb pregunta). immobilizing: para \u00abSolo inmovilizaciones\u00bb.
 */
export async function fireCcTakenEffects(
  target: CombatParticipant,
  fromId: string | undefined,
  immobilizing: boolean,
  ccName: string,
  hooks: ReactiveHooks,
): Promise<CombatBonus[] | undefined> {
  const base = participantContext(target, hooks.level);
  if (!base) return undefined;
  const all = [...activeNamedEffects(participantItems(target), hooks.effectData), ...base.abilityEffects];
  const skip = (rule: EffectRule) => rule.trigger === 'on-cc-taken' && !!rule.ccImmobilizeOnly && !immobilizing;
  const effects = all
    .filter(effect => effect.config.rules.some(rule => rule.trigger === 'on-cc-taken' && !skip(rule)))
    .map(effect => (effect.config.rules.some(skip) ? { ...effect, config: { ...effect.config, rules: effect.config.rules.map(rule => (skip(rule) ? { ...rule, trigger: 'cc-taken-off' as EffectRule['trigger'] } : rule)) } } : effect));
  if (!effects.length) return undefined;
  const result = await fireEffectRules({
    trigger: 'on-cc-taken',
    effects,
    ctx: base.ctx,
    bonuses: target.bonuses,
    targetIds: fromId ? [fromId] : [],
    participants: hooks.participants,
    level: hooks.level,
    callbacks: hooks.callbacks,
    bearer: { id: target.id, name: target.name },
    incomingFromId: fromId,
  });
  if (result.log.length) logCombat({ title: `Al recibir control (${ccName}) \u2014 ${target.name}`, actor: target.name, lines: result.log });
  return result.changed ? result.bonuses : undefined;
}

/**
 * Tras aplicar un control (estado de CC) a enemigos: reglas «Al aplicar control» del portador (\u00edtems y habilidades).
 * targetIds = los controlados. immobilizing: el control inmoviliza (para «Solo inmovilizaciones»).
 */
export async function fireCcEffects(
  bearer: CombatParticipant,
  targetIds: string[],
  immobilizing: boolean,
  ccName: string,
  hooks: ReactiveHooks,
): Promise<{ bonuses?: CombatBonus[]; undo?: () => Promise<void> }> {
  if (!targetIds.length) return {};
  const base = participantContext(bearer, hooks.level);
  if (!base) return {};
  const all = [...activeNamedEffects(participantItems(bearer), hooks.effectData), ...base.abilityEffects];
  const ccSlow = !immobilizing && (fold(ccName).includes('ralent') || fold(ccName).includes('slow'));
  const effects = all.filter(effect => effect.config.rules.some(rule => rule.trigger === 'on-cc' && (immobilizing || !rule.ccImmobilizeOnly || (!!rule.ccSlowIfMelee && ccSlow && base.ctx.melee === true))));
  // \u00abAl infligir da\u00f1o o aplicar control\u00bb (Eclipse): aplicar un control tambi\u00e9n cuenta.
  const stackEffects = all.filter(effect => effect.config.rules.some(rule => rule.trigger === 'on-deal-or-cc'));
  if (!effects.length && !stackEffects.length) return {};
  let bonuses = bearer.bonuses;
  let changed = false;
  const undos: (() => Promise<void>)[] = [];
  if (effects.length) {
    const result = await fireEffectRules({
      trigger: 'on-cc',
      effects,
      ctx: base.ctx,
      bonuses,
      targetIds,
      participants: hooks.participants,
      level: hooks.level,
      callbacks: hooks.callbacks,
      bearer: { id: bearer.id, name: bearer.name },
      ccImmobilizing: immobilizing,
      ccSlow,
    });
    if (result.changed) { bonuses = result.bonuses; changed = true; }
    undos.push(...result.undos);
    if (result.log.length) logCombat({ title: `Al aplicar control (${ccName}) \u2014 ${bearer.name}`, actor: bearer.name, lines: result.log });
  }
  if (stackEffects.length) {
    const result = await fireEffectRules({
      trigger: 'on-deal-or-cc',
      effects: stackEffects,
      ctx: base.ctx,
      bonuses,
      targetIds,
      participants: hooks.participants,
      level: hooks.level,
      callbacks: hooks.callbacks,
      bearer: { id: bearer.id, name: bearer.name },
    });
    if (result.changed) { bonuses = result.bonuses; changed = true; }
    undos.push(...result.undos);
    if (result.log.length) logCombat({ title: `Al infligir da\u00f1o o aplicar control (${ccName}) \u2014 ${bearer.name}`, actor: bearer.name, lines: result.log });
  }
  return {
    ...(changed && bonuses ? { bonuses } : {}),
    ...(undos.length ? { undo: async () => { for (const undo of [...undos].reverse()) await undo(); } } : {}),
  };
}

/** Tras aplicar daño: reacciona el herido (pérdida de vida / umbral / AA recibido). */
export async function afterDamageTaken(
  target: CombatParticipant,
  damage: TargetDamage,
  amount: number,
  hooks: ReactiveHooks,
  opts?: { fromAutoAttack?: boolean; damageType?: 'physical' | 'magic' | 'true'; attackerId?: string },
): Promise<CombatBonus[] | undefined> {
  void damage;
  const incoming = { type: opts?.damageType, fromId: opts?.attackerId };
  let bonuses = await fireReactiveItemEffects('on-damage-taken', target, hooks, [], amount, incoming);
  const current = { ...target, bonuses: bonuses ?? target.bonuses };
  if (opts?.fromAutoAttack) {
    const moreAa = await fireReactiveItemEffects('on-attacked', current, hooks, [], amount, incoming);
    if (moreAa) {
      bonuses = moreAa;
      current.bonuses = moreAa;
    }
  }
  const more = await fireReactiveItemEffects('hp-below', current, hooks, [], amount);
  if (more) bonuses = more;
  return bonuses;
}

/**
 * Eternidad (Catalizador de eones / Vara de las edades): al usar una habilidad, cura al portador el % del coste gastado
 * (cualquier recurso de la barra: maná, energía...; no el coste en vida). Redondeo como el resto de curas (al más cercano,
 * con poder de curación y escudos); la vida no pasa del máximo. Devuelve la línea / chip / deshacer para el resultado de la habilidad.
 */
export async function healFromManaSpent(
  bearer: CombatParticipant,
  spent: number,
  hooks: ReactiveHooks,
  resourceLabel = 'maná',
): Promise<{ amount: number; line: string; chip: ResultChip; undo?: () => Promise<void> } | null> {
  if (!(spent > 0)) return null;
  const ctx = participantContext(bearer, hooks.level)?.ctx;
  let raw = 0;
  let pct = 0;
  let item = '';
  let note = '';
  for (const effect of activeNamedEffects(participantItems(bearer), hooks.effectData)) {
    for (const rule of effect.config.rules) {
      // Regla "Al usar una habilidad" (o la antigua "Al usar") de curacion con % del coste.
      if (!rule.fromManaSpentPct || rule.kind !== 'heal') continue;
      raw += spent * rule.fromManaSpentPct / 100 * rangedFactor(rule, ctx);
      note = note || rangedNote(rule, ctx);
      pct += rule.fromManaSpentPct;
      item = item || effect.item;
    }
  }
  if (!(raw > 0)) return null;
  const final = ctx ? poolAmount(raw, ctx) : { amount: Math.round(raw), text: fmtPct(raw) };
  if (!(final.amount > 0)) return null;
  const undo = hooks.callbacks.onSelfPool ? await hooks.callbacks.onSelfPool('heal', final.amount) : null;
  const line = `Eternidad (${item}): +${final.amount} vida (${fmtPct(pct)}% de coste ${spent} ${resourceLabel}${note} = ${final.text})${undo ? '' : ' (a mano / vida al m\u00e1ximo)'}`;
  return { amount: final.amount, line, chip: { kind: 'heal', text: `Eternidad +${final.amount} PV`, title: line }, ...(undo ? { undo } : {}) };
}

const fmtPct = (value: number): string => String(Math.round(value * 10) / 10);

export const ITEM_SPELL_SHIELD_PREFIX = 'item-spellshield:';

function setCdMarker(bonuses: CombatBonus[], source: string, turns: number, label: string): CombatBonus[] {
  const rest = bonuses.filter(bonus => bonus.source !== source);
  return [...rest, { id: newBonusId(), stat: 'cooldown', amount: 1, turns: Math.max(1, Math.min(99, Math.round(turns))), source, label }];
}

/**
 * Si el objetivo tiene un escudo de hechizos (ítem o habilidad), lo rompe y bloquea esta habilidad contra él.
 * El CD de Barrera frondosa usa el CD guardado en la ficha del ítem (30).
 */
export async function consumeSpellShields(options: {
  targetIds: string[];
  participants: CombatParticipant[];
  effectData: NamedEffectData;
  level: number;
  applyEffect: (ids: string[], input: SourcedEffectInput) => void | Promise<void>;
  saveBonuses: (targetId: string, bonuses: CombatBonus[]) => Promise<void>;
}): Promise<{ blockedIds: string[]; lines: string[]; undos: (() => Promise<void>)[] }> {
  const blockedIds: string[] = [];
  const lines: string[] = [];
  /** Deshacer: vuelve a poner el escudo roto y los bonus de antes del objetivo. */
  const undos: (() => Promise<void>)[] = [];
  for (const id of options.targetIds) {
    const target = options.participants.find(entry => entry.id === id);
    if (!target) continue;
    // Orden: primero el escudo de una habilidad (p. ej. W de Nocturne); el de un objeto (Anulacion) se conserva.
    // Entre escudos de objeto, el de menos turnos. Cada escudo lleva su origen en source: solo entra en CD el efecto cuyo escudo se rompe.
    const abilityUp = participantAbilities(target, options.level).some(row => row.ability.mechanics?.spellShield
      && (target.effects ?? []).some(effect => effect.source === `ability:${row.name}` && (effect.duration ?? 0) > 0));
    const itemShield = abilityUp ? undefined : (target.effects ?? [])
      .filter(effect => (effect.source ?? '').startsWith(ITEM_SPELL_SHIELD_PREFIX) && (effect.duration ?? 0) > 0)
      .sort((a, b) => (a.duration ?? 0) - (b.duration ?? 0))[0];
    if (itemShield) {
      const base = (itemShield.source ?? '').slice(ITEM_SPELL_SHIELD_PREFIX.length);
      await options.applyEffect([id], { source: itemShield.source ?? '', name: itemShield.name, duration: 1, restore: { [id]: null } });
      const prevItemBonuses = target.bonuses ?? [];
      undos.push(async () => {
        await options.applyEffect([id], { source: itemShield.source ?? '', name: itemShield.name, duration: 1, restore: { [id]: itemShield } });
        await options.saveBonuses(id, prevItemBonuses);
      });
      const itemEffect = activeNamedEffects(participantItems(target), options.effectData).find(effect => effect.base === base || effect.id === base);
      const turns = itemEffect?.itemCooldown ?? itemEffect?.config.cooldown ?? 30;
      const next = setCdMarker(target.bonuses ?? [], `cd:${base}`, turns, `${itemEffect?.name ?? 'Escudo de hechizos'} (roto)`);
      await options.saveBonuses(id, next);
      blockedIds.push(id);
      lines.push(`${target.name}: «${itemShield.name}» bloquea la habilidad · CD ${turns} t.`);
      continue;
    }
    const owned = participantAbilities(target, options.level).find(row => {
      const shield = row.ability.mechanics?.spellShield;
      if (!shield) return false;
      return (target.effects ?? []).some(effect => effect.source === `ability:${row.name}` && (effect.duration ?? 0) > 0);
    });
    if (!owned?.ability.mechanics?.spellShield) continue;
    const shield = owned.ability.mechanics.spellShield;
    const effect = (target.effects ?? []).find(entry => entry.source === `ability:${owned.name}` && (entry.duration ?? 0) > 0);
    if (!effect) continue;
    await options.applyEffect([id], { source: `ability:${owned.name}`, name: effect.name, duration: 1, restore: { [id]: null } });
    const prevBonuses = target.bonuses ?? [];
    const breakSource = abilityBreakSource(owned.name);
    const extra: CombatBonus[] = [];
    for (const stat of owned.ability.mechanics.learnedStats ?? []) {
      const base = rankValue(stat.values, owned.rank) ?? 0;
      const amount = Math.round(base * (shield.learnedMultiplier - 1) * 1000) / 1000;
      if (!amount) continue;
      extra.push({
        id: newBonusId(),
        stat: stat.stat as CombatBonus['stat'],
        amount,
        turns: shield.breakTurns,
        source: `${breakSource}:${stat.stat}`.slice(0, 80),
        label: `${owned.name} (escudo roto)`.slice(0, 80),
      });
    }
    if (extra.length) {
      const kept = (target.bonuses ?? []).filter(bonus => !(bonus.source ?? '').startsWith(breakSource));
      await options.saveBonuses(id, [...kept, ...extra].slice(-30));
    }
    undos.push(async () => {
      await options.applyEffect([id], { source: `ability:${owned.name}`, name: effect.name, duration: 1, restore: { [id]: effect } });
      if (extra.length) await options.saveBonuses(id, prevBonuses);
    });
    blockedIds.push(id);
    lines.push(`${target.name}: «${shield.status}» (${owned.seal} «${owned.name}») bloquea la habilidad y se rompe${extra.length ? ` · ${extra.map(bonus => `+${bonus.amount} ${bonus.stat}`).join(', ')} extra ${shield.breakTurns} t. (× ${shield.learnedMultiplier} lo de tenerla aprendida)` : ''}`);
  }
  return { blockedIds, lines, undos };
}

export function expiredPendingByPrefix(before: CombatBonus[] | undefined, after: CombatBonus[] | undefined, prefix: string): CombatBonus[] {
  return (before ?? []).filter(old => old.stat === 'buff' && (old.source ?? '').startsWith(prefix) && !(after ?? []).some(bonus => bonus.source === old.source));
}

/** Marca de da\u00f1o retrasado: pending-dmg:<efecto>[|tipo][|area]:<objetivo> (tipo de da\u00f1o y \u00absi muere antes, a los de alrededor\u00bb). */
export function pendingDamageMeta(source: string | undefined): { targetId?: string; damageType?: 'physical' | 'magic' | 'true'; area: boolean } {
  const text = source ?? '';
  if (!text.startsWith('pending-dmg:')) return { area: false };
  const cut = text.lastIndexOf(':');
  const parts = text.slice('pending-dmg:'.length, cut).split('|');
  const damageType = parts.find((part): part is 'physical' | 'magic' | 'true' => part === 'physical' || part === 'magic' || part === 'true');
  return { targetId: text.slice(cut + 1) || undefined, ...(damageType ? { damageType } : {}), area: parts.includes('area') };
}

/** Daño de ítem retrasado (Redención, Turbonada): al empezar el turno del lanzador, golpea a los marcados (con su tipo si lo lleva). */
export async function firePendingItemDamage(
  casterId: string,
  expired: CombatBonus[],
  damageFn: (targetId: string, amount: number, damageType?: 'physical' | 'magic' | 'true') => Promise<unknown>,
): Promise<void> {
  const lines: string[] = [];
  for (const marker of expired) {
    const meta = pendingDamageMeta(marker.source);
    const targetId = meta.targetId;
    if (!targetId) continue;
    await damageFn(targetId, marker.amount, meta.damageType);
    lines.push(`${marker.label ?? targetId}: ${marker.amount} de daño (retraso cumplido)`);
  }
  if (lines.length) logCombat({ title: 'Daño retrasado de ítem', actor: '', lines });
}

/** El escudo del Medallón baja a la mitad de lo concedido al pasar los turnos. */
export async function firePendingHalfShields(
  participantId: string,
  expired: CombatBonus[],
  reduceShield: (id: string, amount: number, kind?: 'physical' | 'magic') => Promise<boolean>,
  saveBonuses: (id: string, bonuses: CombatBonus[]) => Promise<void>,
  currentBonuses: () => CombatBonus[],
): Promise<void> {
  const lines: string[] = [];
  for (const marker of expired) {
    const typed = (marker.source ?? '').endsWith('|magic') ? 'magic' : (marker.source ?? '').endsWith('|physical') ? 'physical' : undefined;
    const ok = await reduceShield(participantId, marker.amount, typed);
    lines.push(`Escudo −${marker.amount}${ok ? '' : ' (no quedaba tanto)'}`);
    await saveBonuses(participantId, currentBonuses().filter(bonus => bonus.source !== marker.source));
  }
  if (lines.length) logCombat({ title: 'Medallón: el escudo baja a la mitad', actor: '', lines });
}

/** Marca en el objetivo: le ha da\u00f1ado este participante (source hitby:<id>, 2 turnos) \u2192 asistencia si muere. */
export const HIT_BY_PREFIX = 'hitby:';

/**
 * Asistencia: reglas \u00abAl matar / asistir\u00bb de quien da\u00f1\u00f3 al derrotado (marca hitby:) sin darle el golpe final.
 * victimId: el derrotado (para \u00abSolo derribos de campeones\u00bb).
 */
export async function fireTakedownEffects(
  bearer: CombatParticipant,
  victimId: string,
  hooks: ReactiveHooks,
): Promise<{ bonuses?: CombatBonus[]; undo?: () => Promise<void> }> {
  const base = participantContext(bearer, hooks.level);
  if (!base) return {};
  const all = [...activeNamedEffects(participantItems(bearer), hooks.effectData), ...base.abilityEffects];
  const effects = all.filter(effect => effect.config.rules.some(rule => rule.trigger === 'on-takedown'));
  if (!effects.length) return {};
  const result = await fireEffectRules({
    trigger: 'on-takedown',
    effects,
    ctx: base.ctx,
    bonuses: bearer.bonuses,
    targetIds: [],
    participants: hooks.participants,
    level: hooks.level,
    callbacks: hooks.callbacks,
    bearer: { id: bearer.id, name: bearer.name },
    takedownOf: victimId,
  });
  const victim = hooks.participants.find(entry => entry.id === victimId)?.name ?? victimId;
  const lines = [...result.log, ...result.manual.map(text => `a mano: ${text}`)];
  if (lines.length) logCombat({ title: `Asistencia (${victim}) \u2014 ${bearer.name}`, actor: bearer.name, lines });
  const undos = result.undos;
  return {
    ...(result.changed ? { bonuses: result.bonuses } : {}),
    ...(undos.length ? { undo: async () => { for (const undo of [...undos].reverse()) await undo(); } } : {}),
  };
}
