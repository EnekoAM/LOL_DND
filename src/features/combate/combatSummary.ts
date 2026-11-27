/**
 * Resumen de una acci\u00f3n de combate (ataque b\u00e1sico, habilidad\u2026) para la ventana \u00abQu\u00e9 ha pasado\u00bb.
 * La acci\u00f3n abre una sesi\u00f3n (runWithCombatSummary); mientras dura se apuntan eventos estructurados
 * (da\u00f1o aplicado, curas, escudos) y los grupos del log (logCombat). Al terminar se compara la CA / RM
 * de todos (antes / despu\u00e9s) y se publica el resumen para AttackSummaryHost.
 */
export type SummaryDamageSource = 'aa' | 'ability' | 'extra' | 'dot' | 'other';
export type SummaryDamageType = 'physical' | 'magic' | 'true';
export type SummaryEvent =
  | { kind: 'damage'; targetId: string; target: string; sent: number; taken: number; absorbed: number; before: number; after: number; type?: SummaryDamageType; crit?: boolean; source: SummaryDamageSource }
  | { kind: 'heal' | 'shield'; targetId: string; target: string; amount: number; before?: number; after?: number }
  | { kind: 'log'; title: string; lines: string[] }
  /** Tirada del atacante (dados y % aplicado): sin datos del objetivo, sale tal cual en la ventana. */
  | { kind: 'roll'; text: string };
export type ResistSnapshot = Record<string, { name: string; ac: number; mr: number }>;
export type ResistChange = { targetId: string; target: string; stat: 'ac' | 'mr'; before: number; after: number };
export type CombatSummary = { id: number; actor: string; title: string; events: SummaryEvent[]; resist: ResistChange[] };

type Session = { actor: string; title: string; events: SummaryEvent[]; snap: ResistSnapshot | null };

let depth = 0;
let session: Session | null = null;
let snapshotFn: (() => ResistSnapshot) | null = null;
let shown: CombatSummary | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => { for (const listener of listeners) listener(); };

const takeSnapshot = (): ResistSnapshot | null => {
  try { return snapshotFn ? snapshotFn() : null; } catch { return null; }
};

/** Combate registra c\u00f3mo leer la CA / RM actual de cada participante (con sus bonus del combate). */
export function registerSummarySnapshot(fn: () => ResistSnapshot): () => void {
  snapshotFn = fn;
  return () => { if (snapshotFn === fn) snapshotFn = null; };
}

export function beginCombatSummary(actor: string, title: string): void {
  depth += 1;
  if (depth === 1) session = { actor, title, events: [], snap: takeSnapshot() };
}

/** Apunta un evento si hay una acci\u00f3n en curso (si no, no hace nada). */
export function recordCombatSummary(event: SummaryEvent): void {
  if (session) session.events.push(event);
}

export function endCombatSummary(): void {
  depth = Math.max(0, depth - 1);
  if (depth > 0 || !session) return;
  const done = session;
  session = null;
  const resist: ResistChange[] = [];
  const after = done.snap ? takeSnapshot() : null;
  if (done.snap && after) {
    for (const [id, now] of Object.entries(after)) {
      const old = done.snap[id];
      if (!old) continue;
      for (const stat of ['ac', 'mr'] as const) {
        if (Number.isFinite(old[stat]) && Number.isFinite(now[stat]) && Math.abs(old[stat] - now[stat]) > 0.004) {
          resist.push({ targetId: id, target: now.name, stat, before: old[stat], after: now[stat] });
        }
      }
    }
  }
  const useful = done.events.some(event => event.kind !== 'log' || event.lines.length > 0) || resist.length > 0;
  if (!useful) return;
  shown = { id: nextId++, actor: done.actor, title: done.title, events: done.events, resist };
  emit();
}

/** Ejecuta una acci\u00f3n dentro de una sesi\u00f3n de resumen (anidadas: cuenta solo la de fuera). */
export async function runWithCombatSummary<R>(actor: string, title: string, fn: () => Promise<R>): Promise<R> {
  beginCombatSummary(actor, title);
  try {
    return await fn();
  } finally {
    endCombatSummary();
  }
}

export const getCombatSummary = (): CombatSummary | null => shown;
export function subscribeCombatSummary(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function closeCombatSummary(): void {
  if (!shown) return;
  shown = null;
  emit();
}
