import { ABILITY_KEYS, CHAMPIONS, findAbilityRef, type Ability } from './champions';
import type { AbilityMechanics, AbilityReducedKit } from './abilityMechanics';

/**
 * Pasiva «nerfeada» con el kit incompleto: si el player no tiene todas las habilidades del campeón de su pasiva
 * (P + Q/W/E/R que tenga ese campeón en la BD), la pasiva va reducida. Se configura por pasiva en el editor
 * (mechanics.reducedKit); sin configurar vale REDUCED_KIT_DEFAULT.
 */
export const REDUCED_KIT_DEFAULT: Required<Omit<AbilityReducedKit, 'off' | 'note'>> = { valuePct: 50, singleTarget: true, durationPct: 100, stacksPct: 100, cooldownPct: 100 };

export type PassiveKit = { champion: string; owned: number; total: number; full: boolean };
export type ReducedKitConfig = { valuePct: number; singleTarget: boolean; durationPct: number; stacksPct: number; cooldownPct: number; note?: string; configured: boolean };

/** Kit del campeón de la pasiva equipada: cuántas de sus habilidades tiene el player (por nombre) de las que tiene definidas. */
export function passiveKit(player: { abilities?: Partial<Record<string, string | null>> } | null | undefined): PassiveKit | null {
  const ref = findAbilityRef(player?.abilities?.P ?? null);
  if (!ref) return null;
  const champion = CHAMPIONS.find(entry => entry.champion === ref.champion);
  const kit = champion
    ? ABILITY_KEYS.map(key => champion.abilities[key]?.name).filter((name): name is string => !!name)
    : [ref.name];
  const mine = new Set(Object.values(player?.abilities ?? {}).filter((name): name is string => !!name).map(name => findAbilityRef(name)?.name ?? name));
  const owned = kit.filter(name => mine.has(name)).length;
  return { champion: ref.champion, owned, total: kit.length, full: owned >= kit.length };
}

const pctOr = (value: number | undefined, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : fallback;

/** Config efectiva de la versión reducida (null = desactivada: la pasiva va siempre al 100 %). */
export function reducedKitConfig(raw: AbilityReducedKit | undefined): ReducedKitConfig | null {
  if (raw?.off) return null;
  return {
    valuePct: pctOr(raw?.valuePct, REDUCED_KIT_DEFAULT.valuePct),
    singleTarget: typeof raw?.singleTarget === 'boolean' ? raw.singleTarget : REDUCED_KIT_DEFAULT.singleTarget,
    durationPct: pctOr(raw?.durationPct, REDUCED_KIT_DEFAULT.durationPct),
    stacksPct: pctOr(raw?.stacksPct, REDUCED_KIT_DEFAULT.stacksPct),
    cooldownPct: typeof raw?.cooldownPct === 'number' && Number.isFinite(raw.cooldownPct) ? Math.min(300, Math.max(100, raw.cooldownPct)) : REDUCED_KIT_DEFAULT.cooldownPct,
    note: raw?.note?.trim() || undefined,
    configured: !!raw,
  };
}

/** Texto de lo que cambia («valores al 50 %, solo un objetivo»). */
export function describeReducedKit(config: ReducedKitConfig): string {
  const parts: string[] = [];
  if (config.valuePct < 100) parts.push(`valores (daño, curación, escudo, stats…) al ${config.valuePct} %`);
  if (config.singleTarget) parts.push('solo un objetivo (sin área ni objetivos extra)');
  if (config.durationPct < 100) parts.push(`duraciones al ${config.durationPct} %`);
  if (config.stacksPct < 100) parts.push(`cargas máximas al ${config.stacksPct} %`);
  if (config.cooldownPct > 100) parts.push(`enfriamientos al ${config.cooldownPct} % (más largos)`);
  if (config.note) parts.push(config.note);
  return parts.length ? parts.join(', ') : 'sin cambios';
}

/** Claves con valores de efecto (número o lista por rango) que se multiplican por valuePct. */
const VALUE_KEYS = new Set([
  'values', 'flat', 'ad', 'ap', 'hp', 'perStack', 'attackSpeed', 'aaAd', 'amountValues', 'pctValues', 'damageReductionPct',
  'damageReductionValues', 'healHpPct', 'perLevel', 'amount', 'pct', 'slowPct', 'damageAmpPct',
  'healFromDealtPct', 'fromDamagePct', 'hpAdPer100', 'apPer100', 'minValue', 'nonChampionMax',
]);
/** Duraciones en turnos (durationPct; mínimo 1). */
const DURATION_KEYS = new Set(['turns', 'duration', 'effectDuration', 'eruptEffectDuration']);
/** Máximo de cargas (stacksPct; mínimo 1): max dentro de estos bloques y maxStacks de la habilidad. */
const STACK_PARENTS = new Set(['stacks', 'permanentStacks', 'perTargetStacks', 'requireStacks']);
/** Con «solo un objetivo» se quitan: área, elegir objetivos del área, objetivos cercanos, todos los enemigos, cadenas. */
const AREA_KEYS = new Set(['area', 'areaPick', 'nearbyTargets', 'allEnemies', 'allEnemiesChampions', 'eachDamagedTarget', 'chainTargets', 'nearbyMax']);
/** No se tocan (textos, coste, CD, recurso, la propia config, rasgos). */
const SKIP_KEYS = new Set(['name', 'description', 'cost', 'resource', 'phaseMode', 'reducedKit', 'combatTraits', 'kitReduced', 'level', 'levelFrom']);
/** Enfriamientos / recargas en turnos (cooldownPct ≥ 100; redondeo hacia arriba). */
const COOLDOWN_KEYS = new Set(['cooldown', 'cooldownByLevel', 'recharge', 'onMaxCooldown']);

const round4 = (value: number): number => Math.round(value * 10000) / 10000;

function scaleNumber(value: unknown, factor: number, mode: 'value' | 'turns' | 'stacks'): unknown {
  const one = (n: unknown): unknown => {
    if (typeof n !== 'number' || !Number.isFinite(n)) return n;
    if (mode === 'value') return round4(n * factor);
    const scaled = mode === 'turns' ? Math.round(n * factor) : Math.ceil(n * factor);
    return n > 0 ? Math.max(1, scaled) : n;
  };
  return Array.isArray(value) ? value.map(one) : one(value);
}

function walk(node: unknown, config: ReducedKitConfig, parentKey: string): unknown {
  if (Array.isArray(node)) return node.map(item => walk(item, config, parentKey));
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (SKIP_KEYS.has(key)) { out[key] = value; continue; }
    if (config.singleTarget && AREA_KEYS.has(key)) continue;
    if (config.singleTarget && key === 'appliesTo' && value === 'area') { out[key] = 'target'; continue; }
    const numeric = typeof value === 'number' || (Array.isArray(value) && value.every(item => typeof item === 'number'));
    // % de daño del AA (120 = 120 % del AA): se reduce solo lo que pasa del 100 %.
    if (numeric && key === 'aaDamagePct') out[key] = Array.isArray(value) ? value.map(n => (n > 100 ? round4(100 + (n - 100) * config.valuePct / 100) : n)) : value;
    else if (numeric && VALUE_KEYS.has(key)) out[key] = scaleNumber(value, config.valuePct / 100, 'value');
    else if (numeric && DURATION_KEYS.has(key)) out[key] = scaleNumber(value, config.durationPct / 100, 'turns');
    else if (numeric && COOLDOWN_KEYS.has(key)) out[key] = config.cooldownPct === 100 ? value : scaleNumber(value, config.cooldownPct / 100, 'stacks');
    else if (COOLDOWN_KEYS.has(key) && !(value && typeof value === 'object')) out[key] = value;
    else if (numeric && ((key === 'max' && STACK_PARENTS.has(parentKey)) || key === 'maxStacks')) out[key] = scaleNumber(value, config.stacksPct / 100, 'stacks');
    else out[key] = walk(value, config, key);
  }
  return out;
}

/** Copia reducida de la habilidad (no toca la original). */
export function reduceAbility(ability: Ability, config: ReducedKitConfig, kit: PassiveKit): Ability {
  const reduced = walk(ability, config, '') as Ability;
  reduced.kitReduced = { owned: kit.owned, total: kit.total, champion: kit.champion };
  return reduced;
}

const cache = new WeakMap<Ability, Map<string, Ability>>();

/**
 * La habilidad tal cual la usa el player en ese hueco: la pasiva (P) va reducida si no tiene el kit completo
 * de su campeón (y la pasiva no tiene la versión reducida desactivada). El resto de huecos, igual.
 */
export function playerSlotAbility(player: { abilities?: Partial<Record<string, string | null>> } | null | undefined, slot: string, ability: Ability): Ability {
  if (slot !== 'P') return ability;
  const kit = passiveKit(player);
  if (!kit || kit.full) return ability;
  const config = reducedKitConfig(ability.mechanics?.reducedKit);
  if (!config) return ability;
  const key = `${kit.owned}/${kit.total}`;
  let byKit = cache.get(ability);
  if (!byKit) { byKit = new Map(); cache.set(ability, byKit); }
  const hit = byKit.get(key);
  if (hit) return hit;
  const reduced = reduceAbility(ability, config, kit);
  byKit.set(key, reduced);
  return reduced;
}

/** Texto corto del chip (cabe en tarjetas estrechas): «Reducida 1/5». La explicación va en el tooltip. */
export const kitReducedLabel = (ability: Pick<Ability, 'kitReduced'> | null | undefined): string | null =>
  ability?.kitReduced ? `Reducida ${ability.kitReduced.owned}/${ability.kitReduced.total}` : null;

/** Tooltip del chip. */
export function kitReducedTitle(ability: Pick<Ability, 'kitReduced' | 'mechanics'>): string {
  const config = reducedKitConfig(ability.mechanics?.reducedKit);
  const kit = ability.kitReduced;
  if (!kit || !config) return '';
  return `Pasiva reducida (kit incompleto ${kit.owned}/${kit.total}): tiene ${kit.owned} de ${kit.total} habilidades de ${kit.champion}. ${describeReducedKit(config)}. Con el kit completo va al 100 %.`;
}

/** Línea para «Mecánicas de combate» (solo pasivas o habilidades ya reducidas). */
export function reducedKitSummaryLine(mechanics: AbilityMechanics | undefined, ability: Pick<Ability, 'kitReduced'> | null | undefined, isPassive: boolean): string | null {
  const config = reducedKitConfig(mechanics?.reducedKit);
  if (ability?.kitReduced) {
    if (!config) return null;
    return `Pasiva reducida (kit incompleto ${ability.kitReduced.owned}/${ability.kitReduced.total} de ${ability.kitReduced.champion}): ${describeReducedKit(config)}. Los números de arriba ya van reducidos.`;
  }
  if (!isPassive) return null;
  if (!config) return 'Sin versión reducida: la pasiva va al 100 % aunque el player no tenga el kit completo.';
  return `Con el kit incompleto (sin todas las habilidades del campeón): ${describeReducedKit(config)}${config.configured ? '' : ' (por defecto)'}.`;
}
