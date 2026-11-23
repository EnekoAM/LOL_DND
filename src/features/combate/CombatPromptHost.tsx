import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { getCombatPicks, getCombatPrompts, registerCombatPromptHost, subscribeCombatPrompts, type CombatPick } from './combatPrompt';

/** Ventana S\u00ed / No del combate (una pregunta cada vez). Escape, clic fuera o cerrar = No. Despu\u00e9s, las de elegir objetivos. */
export default function CombatPromptHost() {
  const prompts = useSyncExternalStore(subscribeCombatPrompts, getCombatPrompts, getCombatPrompts);
  const picks = useSyncExternalStore(subscribeCombatPrompts, getCombatPicks, getCombatPicks);
  const current = prompts[0];
  const yesRef = useRef<HTMLButtonElement>(null);
  const noRef = useRef<HTMLButtonElement>(null);
  useEffect(() => registerCombatPromptHost(), []);
  useEffect(() => {
    if (!current) return;
    (current.suggestYes ? yesRef.current : noRef.current)?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); current.resolve(false); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [current]);
  if (!current) return picks[0] ? <PickPrompt key={picks[0].id} pick={picks[0]} more={picks.length - 1} /> : null;
  return (
    <div className="combat-prompt-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) current.resolve(false); }}>
      <div className="combat-prompt" role="dialog" aria-modal="true" aria-labelledby={`combat-prompt-${current.id}`}>
        <button type="button" className="combat-prompt__close" aria-label="Cerrar (No)" onClick={() => current.resolve(false)}>{'\u00d7'}</button>
        <p className="combat-panel__picker-title" id={`combat-prompt-${current.id}`}>{current.title}</p>
        {current.body && <p className="combat-page__hint">{current.body}</p>}
        <div className="combat-panel__picker-actions">
          <button ref={yesRef} type="button" className="combat-btn combat-btn--small combat-btn--gold" onClick={() => current.resolve(true)}>{current.yesLabel}</button>
          <button ref={noRef} type="button" className="combat-btn combat-btn--small" onClick={() => current.resolve(false)}>{current.noLabel}</button>
        </div>
        {prompts.length + picks.length > 1 && <p className="combat-page__hint">{`${prompts.length + picks.length - 1} pregunta(s) m\u00e1s en cola`}</p>}
      </div>
    </div>
  );
}

/** Elegir objetivos (casillas; nadie marcado al abrir salvo los sugeridos). Escape, clic fuera, cerrar o \u00abNinguno\u00bb = nadie. */
function PickPrompt({ pick, more }: { pick: CombatPick; more: number }) {
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(pick.options.filter(option => option.checked).map(option => option.id)));
  const listRef = useRef<HTMLUListElement>(null);
  const noneRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    (listRef.current?.querySelector('input') ?? noneRef.current)?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); pick.resolve([]); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pick]);
  const toggle = (id: string) => setChosen(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const confirm = () => pick.resolve(pick.options.filter(option => chosen.has(option.id)).map(option => option.id));
  return (
    <div className="combat-prompt-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) pick.resolve([]); }}>
      <div className="combat-prompt" role="dialog" aria-modal="true" aria-labelledby={`combat-pick-${pick.id}`}>
        <button type="button" className="combat-prompt__close" aria-label={`Cerrar (${pick.noneLabel})`} onClick={() => pick.resolve([])}>{'\u00d7'}</button>
        <p className="combat-panel__picker-title" id={`combat-pick-${pick.id}`}>{pick.title}</p>
        {pick.body && <p className="combat-page__hint">{pick.body}</p>}
        {pick.options.length === 0
          ? <p className="combat-page__hint">{'No hay nadie de su bando con vida.'}</p>
          : (
            <ul className="combat-prompt__options" ref={listRef}>
              {pick.options.map(option => (
                <li key={option.id}>
                  <label className="combat-prompt__option">
                    <input type="checkbox" checked={chosen.has(option.id)} onChange={() => toggle(option.id)} />
                    <span>{option.label}</span>
                    {option.hint && <small>{option.hint}</small>}
                  </label>
                </li>
              ))}
            </ul>
          )}
        <div className="combat-panel__picker-actions">
          <button type="button" className="combat-btn combat-btn--small combat-btn--gold" disabled={chosen.size === 0} onClick={confirm}>{`${pick.confirmLabel}${chosen.size ? ` (${chosen.size})` : ''}`}</button>
          <button ref={noneRef} type="button" className="combat-btn combat-btn--small" onClick={() => pick.resolve([])}>{pick.noneLabel}</button>
        </div>
        {more > 0 && <p className="combat-page__hint">{`${more} pregunta(s) m\u00e1s en cola`}</p>}
      </div>
    </div>
  );
}
