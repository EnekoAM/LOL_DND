import { useState } from 'react';
import { DEFAULT_COMBO_BREAKER, saveComboBreaker, type ComboBreakerSettings } from '../../data/party';

type Props = { value: ComboBreakerSettings; onClose: () => void };

const FIELDS: { key: Exclude<keyof ComboBreakerSettings, 'enabled'>; label: string; min: number; max: number; title: string }[] = [
  { key: 'requiredTurns', label: 'Ruptura: inmovilizado', min: 1, max: 10, title: 'Cu\u00e1ntos de sus \u00faltimos turnos tiene que haber empezado inmovilizado' },
  { key: 'windowTurns', label: 'de sus \u00faltimos', min: 1, max: 10, title: 'Ventana: sus \u00faltimos N turnos' },
  { key: 'immuneTurns', label: 'Turnos inmune a CC', min: 0, max: 10, title: 'Turnos de inmunidad a controles tras la Ruptura' },
];

/** Ajustes de la Ruptura de control (grupo): solo admin. */
const ComboBreakerSettingsForm = ({ value, onClose }: Props) => {
  const [draft, setDraft] = useState<ComboBreakerSettings>(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (draft.requiredTurns > draft.windowTurns) { setError('Los turnos inmovilizado no pueden ser m\u00e1s que la ventana'); return; }
    setBusy(true);
    setError(null);
    try {
      await saveComboBreaker({ ...draft, enabled: true });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="combat-page__hint" role="group" aria-label="Ajustes de Ruptura de control" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
      <strong>Ruptura de control</strong>
      {FIELDS.map(field => (
        <label key={field.key} title={field.title} style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
          {field.label}
          <input
            type="number"
            min={field.min}
            max={field.max}
            step={1}
            style={{ width: '4.5rem' }}
            disabled={busy}
            value={draft[field.key]}
            onChange={e => {
              const n = Math.trunc(Number(e.target.value));
              setDraft({ ...draft, [field.key]: Number.isFinite(n) ? Math.max(field.min, Math.min(field.max, n)) : field.min });
            }}
          />
        </label>
      ))}
      <button type="button" className="combat-btn combat-btn--gold combat-btn--small" disabled={busy} onClick={() => { void save(); }}>Guardar</button>
      <button type="button" className="combat-btn combat-btn--small" disabled={busy} onClick={() => setDraft(DEFAULT_COMBO_BREAKER)} title="3 de 4 turnos; 2 turnos inmune">Valores por defecto</button>
      <button type="button" className="combat-btn combat-btn--small" disabled={busy} onClick={onClose}>Cerrar</button>
      {error && <span className="combat-page__error">{error}</span>}
    </div>
  );
};

export default ComboBreakerSettingsForm;
