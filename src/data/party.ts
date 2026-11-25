export type SpawnTokenKind = 'basico' | 'epico' | 'legendario' | 'rollBasico' | 'rollEpico';

export type SpawnTokens = Record<SpawnTokenKind, number>;

export type Party = {
  gold: number;
  level: number;
  exp: number;
  expToNextLevel: number;
  spawnTokens: SpawnTokens;
  /** El admin ha habilitado la sección Aumentos para los players (barra lateral). */
  aumentosForPlayers: boolean;
  /** Ruleta de aumentos: % de cada rareza (suman 100) y coste en oro por tirada. */
  aumentoRoll: AumentoRoll;
  /** Combo Breaker en combate (números editables por el admin). */
  comboBreaker: ComboBreakerSettings;
};

/**
 * Ruptura de control (Combo Breaker), campeones y players:
 * inmovilizado requiredTurns de sus últimos windowTurns turnos → se limpia de todo CC e inmune a CC immuneTurns turnos.
 */
export type ComboBreakerSettings = {
  /** Siempre true: la Ruptura vale para todos siempre (un false guardado se ignora). */
  enabled: boolean;
  windowTurns: number;
  requiredTurns: number;
  immuneTurns: number;
};

export const DEFAULT_COMBO_BREAKER: ComboBreakerSettings = { enabled: true, windowTurns: 4, requiredTurns: 3, immuneTurns: 2 };

export function normalizeComboBreaker(raw: unknown): ComboBreakerSettings {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const int = (v: unknown, fallback: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.trunc(v))) : fallback);
  const d = DEFAULT_COMBO_BREAKER;
  const windowTurns = int(src.windowTurns, d.windowTurns, 1, 10);
  return {
    enabled: true,
    windowTurns,
    requiredTurns: Math.min(windowTurns, int(src.requiredTurns, d.requiredTurns, 1, 10)),
    immuneTurns: int(src.immuneTurns, d.immuneTurns, 0, 10),
  };
}

export type AumentoRarityKey = 'plata' | 'oro' | 'prismatico';

export type AumentoRoll = {
  probs: Record<AumentoRarityKey, number>;
  cost: number;
};

export const DEFAULT_AUMENTO_ROLL: AumentoRoll = { probs: { plata: 70, oro: 25, prismatico: 5 }, cost: 0 };

function normalizeAumentoRoll(raw: unknown): AumentoRoll {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const probsSrc = src.probs && typeof src.probs === 'object' ? (src.probs as Record<string, unknown>) : null;
  const pct = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(100, Math.floor(v)) : 0);
  let probs = probsSrc
    ? { plata: pct(probsSrc.plata), oro: pct(probsSrc.oro), prismatico: pct(probsSrc.prismatico) }
    : { ...DEFAULT_AUMENTO_ROLL.probs };
  if (probs.plata + probs.oro + probs.prismatico !== 100) probs = { ...DEFAULT_AUMENTO_ROLL.probs };
  const cost = typeof src.cost === 'number' && Number.isFinite(src.cost) && src.cost >= 0 ? Math.floor(src.cost) : 0;
  return { probs, cost };
}

const EMPTY_TOKENS: SpawnTokens = {
  basico: 0,
  epico: 0,
  legendario: 0,
  rollBasico: 0,
  rollEpico: 0,
};

function normalizeTokens(raw: unknown): SpawnTokens {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  return {
    basico: num(src.basico),
    epico: num(src.epico),
    legendario: num(src.legendario),
    rollBasico: num(src.rollBasico),
    rollEpico: num(src.rollEpico),
  };
}

/** Valores de partida. Al arrancar la app los sustituye lo que haya en la base de datos. */
export let PARTY: Party = {
  gold: 3906,
  level: 3,
  exp: 124,
  expToNextLevel: 600,
  spawnTokens: { ...EMPTY_TOKENS },
  aumentosForPlayers: false,
  aumentoRoll: DEFAULT_AUMENTO_ROLL,
  comboBreaker: DEFAULT_COMBO_BREAKER,
};

const listeners = new Set<() => void>();

function emitParty(): void {
  for (const listener of listeners) listener();
}

export function subscribeParty(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Instantánea estable para que el oro del header se entere de un crafteo. */
export function partyGold(): number {
  return PARTY.gold;
}

export function partyLevel(): number {
  return PARTY.level;
}

export function partySpawnTokens(): SpawnTokens {
  return PARTY.spawnTokens;
}

export function partyAumentosForPlayers(): boolean {
  return PARTY.aumentosForPlayers;
}

export function partyAumentoRoll(): AumentoRoll {
  return PARTY.aumentoRoll;
}

export function partyComboBreaker(): ComboBreakerSettings {
  return PARTY.comboBreaker;
}

function readError(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') return body.error;
  return fallback;
}

async function patchParty(
  patch: {
    addGold?: number;
    level?: number;
    addSpawnTokens?: Partial<SpawnTokens>;
    spendSpawnToken?: SpawnTokenKind;
    aumentosForPlayers?: boolean;
    aumentoRoll?: AumentoRoll;
    comboBreaker?: ComboBreakerSettings;
  },
  fallback: string,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch('/api/party', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  } catch {
    throw new Error('No se pudo contactar con la API. Arranca npm run dev:api');
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(readError(body, fallback));
  if (!body || typeof body !== 'object' || typeof (body as Party).gold !== 'number' || typeof (body as Party).level !== 'number') {
    throw new Error('La API no devolvió el grupo');
  }
  hydrateParty(body as Party);
}

/** Suma o resta oro y deja el saldo de la cabecera alineado con lo guardado. */
export async function adjustPartyGold(amount: number): Promise<void> {
  const fallback = amount < 0
    ? `Error al quitar oro`
    : `Error al dar oro`;
  await patchParty({ addGold: amount }, fallback);
}

/** Guarda el nivel del grupo. */
export async function savePartyLevel(level: number): Promise<void> {
  await patchParty({ level }, `Error al cambiar el nivel`);
}

/** Suma o resta tokens de spawn/roll (admin o premio de ruleta). */
export async function adjustSpawnTokens(kind: SpawnTokenKind, amount: number): Promise<void> {
  await patchParty(
    { addSpawnTokens: { [kind]: amount } },
    amount < 0 ? `Error al quitar token ${kind}` : `Error al dar token ${kind}`,
  );
}

/** Solo admin: muestra u oculta la sección Aumentos a los players. */
export async function saveAumentosForPlayers(enabled: boolean): Promise<void> {
  await patchParty({ aumentosForPlayers: enabled }, 'Error al cambiar la visibilidad de Aumentos');
}

/** Solo admin: guarda las probabilidades y el coste de la ruleta de aumentos. */
export async function saveAumentoRoll(roll: AumentoRoll): Promise<void> {
  await patchParty({ aumentoRoll: roll }, 'Error al guardar la ruleta de aumentos');
}

/** Solo admin: guarda los números de la Ruptura de control. */
export async function saveComboBreaker(settings: ComboBreakerSettings): Promise<void> {
  await patchParty({ comboBreaker: normalizeComboBreaker(settings) }, 'Error al guardar la Ruptura de control');
}

/** Gasta 1 token al tirar (jugador). */
export async function spendSpawnToken(kind: SpawnTokenKind): Promise<void> {
  await patchParty({ spendSpawnToken: kind }, `Error al gastar token ${kind}`);
}

export function setPartyGold(gold: number): void {
  if (PARTY.gold === gold) return;
  PARTY = { ...PARTY, gold };
  emitParty();
}

/** Mantiene la misma referencia si no cambia (useSyncExternalStore). */
function sameRoll(prev: AumentoRoll, next: AumentoRoll): AumentoRoll {
  return prev.cost === next.cost
    && prev.probs.plata === next.probs.plata
    && prev.probs.oro === next.probs.oro
    && prev.probs.prismatico === next.probs.prismatico
    ? prev
    : next;
}

function sameCombo(prev: ComboBreakerSettings, next: ComboBreakerSettings): ComboBreakerSettings {
  return (Object.keys(next) as (keyof ComboBreakerSettings)[]).every(key => prev[key] === next[key]) ? prev : next;
}

export function hydrateParty(party: Party): void {
  PARTY = {
    gold: party.gold,
    level: party.level,
    exp: party.exp,
    expToNextLevel: party.expToNextLevel,
    spawnTokens: normalizeTokens(party.spawnTokens),
    aumentosForPlayers: party.aumentosForPlayers === true,
    aumentoRoll: sameRoll(PARTY.aumentoRoll, normalizeAumentoRoll(party.aumentoRoll)),
    comboBreaker: sameCombo(PARTY.comboBreaker, normalizeComboBreaker((party as { comboBreaker?: unknown }).comboBreaker)),
  };
  emitParty();
}
