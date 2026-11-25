import { tickActiveEffects, tickCooldowns } from './stacks';
import { readAppIdentity, readAppRole } from './appRole';

/** Estado del combate activo (Mongo: combat/active). */

export const COMBAT_EFFECT_PRESETS = [
  'Aturdido',
  'Envenenado',
  'Ralentizado',
  'Quemado',
  'Silenciado',
  'Enraizado',
  'Cegado',
  'Invisible',
  'Escudo',
  'Sangrado',
  'Heridas graves',
  'MR reducido',
  'AC reducido',
  'Suprimido',
  'Desafío',
  'Provocación',
  'Detenido',
  'Fantasmal',
  'Duro',
  'Pesadilla',
  'Asustado',
] as const;

export type CombatParticipantKind = 'player' | 'npc' | 'champion' | 'custom';

export type CombatEffect = {
  id: string;
  name: string;
  duration: number;
  /** Valor numérico opcional (p. ej. reducción de AC/MR). */
  value?: number;
  /** Acumulaciones del estado (p. ej. Rotura de armadura ×2). */
  stacks?: number;
  /** Origen del efecto: item:<nombre> o ability:<nombre>. */
  source?: string;
};

export type CombatParticipant = {
  id: string;
  kind: CombatParticipantKind;
  name: string;
  baseName?: string;
  copyIndex?: number;
  sourceId?: string;
  initiative: number;
  initiativeBonus?: number;
  /** Opcional / legacy; la UI de Combate ya no usa PG. */
  hp?: number;
  maxHp?: number;
  defeated: boolean;
  image?: string;
  effects: CombatEffect[];
  /** Recurso actual del campeón en este combate (máximo = stat de la ficha). */
  currentResource?: number;
  /** CD restantes de habilidades usadas desde el panel (solo campeón). */
  cooldowns?: Record<string, number>;
  /** Efectos propios restantes de habilidades usadas desde el panel (solo campeón). */
  activeEffects?: Record<string, number>;
  /** Fase actual (0 = base) de habilidades con variantes. Claves ability:<nombre>. Se vacía al terminar. */
  abilityPhases?: Record<string, number>;
  /**
   * Copia propia de la ficha (campeón / NPC) tomada al añadirlo. Cada participante usa la suya:
   * dos Aatrox no comparten nada y el documento base no se toca. Los players no llevan copia.
   */
  sheet?: CombatSheet;
  /** Vida temporal y escudo (campeones / NPCs). */
  tempHp?: number;
  shield?: number;
  physicalShield?: number;
  magicShield?: number;
  /** Máximo del recurso fijado a mano; si no, el de sus stats / Recurso. */
  resourceMax?: number;
  /**
   * Ataques / habilidades que le quedan este turno. Ausente = todos (los de su ficha: Attacks / Abilities).
   * Se borra al empezar su turno.
   */
  actionsLeft?: { attacks?: number; abilities?: number; items?: number };
  /** Ataques / habilidades extra concedidos este turno (ya sumados en actionsLeft). Se borra al empezar su turno. */
  actionsExtra?: { attacks?: number; abilities?: number; items?: number };
  /** Bonus temporales de stats (manuales o de pasivas de ítems). */
  bonuses?: CombatBonus[];
  /** Cargas de Vigor (0-100). Solo se ven y suben si lleva un ítem con Vigor (energized). */
  vigor?: number;
  /** Movimiento gastado este turno (casillas, como Velocidad). Se borra al empezar su turno. */
  movementUsed?: number;
  /** Ruptura de control: 1/0 = empez\u00f3 inmovilizado cada uno de sus \u00faltimos turnos. */
  comboBreaker?: { history?: number[] };
};

/** Bonus temporal: amount × stacks se suma al total; turns baja al empezar su turno (ausente = hasta quitarlo). */
export type CombatBonus = {
  id: string;
  /** Clave de stat de Cálculos (StatKey). */
  stat: string;
  amount: number;
  stacks?: number;
  maxStacks?: number;
  turns?: number;
  /** Marcador 'charges' (cargas de combate, source charges:<efecto>): amount = cargas, maxStacks = máx.; recarga en recharge turnos, cada rechargeEvery. */
  recharge?: number;
  rechargeEvery?: number;
  /** CD con decimales («Cada AA reduce el CD»): parte del turno ya descontada; lo que queda = turns - cdCut. */
  cdCut?: number;
  /** Regla «Decae durante la duración»: valor entero al aplicarse y turnos totales; al empezar cada turno amount = decayFrom × turnos que quedan / decayTurns. */
  decayFrom?: number;
  decayTurns?: number;
  /** "manual" o "item:<nombre>". */
  source?: string;
  label?: string;
  /** amount es AD/AP del LoL: se suma al total LoL antes de convertir (no es un plano residual). */
  lol?: boolean;
};

/** Cura repartida (regla Curaci\u00f3n \u00abRepartir en N turnos\u00bb): bonus buff source hot:<efecto>|<total>, amount = lo que queda, turns = tramos que quedan, maxStacks = tramos totales. */
export const HOT_PREFIX = 'hot:';
export type HotTick = { label: string; amount: number; index: number; count: number; total: number };

/**
 * Al empezar el turno de quien la tiene: un tramo de cada cura repartida (lo que queda / tramos que quedan, hacia arriba,
 * as\u00ed la suma da el total). before = antes de bajar turnos; after = ya bajados. Devuelve los tramos y los bonus de after
 * con lo que queda (sin las que se acaban).
 */
export function hotTicks(before: CombatParticipant | undefined, after: CombatParticipant | undefined): { ticks: HotTick[]; bonuses?: CombatBonus[] } {
  const olds = (before?.bonuses ?? []).filter(bonus => bonus.stat === 'buff' && (bonus.source ?? '').startsWith(HOT_PREFIX) && typeof bonus.turns === 'number' && bonus.turns > 0);
  if (olds.length === 0 || !after) return { ticks: [] };
  const ticks: HotTick[] = [];
  const left = new Map<string, number>();
  for (const old of olds) {
    const remainingTicks = old.turns as number;
    const amount = Math.ceil(Math.max(0, old.amount) / remainingTicks);
    const count = old.maxStacks ?? remainingTicks + 1;
    const total = Number((old.source ?? '').split('|').pop()) || 0;
    ticks.push({ label: old.label ?? 'Cura', amount, index: count - remainingTicks + 1, count, total });
    left.set(old.id, Math.max(0, old.amount - amount));
  }
  const bonuses = (after.bonuses ?? [])
    .map(bonus => (left.has(bonus.id) ? { ...bonus, amount: left.get(bonus.id) as number } : bonus))
    .filter(bonus => !(left.has(bonus.id) && bonus.amount <= 0));
  return { ticks, bonuses };
}

export type CombatSheet = {
  kind: 'champion' | 'npc';
  capturedAt: string;
  /** Champion entero (kind champion) o CombatNpcSheet (kind npc). */
  data: Record<string, unknown>;
  /** Rango de cada habilidad (Q/W/E/R…) de esta copia. */
  abilityRanks?: Record<string, number>;
};

export type CombatState = {
  active: boolean;
  round: number;
  turnIndex: number;
  participants: CombatParticipant[];
  /** Vigor por casilla de movimiento (ajustable en el combate; por defecto VIGOR_PER_MOVE_DEFAULT). */
  vigorPerMove?: number;
  updatedAt?: string;
};

export const VIGOR_MAX = 100;
/** Vigor por ataque básico. */
export const VIGOR_PER_AA = 7;
/** Vigor por casilla de movimiento si el combate no fija otro (en LoL: 1 carga cada 24 unidades). */
export const VIGOR_PER_MOVE_DEFAULT = 1;

const OFFLINE = 'No se pudo contactar con la API. Arranca npm run dev:api';
const ADMIN_JSON = { 'Content-Type': 'application/json', 'X-App-Role': 'admin' };

/** Admin: rol admin. Resto: su rol + X-App-Player (el server da el combate completo y deja actuar a los players que están en él). */
function combatHeaders(json: boolean): Record<string, string> {
  if (readAppRole() === 'admin') return json ? { ...ADMIN_JSON } : { 'X-App-Role': 'admin' };
  const out: Record<string, string> = { 'X-App-Role': readAppRole() ?? 'user' };
  if (json) out['Content-Type'] = 'application/json';
  const identity = readAppIdentity();
  if (identity?.kind === 'player') out['X-App-Player'] = encodeURIComponent(identity.name);
  return out;
}

function readError(body: unknown, fallback: string): string {
  const message = body && typeof body === 'object' && 'error' in body && typeof (body as { error: unknown }).error === 'string'
    ? (body as { error: string }).error
    : fallback;
  // Solo se llama con la respuesta en error: que se vea el motivo en la consola (muchos sitios lo capturan sin avisar).
  console.warn(`[combate] La API rechazó el guardado: ${message}`);
  return message;
}

/** Estados como los acepta la API: duración entera ≥ 0, valor 1–99 y acumulaciones 1–999 enteras. */
function cleanCombatEffects(effects: CombatEffect[]): CombatEffect[] {
  return effects.map(effect => {
    let next = effect;
    const duration = Number.isFinite(effect.duration) ? Math.max(0, Math.round(effect.duration)) : 0;
    if (duration !== effect.duration) next = { ...next, duration };
    if (typeof effect.value === 'number') {
      const value = Math.round(effect.value);
      if (!(value >= 1)) { const { value: _drop, ...rest } = next; next = rest; } else if (value !== effect.value || value > 99) next = { ...next, value: Math.min(99, value) };
    }
    if (typeof effect.stacks === 'number') {
      const stacks = Math.round(effect.stacks);
      if (!(stacks >= 1)) { const { stacks: _drop, ...rest } = next; next = rest; } else if (stacks !== effect.stacks || stacks > 999) next = { ...next, stacks: Math.min(999, stacks) };
    }
    return next;
  });
}

/** Participante listo para el PUT: bonus y estados saneados (mismas reglas que el PATCH). */
function cleanParticipantForSave(participant: CombatParticipant): CombatParticipant {
  let next = participant;
  if (participant.bonuses) {
    const bonuses = cleanCombatBonuses(participant.bonuses);
    if (bonuses.length) next = { ...next, bonuses };
    else { const { bonuses: _drop, ...rest } = next; next = rest; }
  }
  if (Array.isArray(participant.effects)) next = { ...next, effects: cleanCombatEffects(participant.effects) };
  return next;
}

function normalize(raw: unknown): CombatState {
  if (!raw || typeof raw !== 'object') {
    return { active: false, round: 1, turnIndex: 0, participants: [] };
  }
  const source = raw as Record<string, unknown>;
  return {
    active: source.active === true,
    round: typeof source.round === 'number' && source.round >= 1 ? Math.trunc(source.round) : 1,
    turnIndex: typeof source.turnIndex === 'number' && source.turnIndex >= 0 ? Math.trunc(source.turnIndex) : 0,
    participants: Array.isArray(source.participants) ? (source.participants as CombatParticipant[]) : [],
    ...(typeof source.vigorPerMove === 'number' && Number.isFinite(source.vigorPerMove) ? { vigorPerMove: source.vigorPerMove } : {}),
    updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : undefined,
  };
}

export async function loadCombat(): Promise<CombatState> {
  let response: Response;
  try {
    response = await fetch('/api/combat', { headers: combatHeaders(false) });
  } catch {
    throw new Error(OFFLINE);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(readError(body, `Error ${response.status} al cargar el combate`));
  return normalize(body);
}

export async function saveCombat(state: CombatState): Promise<CombatState> {
  let response: Response;
  try {
    response = await fetch('/api/combat', {
      method: 'PUT',
      headers: combatHeaders(true),
      body: JSON.stringify({
        active: state.active,
        round: state.round,
        turnIndex: state.turnIndex,
        participants: state.participants.map(cleanParticipantForSave),
        ...(typeof state.vigorPerMove === 'number' ? { vigorPerMove: state.vigorPerMove } : {}),
      }),
    });
  } catch {
    throw new Error(OFFLINE);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(readError(body, `Error ${response.status} al guardar el combate`));
  const saved = normalize(body);
  // Reset a Preparación vacía ⇒ el server limpió CD/efectos: refrescar memoria local.
  if (!saved.active && saved.participants.length === 0) await refreshPlayersAfterCombatEnd();
  return saved;
}

/** Termina el combate en servidor: vacía Preparación y limpia CD/efectos de los players. */
export async function endCombatRemote(): Promise<CombatState> {
  let response: Response;
  try {
    response = await fetch('/api/combat', {
      method: 'POST',
      headers: ADMIN_JSON,
      body: JSON.stringify({ end: true }),
    });
  } catch {
    throw new Error(OFFLINE);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(readError(body, `Error ${response.status} al terminar el combate`));
  // La pestaña que llama ignora su propio live (X-Client-Id): hay que rehidratar players aquí.
  await refreshPlayersAfterCombatEnd();
  return normalize(body);
}

async function refreshPlayersAfterCombatEnd(): Promise<void> {
  try {
    const { hydratePlayers } = await import('./players');
    const { bumpLive } = await import('./live');
    const res = await fetch('/api/players');
    if (!res.ok) return;
    const list: unknown = await res.json().catch(() => null);
    if (!Array.isArray(list)) return;
    hydratePlayers(list as import('./players').Player[]);
    // Misma pestaña: el live se ignora por X-Client-Id; forzamos repintado.
    bumpLive(['players']);
  } catch {
    /* el combate ya terminó; el live de otras pestañas igual refresca */
  }
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function sortByInitiative(list: CombatParticipant[]): CombatParticipant[] {
  return [...list].sort((a, b) => {
    if (b.initiative !== a.initiative) return b.initiative - a.initiative;
    return a.name.localeCompare(b.name, 'es');
  });
}

export function rollInitiative(bonus = 0): number {
  return Math.floor(Math.random() * 20) + 1 + bonus;
}

/** Al empezar el turno de un participante: baja duración de sus efectos y quita los que llegan a 0. */
export function tickEffectsFor(participant: CombatParticipant): CombatParticipant {
  const effects = participant.effects
    // 999+ = hasta el final del combate (duraci\u00f3n -1): no baja.
    .map(effect => (effect.duration >= 999 ? effect : { ...effect, duration: effect.duration - 1 }))
    .filter(effect => effect.duration > 0);
  return { ...participant, effects };
}

export const COMBAT_MAX_EFFECTS = 12;

export type SourcedEffectInput = {
  source: string;
  name: string;
  duration: number;
  hasStacks?: boolean;
  maxStacks?: number;
  /** Valor del estado (p. ej. 20 = ralentización 20 %). Entero 1-99. */
  value?: number;
  /**
   * Deshacer: estado anterior de ese efecto (source) por objetivo; null = no lo tenía (se quita).
   * Con restore no se aplica nada nuevo.
   */
  restore?: Record<string, CombatEffect | null>;
  /** \u00abReducci\u00f3n de escudos recibidos\u00bb: si el objetivo no ten\u00eda ya ese estado, tambi\u00e9n le quita value % de sus escudos activos. */
  cutActiveShields?: boolean;
};

/** Aplica un efecto de ítem/habilidad al objetivo. Si ya está, refresca duración y suma 1 stack. */
export function applySourcedEffect(target: CombatParticipant, input: SourcedEffectInput): CombatParticipant {
  if (input.restore) {
    if (!(target.id in input.restore)) return target;
    const previous = input.restore[target.id];
    const others = target.effects.filter(effect => effect.source !== input.source);
    return { ...target, effects: previous ? [...others, previous] : others };
  }
  const name = input.name.trim().slice(0, 80) || input.source;
  const value = typeof input.value === 'number' && Number.isInteger(input.value) && input.value >= 1 && input.value <= 99 ? input.value : undefined;
  const duration = Math.max(1, Math.trunc(input.duration));
  const existing = target.effects.find(effect => effect.source === input.source);
  if (existing) {
    const nextStacks = (existing.stacks ?? 1) + 1;
    const stacks = typeof input.maxStacks === 'number' ? Math.min(nextStacks, input.maxStacks) : Math.min(nextStacks, 999);
    return {
      ...target,
      effects: target.effects.map(effect => (
        effect.id === existing.id ? { ...effect, name, duration, stacks, ...(value ? { value } : {}) } : effect
      )),
    };
  }
  if (target.effects.length >= COMBAT_MAX_EFFECTS) return target;
  const effect: CombatEffect = { id: newId(), name, duration, source: input.source, ...(value ? { value } : {}) };
  if (input.hasStacks) effect.stacks = 1;
  return { ...target, effects: [...target.effects, effect] };
}

/** Ajusta las stacks de un estado (mín. 1). */
export function setEffectStacks(participant: CombatParticipant, effectId: string, stacks: number, maxStacks?: number): CombatParticipant {
  const next = Math.max(1, Math.trunc(stacks));
  const capped = typeof maxStacks === 'number' ? Math.min(next, maxStacks) : Math.min(next, 999);
  return {
    ...participant,
    effects: participant.effects.map(effect => (effect.id === effectId ? { ...effect, stacks: capped } : effect)),
  };
}
/** Baja CD y efectos propios guardados en el participante (campeones en combate). */
/** Cargas de combate al empezar el turno del portador: cuenta atrás; a 0, +1 carga (hasta el máx.) y vuelve a contar si falta. */
export function tickCharges(bonus: CombatBonus): CombatBonus {
  const max = bonus.maxStacks ?? 0;
  if (typeof bonus.recharge !== 'number' || bonus.amount >= max) return bonus;
  const left = bonus.recharge - 1;
  if (left > 0) return { ...bonus, recharge: left };
  const amount = Math.min(max, bonus.amount + 1);
  const { recharge: _done, ...rest } = bonus;
  return amount < max && bonus.rechargeEvery ? { ...rest, amount, recharge: bonus.rechargeEvery } : { ...rest, amount };
}

/** Decae durante la duración: decayFrom × turnos que quedan / turnos totales (% con 2 decimales; planos al entero más cercano). */
export function decayedAmount(stat: string, full: number, turnsLeft: number, total: number): number {
  const value = full * Math.max(0, Math.min(1, turnsLeft / Math.max(1, total)));
  return /Pct$/.test(stat) ? Math.round(value * 100) / 100 : Math.round(value);
}
const decayBonus = (bonus: CombatBonus): CombatBonus =>
  typeof bonus.decayFrom === 'number' && typeof bonus.decayTurns === 'number' && typeof bonus.turns === 'number'
    ? { ...bonus, amount: decayedAmount(bonus.stat, bonus.decayFrom, bonus.turns, bonus.decayTurns) }
    : bonus;

export function tickCombatTrackers(participant: CombatParticipant): CombatParticipant {
  // Empieza su turno: vuelve a tener todos sus ataques y habilidades.
  if (participant.actionsLeft || participant.actionsExtra) {
    const { actionsLeft: _reset, actionsExtra: _extra, ...rest } = participant;
    participant = rest;
  }
  // Y vuelve a tener todo su movimiento.
  if (participant.movementUsed) {
    const { movementUsed: _moved, ...rest } = participant;
    participant = rest;
  }
  if (participant.bonuses?.length) {
    // Bonus con duración: un turno menos; a 0 se quitan.
    const bonuses = participant.bonuses
      .map(bonus => (bonus.stat === 'charges' ? tickCharges(bonus) : bonus))
      .map(bonus => (typeof bonus.turns === 'number' && bonus.turns < 999 ? { ...bonus, turns: bonus.turns - 1 } : bonus))
      .filter(bonus => typeof bonus.turns !== 'number' || bonus.turns > 0)
      // Decae durante la duración: baja a partes iguales (a 0 se quita).
      .map(decayBonus)
      .filter(bonus => bonus.amount !== 0 || typeof bonus.decayFrom !== 'number');
    const { bonuses: _old, ...rest } = participant;
    participant = bonuses.length ? { ...rest, bonuses } : rest;
  }
  if (!participant.cooldowns && !participant.activeEffects) return participant;
  return {
    ...participant,
    cooldowns: participant.cooldowns ? tickCooldowns(participant.cooldowns) : participant.cooldowns,
    activeEffects: participant.activeEffects ? tickActiveEffects(participant.activeEffects) : participant.activeEffects,
  };
}

/**
 * Vida de un participante en combate. El admin puede la de todos; un User solo la de su player
 * (el servidor lo comprueba con X-App-Role / X-App-Player). Players: se guarda en su ficha.
 */
export async function saveCombatHp(
  participantId: string,
  current: number,
  max?: number,
  extra?: { tempHp?: number; shield?: number; physicalShield?: number; magicShield?: number },
): Promise<{ combat: CombatState; player?: import('./players').Player }> {
  return saveCombatValue('hp', participantId, current, max, extra);
}

/** Recurso actual (maná, energía…) en combate; mismos permisos que la vida. Players: mana/actualMana de su ficha. */
export async function saveCombatResource(participantId: string, current: number, max?: number): Promise<{ combat: CombatState; player?: import('./players').Player }> {
  return saveCombatValue('resource', participantId, current, max);
}

/** Marcadores de combate (sin stat de ficha): amount 0 vale (marcas ocultas, contadores). */
const MARKER_STATS: readonly string[] = ['armed', 'cooldown', 'charges', 'stacks', 'buff'];
const MAX_BONUSES = 30;

/**
 * Deja la lista como la acepta la API (si no, PATCH 400 y no se guarda nada): sin bonus de stat a 0 ni con valores raros,
 * turnos enteros 1–99 (≤ 0 = caducado), cargas enteras y como mucho 30 (fuera primero las marcas de asistencia más antiguas).
 */
export function cleanCombatBonuses(bonuses: CombatBonus[]): CombatBonus[] {
  let out = bonuses.flatMap((bonus): CombatBonus[] => {
    if (typeof bonus.amount !== 'number' || !Number.isFinite(bonus.amount)) return [];
    if (bonus.amount === 0 && !MARKER_STATS.includes(bonus.stat)) return [];
    let next = bonus;
    if (Math.abs(next.amount) > 9999) next = { ...next, amount: Math.sign(next.amount) * 9999 };
    if (next.stat === 'charges' && (!Number.isInteger(next.amount) || next.amount < 0)) next = { ...next, amount: Math.max(0, Math.round(next.amount)) };
    if (typeof next.turns === 'number') {
      const turns = Math.round(next.turns);
      if (!(turns >= 1)) return [];
      if (turns !== next.turns || turns > 99) next = { ...next, turns: Math.min(99, turns) };
    }
    return [next];
  });
  while (out.length > MAX_BONUSES) {
    const hitBy = out.findIndex(bonus => (bonus.source ?? '').startsWith('hitby:'));
    out = hitBy >= 0 ? out.filter((_, index) => index !== hitBy) : out.slice(out.length - MAX_BONUSES);
  }
  return out;
}

/** Bonus temporales de un participante (sustituye la lista). Admin: cualquiera; User: su player. */
export async function saveCombatBonuses(participantId: string, rawBonuses: CombatBonus[]): Promise<CombatState> {
  const bonuses = cleanCombatBonuses(rawBonuses);
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-App-Role': readAppRole() ?? 'user' };
  const identity = readAppIdentity();
  if (identity?.kind === 'player') headers['X-App-Player'] = encodeURIComponent(identity.name);
  let response: Response;
  try {
    response = await fetch('/api/combat', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ op: 'bonuses', participantId, bonuses }),
    });
  } catch {
    throw new Error(OFFLINE);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(readError(body, `Error ${response.status} al guardar los bonus`));
  return normalize(((body ?? {}) as { combat?: unknown }).combat);
}

/**
 * Acciones que le quedan este turno (left) y cuántas de ellas son extra. Admin: cualquiera; User: su player.
 */
/** Iniciativa de un participante (admin: cualquiera; User: solo la suya). La API reordena y conserva el turno. */
export async function saveCombatInitiative(participantId: string, initiative: number): Promise<CombatState> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-App-Role': readAppRole() ?? 'user' };
  const identity = readAppIdentity();
  if (identity?.kind === 'player') headers['X-App-Player'] = encodeURIComponent(identity.name);
  let response: Response;
  try {
    response = await fetch('/api/combat', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ op: 'initiative', participantId, initiative }),
    });
  } catch {
    throw new Error(OFFLINE);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(readError(body, `Error ${response.status} al guardar la iniciativa`));
  return normalize(((body ?? {}) as { combat?: unknown }).combat);
}

export async function saveCombatActions(
  participantId: string,
  kind: 'attacks' | 'abilities' | 'items',
  left: number,
  extra: number,
): Promise<CombatState> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-App-Role': readAppRole() ?? 'user' };
  const identity = readAppIdentity();
  if (identity?.kind === 'player') headers['X-App-Player'] = encodeURIComponent(identity.name);
  let response: Response;
  try {
    response = await fetch('/api/combat', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ op: 'actions', participantId, kind, left: Math.max(0, Math.round(left)), extra: Math.max(0, Math.round(extra)) }),
    });
  } catch {
    throw new Error(OFFLINE);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(readError(body, `Error ${response.status} al guardar las acciones`));
  return normalize(((body ?? {}) as { combat?: unknown }).combat);
}

/** Vida / recurso / escudos como los acepta la API: enteros 0–99999. */
const hpValue = (value: number): number => (Number.isFinite(value) ? Math.min(99999, Math.max(0, Math.round(value))) : 0);
const cleanHpExtra = (extra?: Record<string, number | undefined>): Record<string, number> =>
  Object.fromEntries(Object.entries(extra ?? {}).filter(([, value]) => typeof value === 'number').map(([key, value]) => [key, hpValue(value as number)]));

async function saveCombatValue(
  op: 'hp' | 'resource',
  participantId: string,
  current: number,
  max?: number,
  extra?: { tempHp?: number; shield?: number; physicalShield?: number; magicShield?: number },
): Promise<{ combat: CombatState; player?: import('./players').Player }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-App-Role': readAppRole() ?? 'user' };
  const identity = readAppIdentity();
  if (identity?.kind === 'player') headers['X-App-Player'] = encodeURIComponent(identity.name);
  let response: Response;
  try {
    response = await fetch('/api/combat', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ op, participantId, current: hpValue(current), ...(max === undefined ? {} : { max: hpValue(max) }), ...cleanHpExtra(extra) }),
    });
  } catch {
    throw new Error(OFFLINE);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(readError(body, `Error ${response.status} al guardar ${op === 'hp' ? 'la vida' : 'el recurso'}`));
  const result = (body ?? {}) as { combat?: unknown; player?: import('./players').Player };
  if (result.player) {
    const { PLAYERS } = await import('./players');
    const index = PLAYERS.findIndex(p => p.name === result.player!.name);
    if (index >= 0) PLAYERS[index] = result.player;
  }
  return { combat: normalize(result.combat), player: result.player };
}
