import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { fmt } from './combatResult';
import { closeCombatSummary, getCombatSummary, subscribeCombatSummary, type CombatSummary, type SummaryDamageSource, type SummaryDamageType } from './combatSummary';

const SOURCE: Record<SummaryDamageSource, { icon: string; label: string }> = {
  aa: { icon: '\u2694\uFE0F', label: 'Ataque b\u00e1sico' },
  ability: { icon: '\u2728', label: 'Habilidad' },
  extra: { icon: '\u2795', label: 'Da\u00f1o extra' },
  dot: { icon: '\u23F3', label: 'Da\u00f1o en el tiempo' },
  other: { icon: '\u2694\uFE0F', label: 'Da\u00f1o' },
};
const TYPE_WORD: Record<SummaryDamageType, string> = { physical: 'f\u00edsico', magic: 'm\u00e1gico', true: 'verdadero' };
const STAT_WORD = { ac: 'Armadura', mr: 'Resistencia m\u00e1gica' } as const;

type Hit = { icon: string; label: string; taken: number; sent: number; absorbed: number; type?: SummaryDamageType; crit?: boolean };
type Card = {
  id: string;
  name: string;
  hits: Hit[];
  hpBefore?: number;
  hpAfter?: number;
  heals: { amount: number; before?: number; after?: number }[];
  shields: number[];
  resist: { stat: 'ac' | 'mr'; before: number; after: number }[];
};
type Effect = { icon: string; tone: string; text: string };

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** L\u00edneas del log que ya salen en las tarjetas (tirada, impacto, vida) o que no aportan al resumen. */
const SKIP = [/(^|: )dano( [a-z]+)? \(rango /, /^critico: /, /^impacto vs /, /: vida \d/, /^dano (fisico|magico|verdadero) \(/, /^objetivos: /, /^(ca|rm) de /, /^vida de /];

function classify(line: string): Effect {
  const t = fold(line);
  if (/critic/.test(t)) return { icon: '\u{1F4A5}', tone: 'crit', text: line };
  if (/quemadura/.test(t)) return { icon: '\u{1F525}', tone: 'dot', text: line };
  if (/veneno/.test(t)) return { icon: '\u2620\uFE0F', tone: 'dot', text: line };
  if (/ralentiz/.test(t)) return { icon: '\u{1F40C}', tone: 'cc', text: line };
  if (/aturd|inmoviliz|enraiz|silenc|derrib|suspend|miedo|provoc|encant|ceg|desafiad/.test(t)) return { icon: '\u{1F4AB}', tone: 'cc', text: line };
  if (/cura|robo de vida|omnisuc|regenera/.test(t)) return { icon: '\u{1F49A}', tone: 'heal', text: line };
  if (/escudo|vida temporal/.test(t)) return { icon: '\u{1F6E1}\uFE0F', tone: 'shield', text: line };
  if (/(armadura|\bca\b|\brm\b|resistencia)/.test(t) && /[\u2212-]/.test(line)) return { icon: '\u{1F53B}', tone: 'debuff', text: line };
  if (/carga|stack|acumul/.test(t)) return { icon: '\u{1F4C8}', tone: 'stack', text: line };
  if (/marca/.test(t)) return { icon: '\u{1F3AF}', tone: 'mark', text: line };
  if (/velocidad|vel\. de ataque|\+\d/.test(t)) return { icon: '\u2B06\uFE0F', tone: 'buff', text: line };
  return { icon: '\u2022', tone: 'info', text: line };
}

/**
 * Sin informaci\u00f3n valiosa del objetivo: quita par\u00e9ntesis / corchetes con n\u00fameros (vida m\u00e1x., CA, desglose) y \u00ab= n\u00famero\u00bb;
 * si a\u00fan ense\u00f1a vida, CA / RM, escudos o un \u00abantes \u2192 despu\u00e9s\u00bb con n\u00fameros, la l\u00ednea no sale.
 */
function sanitize(line: string): string | null {
  let text = line;
  let prev = '';
  while (prev !== text) {
    prev = text;
    text = text.replace(/\s*\([^()]*\d[^()]*\)/g, '').replace(/\s*\[[^\[\]]*\d[^\[\]]*\]/g, '');
  }
  text = text.replace(/\s*=\s*[\u2212-]?\d[\d.,]*(?![\d.,]|\s*%)/g, '').replace(/\s{2,}/g, ' ').replace(/\s+([:,])/g, '$1').trim();
  const t = fold(text);
  if (!text || /\bvida\b[^\u00b7]*\d|\b(ca|rm|armadura|resistencia|escudo|vida temporal|mana)\b\s*(de [^:]+)?:?\s*[\u2212-]?\d|\d\s*\u2192\s*[+\u2212-]?\d/.test(t)) return null;
  return text;
}

function buildCards(summary: CombatSummary): Card[] {
  const cards = new Map<string, Card>();
  const card = (id: string, name: string): Card => {
    let entry = cards.get(id);
    if (!entry) { entry = { id, name, hits: [], heals: [], shields: [], resist: [] }; cards.set(id, entry); }
    return entry;
  };
  for (const event of summary.events) {
    if (event.kind === 'damage') {
      const entry = card(event.targetId, event.target);
      const src = SOURCE[event.source];
      entry.hits.push({ icon: src.icon, label: src.label, taken: event.taken, sent: event.sent, absorbed: event.absorbed, type: event.type, crit: event.crit });
      if (entry.hpBefore === undefined) entry.hpBefore = event.before;
      entry.hpAfter = event.after;
    } else if (event.kind === 'heal') {
      const entry = card(event.targetId, event.target);
      entry.heals.push({ amount: event.amount, before: event.before, after: event.after });
      if (typeof event.after === 'number') { if (entry.hpBefore === undefined) entry.hpBefore = event.before; entry.hpAfter = event.after; }
    } else if (event.kind === 'shield') {
      card(event.targetId, event.target).shields.push(event.amount);
    }
  }
  for (const change of summary.resist) card(change.targetId, change.target).resist.push({ stat: change.stat, before: change.before, after: change.after });
  return [...cards.values()];
}

function buildEffects(summary: CombatSummary): Effect[] {
  const seen = new Set<string>();
  const out: Effect[] = [];
  for (const event of summary.events) {
    if (event.kind !== 'log') continue;
    for (const raw of event.lines) {
      const line = raw.trim();
      if (!line || seen.has(line)) continue;
      const t = fold(line);
      if (SKIP.some(re => re.test(t))) continue;
      const clean = sanitize(line);
      if (!clean || seen.has(clean)) continue;
      seen.add(line);
      seen.add(clean);
      out.push(classify(clean));
    }
  }
  return out;
}

/** Ventana \u00abQu\u00e9 ha pasado\u00bb tras un ataque / habilidad: da\u00f1o por objetivo, mitigaci\u00f3n, curas y efectos. */
export default function AttackSummaryHost() {
  const summary = useSyncExternalStore(subscribeCombatSummary, getCombatSummary, getCombatSummary);
  const cards = useMemo(() => (summary ? buildCards(summary) : []), [summary]);
  const effects = useMemo(() => (summary ? buildEffects(summary) : []), [summary]);
  useEffect(() => {
    if (!summary) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeCombatSummary(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [summary]);
  if (!summary) return null;
  const rolls = summary.events.filter((event): event is Extract<typeof event, { kind: 'roll' }> => event.kind === 'roll');
  return (
    <div className="attack-summary-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) closeCombatSummary(); }}>
      <div className="attack-summary" role="dialog" aria-modal="true" aria-labelledby={`attack-summary-${summary.id}`}>
        <button type="button" className="combat-prompt__close" aria-label="Cerrar" onClick={closeCombatSummary}>{'\u00d7'}</button>
        <p className="attack-summary__title" id={`attack-summary-${summary.id}`}>
          <strong>{summary.actor}</strong>{' \u00b7 '}{summary.title}
        </p>
        {rolls.length > 0 && (
          <ul className="attack-summary__rolls">
            {rolls.map((roll, index) => (
              <li key={index} className="attack-summary__roll">
                <span className="attack-summary__icon" aria-hidden>{'\u{1F3B2}'}</span>
                <span>{roll.text}</span>
              </li>
            ))}
          </ul>
        )}
        {cards.length > 0 && (
          <div className="attack-summary__cards">
            {cards.map(entry => {
              const total = entry.hits.reduce((sum, hit) => sum + hit.taken, 0);
              const absorbed = entry.hits.reduce((sum, hit) => sum + hit.absorbed, 0);
              const defeated = typeof entry.hpBefore === 'number' && typeof entry.hpAfter === 'number' && entry.hpBefore > 0 && entry.hpAfter <= 0 && entry.hits.length > 0;
              return (
                <section key={entry.id} className={`attack-summary__card${defeated ? ' attack-summary__card--dead' : ''}`}>
                  <header className="attack-summary__card-head">
                    <span className="attack-summary__name">{entry.name}</span>
                    {defeated && <span className="attack-summary__dead">{'\u2620 \u00a1Derrotado!'}</span>}
                  </header>
                  {entry.hits.map((hit, index) => (
                    <div key={index} className="attack-summary__row">
                      <span className="attack-summary__icon" aria-hidden>{hit.icon}</span>
                      <span className="attack-summary__label">{hit.label}</span>
                      {hit.crit && <span className="attack-summary__crit">{'\u{1F4A5} Cr\u00edtico'}</span>}
                      <span className={`attack-summary__amount attack-summary__amount--${hit.type ?? 'physical'}`}>
                        {`\u2212${fmt(hit.taken)}`}
                        {hit.type && <small>{` ${TYPE_WORD[hit.type]}`}</small>}
                      </span>
                      {(hit.taken !== hit.sent || hit.absorbed > 0) && (
                        <span className="attack-summary__note">
                          {hit.taken !== hit.sent ? (hit.taken < hit.sent ? 'reducido por sus defensas' : 'aumentado') : ''}
                          {hit.taken !== hit.sent && hit.absorbed > 0 ? ' \u00b7 ' : ''}
                          {hit.absorbed > 0 ? 'parte absorbida por escudo' : ''}
                        </span>
                      )}
                    </div>
                  ))}
                  {entry.resist.map(change => (
                    <div key={change.stat} className="attack-summary__row attack-summary__row--debuff">
                      <span className="attack-summary__icon" aria-hidden>{change.after < change.before ? '\u{1F53B}' : '\u{1F53A}'}</span>
                      <span className="attack-summary__label">
                        <strong>{`${STAT_WORD[change.stat]} ${change.after < change.before ? 'reducida' : 'aumentada'}`}</strong>
                      </span>
                    </div>
                  ))}
                  {entry.heals.map((heal, index) => (
                    <div key={`h${index}`} className="attack-summary__row attack-summary__row--heal">
                      <span className="attack-summary__icon" aria-hidden>{'\u{1F49A}'}</span>
                      <span className="attack-summary__label">{'Curaci\u00f3n'}</span>
                      <span className="attack-summary__amount attack-summary__amount--heal">{`+${fmt(heal.amount)}`}</span>
                    </div>
                  ))}
                  {entry.shields.map((amount, index) => (
                    <div key={`s${index}`} className="attack-summary__row attack-summary__row--shield">
                      <span className="attack-summary__icon" aria-hidden>{'\u{1F6E1}\uFE0F'}</span>
                      <span className="attack-summary__label">Escudo</span>
                      <span className="attack-summary__amount attack-summary__amount--shield">{`+${fmt(amount)}`}</span>
                    </div>
                  ))}
                  {entry.hits.length > 1 && (
                    <footer className="attack-summary__card-foot">
                      <span>{'Da\u00f1o total: '}<strong>{fmt(total)}</strong>{absorbed > 0 ? ' (parte absorbida por escudo)' : ''}</span>
                    </footer>
                  )}
                </section>
              );
            })}
          </div>
        )}
        {effects.length > 0 && (
          <ul className="attack-summary__effects">
            {effects.map((effect, index) => (
              <li key={index} className={`attack-summary__effect attack-summary__effect--${effect.tone}`}>
                <span className="attack-summary__icon" aria-hidden>{effect.icon}</span>
                <span>{effect.text}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="attack-summary__actions">
          <button type="button" className="combat-btn combat-btn--small combat-btn--gold" onClick={closeCombatSummary} autoFocus>Vale</button>
        </div>
      </div>
    </div>
  );
}
