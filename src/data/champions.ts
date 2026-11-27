import type { AbilityMechanics } from './abilityMechanics';
import type { AreaPattern } from './areaPattern';
import { matchesSearch, normalizeName } from '../lib/text';
import { ROLE_TABLES, findRoleTable } from './roles';
import type { ResourceId } from './resources';

export type AbilityKey = 'P' | 'Q' | 'W' | 'E' | 'R';

export type DamageScalingSource = 'total' | 'bonus';

/**
 * Origen del AD que escala el % de vida extra (siempre la TIRADA de los dados, salvo itemDiceAvg).
 * hitRoll = la tirada de AD del golpe que lo activa (p. ej. el AA o la habilidad que pone la 3.ª carga).
 * itemDiceAvg = suma de la media de dados de AD de ítems (antiguo).
 */
export type HpAdScalingSource = 'total' | 'bonus' | 'itemDiceAvg' | 'hitRoll';

export type AbilityDamage = {
  type?: string;
  /** Daño base plano por rango (sin escalado), se suma a los escalados. */
  flat?: number[];
  /** Escalado de AP por nivel de habilidad (0.3 = 30%). */
  ap?: number[];
  ad?: number[];
  /** Ausente = total, para conservar las habilidades existentes. */
  adSource?: DamageScalingSource;
  apSource?: DamageScalingSource;
  /** Multiplicador opcional que el DM puede activar (p. ej. objetivo único). */
  damageBonus?: number;
  /** Escalado de vida por rango (0.06 = 6 %). */
  hp?: number[];
  /** Ausente = vida máxima. */
  hpSource?: 'max' | 'current' | 'missing' | 'bonus';
  /** Ausente = vida del objetivo. self = vida del portador (p. ej. % de vida bonus propia). */
  hpFrom?: 'target' | 'self';
  /** % adicional de esa vida por cada hpAdPer de AD (3.5 = 3,5 %). */
  hpAdPer100?: number;
  /** AD por el que se reparte hpAdPer100. Ausente = 100. */
  hpAdPer?: number;
  /** Ausente = AD bonus. itemDiceAvg = media de dados de AD del equipo. hitRoll = tirada de AD del golpe que lo activa. */
  hpAdSource?: HpAdScalingSource;
  /** Tope del daño de % de vida contra no campeones (NPC, monstruo…), en números del proyecto (300 LoL = 30). */
  hpCapNonChampion?: number;
};

export type AbilityEffect = {
  name: string;
  values?: number[];
  duration?: number[];
};

export type Ability = {
  name: string;
  description?: string;
  learned?: boolean;
  damage?: AbilityDamage;
  effect?: AbilityEffect[];
  cost?: string;
  hasStacks?: boolean;
  maxStacks?: number;
  /** Cooldown en turnos propios. */
  cooldown?: number;
  /** Duración del efecto en turnos. */
  effectDuration?: number;
  /** Destino del efecto al activar. Ausente = self. */
  effectTarget?: 'self' | 'enemy';
  /** Nombre del estado en combate si el objetivo es enemigo. Ausente = el de la habilidad. */
  effectName?: string;
  /** Recurso que gasta. Ausente = el del campeón. */
  resource?: ResourceId;
  /** Fases 2, 3… (la base es la fase 1). Lo que no se rellena hereda de la base. */
  variants?: AbilityVariant[];
  /** sequential (por defecto) = Usar avanza de fase; choose = se elige la fase al usar. */
  phaseMode?: 'sequential' | 'choose';
  /** Tablero de área: usuario, objetivo y casillas donde hace efecto. */
  area?: AreaPattern;
  /** Aplica efectos de impacto: en combate dispara las reglas «Al aplicar efecto de impacto» de los ítems. */
  appliesOnHit?: boolean;
  /** Mecánicas de combate (cargas, cargas por impacto, buff al activar, estado de la pasiva…). */
  mechanics?: AbilityMechanics;
  /** Solo en memoria: pasiva reducida porque el player no tiene el kit completo (passiveKit.ts). No se guarda. */
  kitReduced?: { owned: number; total: number; champion: string };
};

/** Fase alternativa de una habilidad (Q de Aatrox, Riven, básicas de Hwei…). */
export type AbilityVariant = {
  /** Nombre de la fase. Ausente = «Fase N». */
  name?: string;
  description?: string;
  cost?: string;
  resource?: ResourceId;
  /** Campos de daño que cambian; los ausentes heredan de la base. */
  damage?: AbilityDamage;
  /** Si está, sustituye los efectos de la base. */
  effect?: AbilityEffect[];
  cooldown?: number;
  effectDuration?: number;
  effectTarget?: 'self' | 'enemy';
  effectName?: string;
  /** Área de esta fase (si falta, hereda la de la base). */
  area?: AreaPattern;
  /** Esta fase no pone ningún efecto (quita el de la base): p. ej. el recast de Paranoia. */
  noEffect?: boolean;
  /** Umbral de cargas (de otra habilidad) para poder elegir esta fase. consume false = no las gasta. */
  requiresStacks?: { from: string; count: number; consume?: boolean };
  /** Daño extra por cargas permanentes en esta fase (sustituye el de la base si está). */
  stackDamage?: { from: string; pct: number[]; type?: 'physical' | 'magic' | 'true'; byLevel?: boolean };
};

export type Champion = {
  champion: string;
  abilities: Partial<Record<AbilityKey, Ability>>;
  region: string;
  role: string;
  image: string;
  /** Nivel propio de la ficha DM (1–20). */
  level?: number;
  /** Tabla de rol asignada (colección roles). Sin ella se deduce de `role`. */
  roleId?: string;
  /** URL de imagen de fondo de la ficha. */
  background?: string;
  /** Equipo de prueba en la ficha del campeón. */
  equipamiento?: string[];
  /** Build deseada: lista de ítems de acceso rápido, como en la ficha del player. */
  build?: string[];
  /** Visible para players cuando el filtro Activos está on. */
  active?: boolean;
  /** Recurso del campeón (maná, energía, sin recurso…). */
  resource?: ResourceId;
};

export type ChampionFieldsPatch = {
  level?: number;
  roleId?: string;
  role?: string;
  image?: string;
  background?: string | null;
  equipamiento?: string[];
  build?: string[];
  active?: boolean;
  /** null quita el recurso. */
  resource?: ResourceId | null;
};

export type ChampionFilter = {
  search: string;
  region: string;
  role: string;
  onlyLearned?: boolean;
  onlyActive?: boolean;
};

export const ABILITY_KEYS: AbilityKey[] = ['P', 'Q', 'W', 'E', 'R'];

/** La pasiva es P, las básicas son Q/W/E y la definitiva es R. */
export type AbilityKind = 'pasiva' | 'basica' | 'definitiva';

export type AbilityRef = {
  name: string;
  champion: string;
  image: string;
  role: string;
  slot: AbilityKey;
  ability: Ability;
  championResource?: ResourceId;
};

const KIND_BY_SLOT: Record<AbilityKey, AbilityKind> = {
  P: 'pasiva',
  Q: 'basica',
  W: 'basica',
  E: 'basica',
  R: 'definitiva',
};

export let CHAMPIONS: Champion[] = [];

export let CHAMPION_REGIONS: string[] = [];

export const CHAMPION_ROLES = ['Luchador', 'Mago', 'Tirador', 'Tanque', 'Asesino', 'Soporte'];

/** Tabla por defecto de cada categoría cuando el campeón aún no tiene roleId. */
const DEFAULT_ROLE_ID: Record<string, string> = {
  luchador: 'luchador-ad',
  mago: 'mago',
  tirador: 'tirador',
  tanque: 'tanque',
  asesino: 'asesino-ad',
  soporte: 'support',
  support: 'support',
};

/** Categoría (Luchador, Mago...) que corresponde a una tabla de rol. */
const ROLE_CATEGORY_BY_PREFIX: [string, string][] = [
  ['luchador', 'Luchador'],
  ['mago', 'Mago'],
  ['tirador', 'Tirador'],
  ['tanque', 'Tanque'],
  ['asesino', 'Asesino'],
  ['support', 'Soporte'],
  ['soporte', 'Soporte'],
];

export function roleCategoryFor(roleId: string, fallback = ''): string {
  const id = roleId.trim().toLowerCase();
  return ROLE_CATEGORY_BY_PREFIX.find(([prefix]) => id.startsWith(prefix))?.[1] ?? fallback;
}

/** Tabla de rol del campeón: la guardada, o la de su categoría, o la primera. */
export function championRoleId(champion: Pick<Champion, 'roleId' | 'role'>): string {
  if (champion.roleId && findRoleTable(champion.roleId)) return champion.roleId;
  const byRole = DEFAULT_ROLE_ID[(champion.role ?? '').trim().toLowerCase()];
  if (byRole && findRoleTable(byRole)) return byRole;
  return champion.roleId || byRole || ROLE_TABLES[0]?.id || '';
}

const foldName = (name: string): string =>
  name.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

let abilitiesByName = new Map<string, AbilityRef>();
let abilitiesByFold = new Map<string, AbilityRef>();

/** Clave de orden: sin mayúsculas, tildes, apóstrofos ni signos (Bel'Veth = BelVeth, Dr. Mundo = DrMundo). */
const championSortKey = (name: string): string => name.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();

/** Orden alfabético por nombre (la BD no tiene campo de orden y devuelve los campeones por orden de inserción). */
export function sortChampionsByName<T extends { champion: string }>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => championSortKey(a.champion).localeCompare(championSortKey(b.champion), 'es') || a.champion.localeCompare(b.champion, 'es'));
}

export function hydrateChampions(champions: Champion[]): void {
  CHAMPIONS = sortChampionsByName(champions);
  CHAMPION_REGIONS = [...new Set(champions.map(c => c.region).filter(Boolean))].sort();
  abilitiesByName = new Map();
  abilitiesByFold = new Map();
  for (const champion of champions) {
    for (const slot of ABILITY_KEYS) {
      const ability = champion.abilities[slot];
      if (!ability?.name || abilitiesByName.has(ability.name)) continue;
      const ref: AbilityRef = {
        name: ability.name,
        champion: champion.champion,
        image: champion.image,
        role: champion.role,
        slot,
        ability,
        championResource: champion.resource,
      };
      abilitiesByName.set(ability.name, ref);
      const folded = foldName(ability.name);
      if (!abilitiesByFold.has(folded)) abilitiesByFold.set(folded, ref);
    }
  }
}

/** Hay nombres de habilidad repetidos entre campeones: gana el primero del JSON. */
export const findAbilityRef = (name: string | null): AbilityRef | null => {
  if (!name) return null;
  return abilitiesByName.get(name) ?? abilitiesByFold.get(foldName(name)) ?? null;
};

export const sameAbilityName = (left: string | null, right: string | null): boolean =>
  !!left && !!right && foldName(left) === foldName(right);

export const findAbility = (name: string | null): Ability | null =>
  findAbilityRef(name)?.ability ?? null;

export const learnedAbilities = (kind: AbilityKind, role?: string): AbilityRef[] => {
  const wanted = role?.trim().toLowerCase();
  return [...abilitiesByName.values()].filter(ref =>
    ref.ability.learned === true &&
    KIND_BY_SLOT[ref.slot] === kind &&
    (!wanted || ref.role.trim().toLowerCase() === wanted),
  );
};

const hasLearnedAbility = (champion: Champion): boolean =>
  ABILITY_KEYS.some(key => champion.abilities[key]?.learned === true);

export const filterChampions = (champions: Champion[], { search, region, role, onlyLearned, onlyActive }: ChampionFilter): Champion[] =>
  champions.filter(c =>
    matchesSearch(c.champion, search) &&
    (!region || c.region === region) &&
    (!role || c.role === role) &&
    (!onlyLearned || hasLearnedAbility(c)) &&
    (!onlyActive || c.active === true),
  );

function readError(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') return body.error;
  return fallback;
}

/** Sustituye una habilidad del campeón y deja la copia en memoria alineada con lo guardado. */
export async function saveChampionAbility(championName: string, slot: AbilityKey, ability: Ability): Promise<Champion> {
  let response: Response;
  try {
    response = await fetch(`/api/champions?champion=${encodeURIComponent(championName)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot, ability }),
    });
  } catch {
    throw new Error('No se pudo contactar con la API. Arranca npm run dev:api');
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(readError(body, `Error ${response.status} al guardar la habilidad`));

  const saved = body as Champion;
  const key = normalizeName(championName);
  const next = CHAMPIONS.map(champion => (normalizeName(champion.champion) === key ? saved : champion));
  hydrateChampions(next.some(champion => normalizeName(champion.champion) === key) ? next : [...next, saved]);
  return saved;
}

function replaceChampion(saved: Champion, championName: string): Champion {
  const key = normalizeName(championName);
  const next = CHAMPIONS.map(champion => (normalizeName(champion.champion) === key ? saved : champion));
  hydrateChampions(next.some(champion => normalizeName(champion.champion) === key) ? next : [...next, saved]);
  return saved;
}

/** Guarda nivel, fondo, equipo o build deseada de la ficha del campeón. */
export async function saveChampionPatch(championName: string, patch: ChampionFieldsPatch): Promise<Champion> {
  let response: Response;
  try {
    response = await fetch(`/api/champions?champion=${encodeURIComponent(championName)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  } catch {
    throw new Error('No se pudo contactar con la API. Arranca npm run dev:api');
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(readError(body, `Error ${response.status} al guardar el campeón`));
  return replaceChampion(body as Champion, championName);
}

