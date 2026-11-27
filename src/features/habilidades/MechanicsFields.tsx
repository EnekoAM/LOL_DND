import { cx } from '../../lib/cx';
import type { ReactNode } from 'react';
import { blankLevelThreshold, draftToMechanics, type LevelThresholdDraft, type MechanicsDraft } from './abilityDraft';
import { CAST_POOL_STATS, type CastPoolStat } from '../../data/abilityMechanics';
import { mechanicsSummary } from '../../data/abilityMechanicsText';
import type { CombatTraits } from '../../data/combatTraits';
import { STAT_COLUMNS } from '../calculos/statLine';
import EffectBonusEditor from '../items/EffectBonusEditor';

type Props = {
  draft: MechanicsDraft;
  slot: string;
  disabled: boolean;
  onChange: (patch: Partial<MechanicsDraft>) => void;
};

/**
 * Interruptor. Con `main` es una mecánica principal: apagada se ve como una pastilla «+ Nombre» compacta;
 * encendida, como cabecera resaltada con «Quitar» (sus campos aparecen debajo).
 */
const Toggle = ({ on, label, title, disabled, onClick, main }: { on: boolean; label: string; title?: string; disabled: boolean; onClick: () => void; main?: boolean }) => {
  if (main && !on) {
    return (
      <button type="button" className="hab-mech__add" aria-pressed={false} disabled={disabled} title={title ? `${title}` : `Añadir: ${label}`} onClick={onClick}>
        + {label}
      </button>
    );
  }
  if (main) {
    return (
      <div className="hab-mech__on" title={title}>
        <span>✓ {label}</span>
        <button type="button" className="hab-mech__remove" disabled={disabled} onClick={onClick}>Quitar</button>
      </div>
    );
  }
  return (
    <button type="button" className={cx('hab-learned', on && 'hab-learned--on')} aria-pressed={on} disabled={disabled} title={title} onClick={onClick}>
      <span>{label}</span>
      <span className="hab-learned__switch" aria-hidden="true" />
    </button>
  );
};

/** Sección plegable (como los bloques del editor de efectos de ítems); se abre sola si tiene algo puesto. */
const Section = ({ title, hint, used, children }: { title: string; hint: string; used: number; children: ReactNode }) => (
  <details className="hab-mech__sec" open={used > 0 ? true : undefined}>
    <summary>{title}{used > 0 ? ` (${used} en uso)` : ''}</summary>
    <p className="hab-modal__hint">{hint}</p>
    <div className="hab-mech__body">{children}</div>
  </details>
);

/** Resumen legible de lo configurado; si algún campo no es válido todavía, muestra el error en vez de romper. */
const mechanicsSummaryOf = (draft: MechanicsDraft, byLevel = false): { lines: string[]; error?: string } => {
  try {
    return { lines: mechanicsSummary(draftToMechanics(draft), null, { byLevel }) };
  } catch (err) {
    return { lines: [], error: err instanceof Error ? err.message : String(err) };
  }
};

const POOL_STAT_LABEL: Record<CastPoolStat, string> = { ad: 'AD total', bonusAd: 'AD bonus', baseAd: 'AD base', ap: 'AP', hp: 'Vida máx.', bonusHp: 'Vida bonus', missingHp: 'Vida faltante', armor: 'CA', bonusArmor: 'CA bonus', mr: 'RM', bonusMr: 'RM bonus', mana: 'Maná máx.', bonusMana: 'Maná bonus' };

const PoolStatSelect = ({ label, value, onChange }: { label: string; value: CastPoolStat; onChange: (value: CastPoolStat) => void }) => (
  <label className="hab-field">
    <span>{label}</span>
    <select value={value} onChange={e => onChange(e.target.value as CastPoolStat)}>
      {CAST_POOL_STATS.map(stat => <option key={stat} value={stat}>{POOL_STAT_LABEL[stat]}</option>)}
    </select>
  </label>
);

const Field = ({ label, value, placeholder, onChange }: { label: string; value: string; placeholder?: string; onChange: (value: string) => void }) => (
  <label className="hab-field">
    <span>{label}</span>
    <input value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)} />
  </label>
);

const SourceSelect = ({ label, value, onChange }: { label: string; value: 'total' | 'bonus'; onChange: (value: 'total' | 'bonus') => void }) => (
  <label className="hab-field">
    <span>{label}</span>
    <select className="hab-field__input" value={value} onChange={e => onChange(e.target.value as 'total' | 'bonus')}>
      <option value="total">Total</option>
      <option value="bonus">Bonus</option>
    </select>
  </label>
);

const HpSourceSelect = ({ label, value, onChange }: { label: string; value: 'max' | 'current' | 'missing' | 'bonus' | ''; onChange: (value: 'max' | 'current' | 'missing' | 'bonus' | '') => void }) => (
  <label className="hab-field">
    <span>{label}</span>
    <select className="hab-field__input" value={value} onChange={e => onChange(e.target.value as 'max' | 'current' | 'missing' | 'bonus' | '')}>
      <option value="">(no usa vida)</option>
      <option value="max">Vida máx.</option>
      <option value="current">Vida actual</option>
      <option value="missing">Vida faltante</option>
      <option value="bonus">Vida bonus</option>
    </select>
  </label>
);

/** Mecánicas de combate de la habilidad (genéricas): cargas de uso, cargas por impacto, buff al activar, estado de la pasiva. */
export default function MechanicsFields({ draft, slot, disabled, onChange }: Props) {
  const summary = mechanicsSummaryOf(draft, slot === 'P');
  return (
    <div className="hab-modal__block hab-mech">
      <span className="hab-modal__tag">Mecánicas de combate</span>
      <div className={cx('hab-mech__summary', summary.error && 'hab-mech__summary--error')}>
        <strong>Resumen</strong>
        {summary.error
          ? <p>Revisa los campos: {summary.error}</p>
          : summary.lines.length
            ? <ul>{summary.lines.map(line => <li key={line}>{line}</li>)}</ul>
            : <p>Sin mecánicas todavía. Abre una sección y pulsa «+» en lo que quieras añadir.</p>}
      </div>

      <Section title="Al usarla: efectos en ti y en los objetivos" hint="Buffs, escudos, estados, curación/protección, recast, trampas y marcas." used={[draft.buff, draft.appliesPassive, draft.pool, draft.selfStatus, draft.shield, draft.protect, draft.cleanse, draft.allEnemies, draft.recast, draft.toggle, draft.trap, draft.mark, draft.hitStatus].filter(Boolean).length}>
        <Toggle main on={draft.buff} label="Buff propio al activar" disabled={disabled} title="Durante N turnos: % velocidad de ataque y % AD de los AA (por rango)" onClick={() => onChange({ buff: !draft.buff })} />
        {draft.buff && (
          <>
            <Field label="Duración (turnos)" value={draft.buffTurns} placeholder="3" onChange={buffTurns => onChange({ buffTurns })} />
            <Field label="Velocidad de ataque (%, por rango)" value={draft.buffAttackSpeed} placeholder="20, 30, 40, 50, 60" onChange={buffAttackSpeed => onChange({ buffAttackSpeed })} />
            <Field label="Daño de los AA (% AD, por rango)" value={draft.buffAaAd} placeholder="110, 115, 120, 125, 130" onChange={buffAaAd => onChange({ buffAaAd })} />
            <Toggle on={draft.buffAaPassive} label="Los AA aplican el estado de la pasiva" disabled={disabled} onClick={() => onChange({ buffAaPassive: !draft.buffAaPassive })} />
          </>
        )}
        {slot !== 'P' && (
          <Toggle main on={draft.appliesPassive} label="Aplica el estado de la pasiva" disabled={disabled} title="Los objetivos alcanzados reciben el primer efecto de la pasiva (nombre, valor y duración)" onClick={() => onChange({ appliesPassive: !draft.appliesPassive })} />
        )}
        {(
          <Toggle main on={draft.pool} label="Escudo / curación al usarla" disabled={disabled} title="Al usarla, escudo o cura al portador: % de una stat por rango (+ % por campeón enemigo alcanzado) × poder de curación y escudos" onClick={() => onChange({ pool: !draft.pool })} />
        )}
        {draft.pool && (
          <>
            <label className="hab-field">
              <span>Tipo</span>
              <select value={draft.poolKind} onChange={e => onChange({ poolKind: e.target.value as 'shield' | 'heal' })}>
                <option value="shield">Escudo</option>
                <option value="heal">Curación</option>
              </select>
            </label>
            <PoolStatSelect label="Escala con" value={draft.poolStat} onChange={poolStat => onChange({ poolStat })} />
            <Field label="% por rango" value={draft.poolValues} placeholder="60, 65, 70, 75, 80" onChange={poolValues => onChange({ poolValues })} />
            <PoolStatSelect label="Segundo ratio (opcional)" value={draft.poolStat2} onChange={poolStat2 => onChange({ poolStat2 })} />
            <Field label="Segundo % por rango (vacío = ninguno)" value={draft.poolValues2} placeholder="150, 160, 170" onChange={poolValues2 => onChange({ poolValues2 })} />
            <Field label="Base plana (por rango)" value={draft.poolFlat} placeholder="Nada" onChange={poolFlat => onChange({ poolFlat })} />
            <Toggle on={draft.poolFlatByLevel} label="Base por tramo de nivel (1/6/11/16)" disabled={disabled} onClick={() => onChange({ poolFlatByLevel: !draft.poolFlatByLevel })} />
            {draft.poolKind === 'heal' && <Field label="Cura retrasada (turnos; o «Curar ahora»)" value={draft.poolDelay} placeholder="Al momento" onChange={poolDelay => onChange({ poolDelay })} />}
            {draft.poolKind === 'shield' && <Field label="Dura (turnos; al acabar se quita lo que quede)" value={draft.poolTurns} placeholder="Hasta que se gaste" onChange={poolTurns => onChange({ poolTurns })} />}
            <PoolStatSelect label="Extra por campeón enemigo alcanzado: stat" value={draft.poolHitStat} onChange={poolHitStat => onChange({ poolHitStat })} />
            <Field label="Extra por campeón enemigo alcanzado (%)" value={draft.poolHitPct} placeholder="Nada" onChange={poolHitPct => onChange({ poolHitPct })} />
            <label className="hab-field">
              <span>A quién</span>
              <select value={draft.poolTarget} onChange={e => onChange({ poolTarget: e.target.value as 'self' | 'ally' })}>
                <option value="self">Al portador</option>
                <option value="ally">Al aliado elegido</option>
              </select>
            </label>
            <Toggle on={draft.poolRequiresHit} label="Solo si alcanza a un enemigo" disabled={disabled} onClick={() => onChange({ poolRequiresHit: !draft.poolRequiresHit })} />
            <Toggle on={draft.poolRequiresChampionHit} label="Solo si alcanza a un campeón o jugador" disabled={disabled} onClick={() => onChange({ poolRequiresChampionHit: !draft.poolRequiresChampionHit })} />
            <Toggle on={draft.poolRequiresSelfInArea} label="Solo si el portador está en el área" disabled={disabled} title="Hay que marcar «Estoy en el área» al usarla" onClick={() => onChange({ poolRequiresSelfInArea: !draft.poolRequiresSelfInArea })} />
            <Toggle on={draft.poolRequiresSelfStatus} label="Solo si el estado propio ya está activo" disabled={disabled} onClick={() => onChange({ poolRequiresSelfStatus: !draft.poolRequiresSelfStatus })} />
            {draft.poolTarget === 'self' && <Toggle on={draft.poolAlliesToo} label="También a aliados (se eligen al usarla)" disabled={disabled} onClick={() => onChange({ poolAlliesToo: !draft.poolAlliesToo })} />}
            <Toggle on={draft.poolAllAllies} label="A todos los aliados del bando (global)" disabled={disabled} onClick={() => onChange({ poolAllAllies: !draft.poolAllAllies })} />
            <Field label="Si está por debajo de este % de vida máx., multiplicar" value={draft.poolLowHpPct} placeholder="40" onChange={poolLowHpPct => onChange({ poolLowHpPct })} />
            <Field label="Multiplicador por vida baja" value={draft.poolLowHpMult} placeholder="1.5" onChange={poolLowHpMult => onChange({ poolLowHpMult })} />
          </>
        )}
        <Toggle main on={draft.selfStatus} label="Estado propio al usarla" disabled={disabled} title="Al usarla se pone un estado en sí mismo (bloquea la habilidad mientras dura)" onClick={() => onChange({ selfStatus: !draft.selfStatus })} />
        {draft.selfStatus && (
          <>
            <Field label="Estado" value={draft.selfStatusName} placeholder="Fantasmal" onChange={selfStatusName => onChange({ selfStatusName })} />
            <Field label="Dura (turnos)" value={draft.selfStatusTurns} placeholder="1" onChange={selfStatusTurns => onChange({ selfStatusTurns })} />
            <Field label="Valor (opcional, del estado)" value={draft.selfStatusValue} placeholder="Nada" onChange={selfStatusValue => onChange({ selfStatusValue })} />
            <label className="hab-field">
              <span>Stat que modifica mientras dura</span>
              <select value={draft.selfStatusStat} onChange={e => onChange({ selfStatusStat: e.target.value })}>
                <option value="">Ninguna</option>
                {STAT_COLUMNS.map(column => <option key={column.key} value={column.key}>{column.title}</option>)}
              </select>
            </label>
            {draft.selfStatusStat && (
              <>
                <Field label="Cantidad plana (puede ser negativa)" value={draft.selfStatusAmount} placeholder="Nada" onChange={selfStatusAmount => onChange({ selfStatusAmount })} />
                <Field label="% de la stat actual (puede ser negativa, p. ej. -30)" value={draft.selfStatusPct} placeholder="Nada" onChange={selfStatusPct => onChange({ selfStatusPct })} />
                {(draft.selfStatusStat === 'ad' || draft.selfStatusStat === 'ap') && (
                  <Toggle on={draft.selfStatusLol} label="AD/AP del LoL (se suma al del LoL y pasa a dados: 1d6 cada 15 AD / 20 AP)" disabled={disabled} onClick={() => onChange({ selfStatusLol: !draft.selfStatusLol })} />
                )}
              </>
            )}
            <Field label="Número de ataques fijo (mientras está activo)" value={draft.selfStatusFixedAttacks} placeholder="3" onChange={selfStatusFixedAttacks => onChange({ selfStatusFixedAttacks })} />
            <Field label="% de la stat por rango (opcional)" value={draft.selfStatusPctValues} placeholder="40, 50, 60" onChange={selfStatusPctValues => onChange({ selfStatusPctValues })} />
            <Field label="Cantidad plana por rango (opcional)" value={draft.selfStatusAmountValues} placeholder="10, 15, 20" onChange={selfStatusAmountValues => onChange({ selfStatusAmountValues })} />
            <Toggle on={draft.selfStatusBlocksRecast} label="No se puede recastear mientras dura el estado" disabled={disabled} onClick={() => onChange({ selfStatusBlocksRecast: !draft.selfStatusBlocksRecast })} />
            <Toggle on={draft.selfStatusCancelable} label="Se puede terminar antes (botón «Terminar»)" disabled={disabled} onClick={() => onChange({ selfStatusCancelable: !draft.selfStatusCancelable })} />
            <Toggle on={draft.selfStatusBlocksAbility} label="Bloquea la habilidad mientras dura el estado" disabled={disabled} onClick={() => onChange({ selfStatusBlocksAbility: !draft.selfStatusBlocksAbility })} />
            <Field label="Reducción de daño % por rango" value={draft.selfStatusDamageReduction} placeholder="20, 30, 40, 50, 60" onChange={selfStatusDamageReduction => onChange({ selfStatusDamageReduction })} />
            <Field label="Duración según cargas de (nombre)" value={draft.selfStatusDurationFrom} placeholder="Death in Lavender" onChange={selfStatusDurationFrom => onChange({ selfStatusDurationFrom })} />
            <Field label="Umbrales cargas:turnos (p. ej. 40:45, 80:0)" value={draft.selfStatusDurationThresholds} placeholder="40:45, 80:0" onChange={selfStatusDurationThresholds => onChange({ selfStatusDurationThresholds })} />
            <Field label="Stats extra (JSON, opcional)" value={draft.selfStatusExtraStats} placeholder='[{"stat":"hp","amountValues":[20,50,80]}]' onChange={selfStatusExtraStats => onChange({ selfStatusExtraStats })} />
            <Toggle on={draft.selfStatusRequiresChampionHit} label="Solo si alcanza a un campeón" disabled={disabled} onClick={() => onChange({ selfStatusRequiresChampionHit: !draft.selfStatusRequiresChampionHit })} />
          </>
        )}
        {slot !== 'P' && (
          <Toggle main on={draft.shield} label="Escudo de hechizos rompible" disabled={disabled} title="Al usarla se pone un estado en sí mismo; con «Romper» en combate, sus bonus «por tenerla aprendida» se multiplican durante unos turnos" onClick={() => onChange({ shield: !draft.shield })} />
        )}
        {slot !== 'P' && draft.shield && (
          <>
            <Field label="Estado" value={draft.shieldStatus} placeholder="Escudo de hechizos" onChange={shieldStatus => onChange({ shieldStatus })} />
            <Field label="Dura (turnos)" value={draft.shieldTurns} placeholder="1" onChange={shieldTurns => onChange({ shieldTurns })} />
            <Field label="Al romperse: bonus aprendida × (multiplicador)" value={draft.shieldMultiplier} placeholder="2" onChange={shieldMultiplier => onChange({ shieldMultiplier })} />
            <Field label="Al romperse: durante (turnos)" value={draft.shieldBreakTurns} placeholder="3" onChange={shieldBreakTurns => onChange({ shieldBreakTurns })} />
          </>
        )}
        <Toggle main on={draft.protect} label="Al usarla, reduce el daño recibido (protección / invulnerabilidad)" disabled={disabled} title="Aplica un estado de reducción de daño al portador y/o a un aliado. 100 % = invulnerable" onClick={() => onChange({ protect: !draft.protect })} />
        {draft.protect && (
          <>
            <Field label="Nombre del estado" value={draft.protectName} placeholder="Intervención" onChange={protectName => onChange({ protectName })} />
            <Field label="Duración (turnos)" value={draft.protectTurns} placeholder="2" onChange={protectTurns => onChange({ protectTurns })} />
            <Field label="% de reducción de daño por rango (100 = invulnerable)" value={draft.protectPct} placeholder="100" onChange={protectPct => onChange({ protectPct })} />
            <label className="hab-field">
              <span>Objetivo</span>
              <select className="hab-field__input" value={draft.protectTarget} disabled={disabled} onChange={event => onChange({ protectTarget: event.target.value as 'self' | 'ally' | 'allyOrSelf' })}>
                <option value="self">Portador</option>
                <option value="ally">Aliado</option>
                <option value="allyOrSelf">Aliado si hay, si no el portador</option>
              </select>
            </label>
          </>
        )}
        <Toggle main on={draft.cleanse} label="Al usarla, limpia los controles de masas del portador" disabled={disabled} title="Quita aturdimiento, lanzado al aire, enraizamiento, silencio, ralentización y otros CC conocidos" onClick={() => onChange({ cleanse: !draft.cleanse })} />
        {slot !== 'P' && (
          <Toggle main on={draft.allEnemies} label="Efecto a todos los enemigos" disabled={disabled} title="Su efecto enemigo se aplica a todos los enemigos del combate (el daño, a los objetivos elegidos)" onClick={() => onChange({ allEnemies: !draft.allEnemies })} />
        )}
        {slot !== 'P' && draft.allEnemies && (
          <Toggle on={draft.allEnemiesChampions} label="Solo campeones y jugadores (no NPCs ni monstruos)" disabled={disabled} onClick={() => onChange({ allEnemiesChampions: !draft.allEnemiesChampions })} />
        )}
        {slot !== 'P' && (
          <Toggle main on={draft.recast} label="Recast gratis" disabled={disabled} title="Tras usarla se puede volver a lanzar N veces sin coste durante unos turnos" onClick={() => onChange({ recast: !draft.recast })} />
        )}
        {slot !== 'P' && draft.recast && (
          <>
            <Field label="Recast: veces" value={draft.recastTimes} placeholder="1" onChange={recastTimes => onChange({ recastTimes })} />
            <Field label="Recast: durante (turnos)" value={draft.recastTurns} placeholder="3" onChange={recastTurns => onChange({ recastTurns })} />
            <Toggle on={draft.recastWhileEffect} label="Solo mientras dure su efecto en alguien (si se quita de todos, se acaba el recast)" disabled={disabled} onClick={() => onChange({ recastWhileEffect: !draft.recastWhileEffect })} />
          </>
        )}
        <Toggle main on={draft.toggle} label="Se puede desactivar (interruptor)" disabled={disabled} title="Al usarla se enciende; al volver a pulsar se apaga (sin coste). 0 turnos = permanece hasta desactivarla." onClick={() => onChange({ toggle: !draft.toggle })} />
        {draft.toggle && (
          <>
            <Field label="Duración por rango (0 = hasta desactivar)" value={draft.toggleTurns} placeholder="2, 2, 2, 2, 0" onChange={toggleTurns => onChange({ toggleTurns })} />
            <Field label="Número de ataques fijo (mientras está activo)" value={draft.toggleFixedAttacks} placeholder="3" onChange={toggleFixedAttacks => onChange({ toggleFixedAttacks })} />
          </>
        )}
        <Toggle main on={draft.trap} label="Efecto de área retrasado (se detona después)" disabled={disabled} title="Al usarla se coloca; el botón Detonar aplica el daño y los efectos." onClick={() => onChange({ trap: !draft.trap })} />
        {draft.trap && (
          <>
            <Field label="Nombre (opcional)" value={draft.trapName} placeholder="Esqueje" onChange={trapName => onChange({ trapName })} />
            <Field label="Duración (turnos)" value={draft.trapTurns} placeholder="15" onChange={trapTurns => onChange({ trapTurns })} />
            <Toggle on={draft.trapApplyOnPlace} label="El primer golpe se aplica al colocar (Detonar es el segundo)" disabled={disabled} onClick={() => onChange({ trapApplyOnPlace: !draft.trapApplyOnPlace })} />
            <Field label="Efecto al detonar (nombre)" value={draft.trapEruptName} placeholder="Enraizamiento" onChange={trapEruptName => onChange({ trapEruptName })} />
            <Field label="Efecto al detonar (duración, turnos)" value={draft.trapEruptDuration} placeholder="1" onChange={trapEruptDuration => onChange({ trapEruptDuration })} />
            <Field label="Más efectos al detonar (nombre | turnos por rango | valor; separa con ;)" value={draft.trapExtraEffects} placeholder="Ralentizado 90% | 1, 1, 1, 1, 2 | 90" onChange={trapExtraEffects => onChange({ trapExtraEffects })} />
          </>
        )}
        <Toggle main on={draft.hitStatus} label="Estado en los objetivos alcanzados (no bloquea la habilidad)" disabled={disabled} title="Al usarla, pone un estado con nombre y turnos a los objetivos alcanzados (p. ej. Estela del ocaso). A diferencia de «Efecto (turnos)», no bloquea la habilidad." onClick={() => onChange({ hitStatus: !draft.hitStatus })} />
        {draft.hitStatus && (
          <>
            <Field label="Nombre del estado" value={draft.hitStatusName} placeholder="Estela del ocaso" onChange={hitStatusName => onChange({ hitStatusName })} />
            <Field label="Turnos" value={draft.hitStatusTurns} placeholder="3" onChange={hitStatusTurns => onChange({ hitStatusTurns })} />
            <Toggle on={draft.hitStatusChampMon} label="Solo a campeones y monstruos grandes" disabled={disabled} onClick={() => onChange({ hitStatusChampMon: !draft.hitStatusChampMon })} />
          </>
        )}
        <Toggle main on={draft.mark} label="Marca que detona el siguiente AA o habilidad" disabled={disabled} title="Al usarla aplica una marca; el siguiente AA y/o habilidad contra ese objetivo la detona (el daño de esta habilidad) y puede devolver maná" onClick={() => onChange({ mark: !draft.mark })} />
        {draft.mark && (
          <>
            <Field label="Duración de la marca (turnos)" value={draft.markTurns} placeholder="2" onChange={markTurns => onChange({ markTurns })} />
            <label className="hab-field">
              <span className="hab-field__label">Se detona con</span>
              <select className="hab-field__input" value={draft.markDetonate} disabled={disabled} onChange={event => onChange({ markDetonate: event.target.value as 'aa' | 'ability' | 'both' })}>
                <option value="both">AA o habilidad</option>
                <option value="aa">Solo AA</option>
                <option value="ability">Solo habilidad</option>
              </select>
            </label>
            <Toggle on={draft.markDamageOnDetonate} label="El daño se aplica al detonar (no al lanzarla)" disabled={disabled} onClick={() => onChange({ markDamageOnDetonate: !draft.markDamageOnDetonate })} />
            <Field label="Maná plano al detonar con una habilidad (por rango)" value={draft.markRefundFlat} placeholder="30" onChange={markRefundFlat => onChange({ markRefundFlat })} />
            <Toggle on={draft.markRefundCost} label="También restaura el coste de la habilidad que detona" disabled={disabled} onClick={() => onChange({ markRefundCost: !draft.markRefundCost })} />
            <Toggle on={draft.markApplyOnAbilityHit} label="Tus habilidades de daño ponen la marca (pasiva)" disabled={disabled} title="Cualquier otra habilidad tuya que haga daño marca a los alcanzados" onClick={() => onChange({ markApplyOnAbilityHit: !draft.markApplyOnAbilityHit })} />
            <Toggle on={draft.markDetonateNeedsDamage} label="Solo la detona una habilidad que haga daño" disabled={disabled} onClick={() => onChange({ markDetonateNeedsDamage: !draft.markDetonateNeedsDamage })} />
            <Toggle on={draft.markAreaPick} label="La explosión cubre el área: al detonar eliges a qué otros enemigos alcanza" disabled={disabled} title="Mismo daño a los elegidos; usa el área dibujada de esta habilidad como guía" onClick={() => onChange({ markAreaPick: !draft.markAreaPick })} />
          </>
        )}
      </Section>

      <Section title="Reglas de efecto (igual que en los objetos)" hint="El mismo configurador que los efectos de ítems: «cuando pase X → haz Y»." used={[(draft.effectRules?.rules.length ?? 0) > 0].filter(Boolean).length}>
        <div className="hab-modal__rules">
          <span className="hab-modal__hint">Reglas de efecto (el mismo configurador que los efectos de ítems: daño al AA, CD por objetivo…). Activas mientras la tenga aprendida. «Guardar» de las reglas y luego guarda la habilidad.</span>
          <EffectBonusEditor id={`ability-${slot}`} own={draft.effectRules ?? undefined} canEdit={!disabled} onSave={async config => onChange({ effectRules: config && config.rules.length ? config : null })} />
        </div>
      </Section>

      <Section title="Daño y golpes" hint="Varios golpes, ejecutar, daño extra por vida baja, robo de vida, reducción de resistencias…" used={[draft.strikes, draft.execute, draft.damageLowHp, draft.isolated, draft.lifeSteal, draft.returnStrike, draft.resistShred, draft.stackDamage].filter(Boolean).length}>
          <Toggle main on={draft.strikes} label="Varios golpes (el daño se aplica N veces)" disabled={disabled} onClick={() => onChange({ strikes: !draft.strikes })} />
          {draft.strikes && (
            <div className="hab-mechanic-fields">
              <Field label="Golpes por rango" value={draft.strikesCount} placeholder="6, 6, 6, 6, 6" onChange={strikesCount => onChange({ strikesCount })} />
              <Field label="+1 golpe por cada este % de vel. ataque bonus" value={draft.strikesPerBonusAtkSpe} placeholder="40" onChange={strikesPerBonusAtkSpe => onChange({ strikesPerBonusAtkSpe })} />
            </div>
          )}
        <Toggle main on={draft.execute} label="Execute si la vida está por debajo de un %" disabled={disabled} title="Si el objetivo está a ese % o menos de su vida máx., este uso (o el recast) le hace el daño que le queda (incluye escudo y vida temporal) y lo derriba." onClick={() => onChange({ execute: !draft.execute })} />
        {draft.execute && (
          <>
            <Field label="% de vida máx." value={draft.executeHpPct} placeholder="25" onChange={executeHpPct => onChange({ executeHpPct })} />
            <Toggle on={draft.executeFear} label="Al ejecutar, aplica un estado a cercanos (miedo)" disabled={disabled} onClick={() => onChange({ executeFear: !draft.executeFear })} />
            {draft.executeFear && (
              <>
                <Field label="Nombre del estado" value={draft.executeFearName} placeholder="Miedo" onChange={executeFearName => onChange({ executeFearName })} />
                <Field label="Duración (turnos)" value={draft.executeFearTurns} placeholder="1" onChange={executeFearTurns => onChange({ executeFearTurns })} />
                <Field label="Valor (opcional, p. ej. % de ralentización)" value={draft.executeFearValue} placeholder="75" onChange={executeFearValue => onChange({ executeFearValue })} />
              </>
            )}
          </>
        )}
        <Toggle main on={draft.damageLowHp} label="Más daño si el objetivo está bajo de vida" disabled={disabled} onClick={() => onChange({ damageLowHp: !draft.damageLowHp })} />
        {draft.damageLowHp && (
          <>
            <Field label="Por debajo de este % de vida máx., multiplicar" value={draft.damageLowHpPct} placeholder="40" onChange={damageLowHpPct => onChange({ damageLowHpPct })} />
            <Field label="Multiplicador" value={draft.damageLowHpMult} placeholder="2" onChange={damageLowHpMult => onChange({ damageLowHpMult })} />
            <Field label="Por encima: +% máx. según vida faltante (opcional)" value={draft.damageMissingMaxBonus} placeholder="50" onChange={damageMissingMaxBonus => onChange({ damageMissingMaxBonus })} />
          </>
        )}
        <Toggle main on={draft.isolated} label="Objetivo aislado (daño / ralentización)" disabled={disabled} title="En combate aparece el interruptor «Objetivo aislado»" onClick={() => onChange({ isolated: !draft.isolated })} />
        {draft.isolated && (
          <>
            <Field label="Multiplicador de daño si está aislado" value={draft.isolatedMultiplier} placeholder="2.1" onChange={isolatedMultiplier => onChange({ isolatedMultiplier })} />
            <Field label="Ralentización % si está aislado" value={draft.isolatedSlowPct} placeholder="60" onChange={isolatedSlowPct => onChange({ isolatedSlowPct })} />
            <Toggle on={draft.isolatedSingleTarget} label="Automático: cuenta como aislado si alcanza a un solo objetivo" disabled={disabled} title="Sin interruptor: se aplica solo cuando eliges exactamente 1 objetivo al usarla." onClick={() => onChange({ isolatedSingleTarget: !draft.isolatedSingleTarget })} />
          </>
        )}
        <Toggle main on={draft.lifeSteal} label="Aplica robo de vida" disabled={disabled} title="El daño de esta habilidad cura el robo de vida × la eficacia (más el omnivampirismo, en una sola cura)" onClick={() => onChange({ lifeSteal: !draft.lifeSteal })} />
        {draft.lifeSteal && (
          <Field label="% de eficacia" value={draft.lifeStealEfficacy} placeholder="100" onChange={lifeStealEfficacy => onChange({ lifeStealEfficacy })} />
        )}
        <Toggle main on={draft.returnStrike} label="Vuelta: el mismo daño de nuevo con otro tipo" disabled={disabled} title="Tras el daño de ida, aplica el mismo monto (p. ej. verdadero al volver el orbe)" onClick={() => onChange({ returnStrike: !draft.returnStrike })} />
        {draft.returnStrike && (
          <label className="hab-field">
            <span className="hab-field__label">Tipo de la vuelta</span>
            <select className="hab-field__input" value={draft.returnStrikeType} disabled={disabled} onChange={event => onChange({ returnStrikeType: event.target.value as 'true' | 'magic' | 'physical' })}>
              <option value="true">Verdadero</option>
              <option value="magic">Mágico</option>
              <option value="physical">Físico</option>
            </select>
          </label>
        )}
        <Toggle main on={draft.resistShred} label="Al acertar, reduce CA y RM (%)" disabled={disabled} onClick={() => onChange({ resistShred: !draft.resistShred })} />
        {draft.resistShred && (
          <>
            <Field label="% de reducción por rango" value={draft.resistShredPct} placeholder="16, 20, 24, 28, 32" onChange={resistShredPct => onChange({ resistShredPct })} />
            <Field label="Duración (turnos)" value={draft.resistShredTurns} placeholder="2" onChange={resistShredTurns => onChange({ resistShredTurns })} />
          </>
        )}
        <Toggle main on={draft.stackDamage} label="Daño extra según cargas permanentes" disabled={disabled} title="Al usarla, un pulso extra = % del número de cargas permanentes. Si el tipo es distinto al de la habilidad, no aplica robo de vida (sí omnivampirismo)." onClick={() => onChange({ stackDamage: !draft.stackDamage })} />
        {draft.stackDamage && (
          <>
            <Field label="Nombre de la habilidad que tiene el contador" value={draft.stackDamageFrom} placeholder="Dragon Practice" onChange={stackDamageFrom => onChange({ stackDamageFrom })} />
            <Field label="% de las cargas (por rango o tramo)" value={draft.stackDamagePct} placeholder="25, 37, 48, 60" onChange={stackDamagePct => onChange({ stackDamagePct })} />
            <label className="hab-field">
              <span>Tipo de ese daño</span>
              <select value={draft.stackDamageType} onChange={e => onChange({ stackDamageType: e.target.value as 'physical' | 'magic' | 'true' })}>
                <option value="magic">Mágico</option>
                <option value="physical">Físico</option>
                <option value="true">Verdadero</option>
              </select>
            </label>
            <Toggle on={draft.stackDamageByLevel} label="Escala por tramo de nivel (1/6/11/16)" disabled={disabled} title="En vez del rango de la habilidad, usa los 4 tramos de la pasiva" onClick={() => onChange({ stackDamageByLevel: !draft.stackDamageByLevel })} />
          </>
        )}
      </Section>

      <Section title="Ataques básicos (AA)" hint="AA potenciados o armados, efectos al golpear con AA, críticos." used={[draft.aaOnHit, draft.armedAa, draft.armArmedAa, draft.empoweredAa, draft.reduceEmpoweredOnHit.trim() !== '', draft.onAbilityUse, (slot === 'P' && draft.critBonus), (slot === 'P' && draft.critNoDamage), (slot === 'P' && draft.critDoublesPassive)].filter(Boolean).length}>
        <Toggle main on={draft.aaOnHit} label="Daño extra de los AA (on-hit)" disabled={disabled} title="Mientras dura el estado propio / interruptor / buff (o siempre, si se marca), los AA hacen daño extra: % de vida, AD y/o AP" onClick={() => onChange({ aaOnHit: !draft.aaOnHit })} />
        {draft.aaOnHit && (
          <>
            <Field label="Tipo de daño" value={draft.aaOnHitType} placeholder="magic" onChange={aaOnHitType => onChange({ aaOnHitType })} />
            <Field label="% de vida por rango" value={draft.aaOnHitHp} placeholder="3, 3.75, 4.5, 5.25, 6" onChange={aaOnHitHp => onChange({ aaOnHitHp })} />
            <HpSourceSelect label="Tipo de vida" value={draft.aaOnHitHpSource} onChange={aaOnHitHpSource => onChange({ aaOnHitHpSource })} />
            <Field label="% adicional de esa vida por cada 100 AP" value={draft.aaOnHitApPer100} placeholder="1.5" onChange={aaOnHitApPer100 => onChange({ aaOnHitApPer100 })} />
            <Field label="Ratio de AD por rango (0.03 = 3 %)" value={draft.aaOnHitAd} placeholder="0.03, 0.03, 0.03" onChange={aaOnHitAd => onChange({ aaOnHitAd })} />
            <SourceSelect label="Origen del AD" value={draft.aaOnHitAdSource} onChange={aaOnHitAdSource => onChange({ aaOnHitAdSource })} />
            <Field label="Ratio de AP por rango (0.20 = 20 %)" value={draft.aaOnHitAp} placeholder="0.1, 0.15, 0.2, 0.25, 0.3" onChange={aaOnHitAp => onChange({ aaOnHitAp })} />
            <SourceSelect label="Origen del AP" value={draft.aaOnHitApSource} onChange={aaOnHitApSource => onChange({ aaOnHitApSource })} />
            <Toggle on={draft.aaOnHitAlways} label="Siempre (con la habilidad aprendida, sin estado)" disabled={disabled} onClick={() => onChange({ aaOnHitAlways: !draft.aaOnHitAlways })} />
            <Field label="Acumulaciones por objetivo: duración (t.)" value={draft.aaOnHitStackTurns} placeholder="3" onChange={aaOnHitStackTurns => onChange({ aaOnHitStackTurns })} />
            <Field label="Tope de acumulaciones (vacío = sin tope)" value={draft.aaOnHitStackMax} placeholder="8" onChange={aaOnHitStackMax => onChange({ aaOnHitStackMax })} />
          </>
        )}
        <Toggle main on={draft.markOnHit} label="Marca al golpear (p. ej. «Desafiado»)" disabled={disabled} title="Estado con nombre que ponen tus AA y/o ciertas habilidades. No es un control (la tenacidad no lo reduce)." onClick={() => onChange({ markOnHit: !draft.markOnHit })} />
        {draft.markOnHit && (
          <>
            <Field label="Nombre de la marca" value={draft.markOnHitName} placeholder="Desafiado" onChange={markOnHitName => onChange({ markOnHitName })} />
            <Field label="Duración (turnos)" value={draft.markOnHitTurns} placeholder="2" onChange={markOnHitTurns => onChange({ markOnHitTurns })} />
            <Toggle on={draft.markOnHitExclusive} label="Solo un objetivo a la vez (al marcar a otro, se quita del anterior)" disabled={disabled} onClick={() => onChange({ markOnHitExclusive: !draft.markOnHitExclusive })} />
            <Toggle on={draft.markOnHitOnAa} label="La ponen tus AA" disabled={disabled} onClick={() => onChange({ markOnHitOnAa: !draft.markOnHitOnAa })} />
            <Field label="La ponen estas habilidades (nombres, separados por comas)" value={draft.markOnHitFrom} placeholder="El viento se convierte en rayo" onChange={markOnHitFrom => onChange({ markOnHitFrom })} />
            <Field label="Además, si tienes aprendida esta habilidad…" value={draft.markOnHitLearned} placeholder="Guardia de media luna" onChange={markOnHitLearned => onChange({ markOnHitLearned })} />
            {draft.markOnHitLearned.trim() && (
              <>
                <Toggle on={draft.markOnHitLearnedOnAa} label="…también la ponen tus AA" disabled={disabled} onClick={() => onChange({ markOnHitLearnedOnAa: !draft.markOnHitLearnedOnAa })} />
                <Field label="…y estas habilidades (nombres, separados por comas)" value={draft.markOnHitLearnedFrom} placeholder="Carga audaz" onChange={markOnHitLearnedFrom => onChange({ markOnHitLearnedFrom })} />
              </>
            )}
          </>
        )}
        <Toggle main on={draft.armedAa} label="AA armado (daño extra al siguiente AA a campeón)" disabled={disabled} onClick={() => onChange({ armedAa: !draft.armedAa })} />
        {draft.armedAa && (
          <>
            <Field label="Tipo de daño" value={draft.armedAaType} placeholder="magic" onChange={armedAaType => onChange({ armedAaType })} />
            <Field label="Duración al armarlo (turnos, vacío = no caduca solo)" value={draft.armedAaTurns} placeholder="3" onChange={armedAaTurns => onChange({ armedAaTurns })} />
            <Field label="% AD por rango o único" value={draft.armedAaAd} placeholder="0.5" onChange={armedAaAd => onChange({ armedAaAd })} />
            <SourceSelect label="Origen del AD" value={draft.armedAaAdSource} onChange={armedAaAdSource => onChange({ armedAaAdSource })} />
            <Field label="% AP" value={draft.armedAaAp} placeholder="" onChange={armedAaAp => onChange({ armedAaAp })} />
            <SourceSelect label="Origen del AP" value={draft.armedAaApSource} onChange={armedAaApSource => onChange({ armedAaApSource })} />
            <Field label="% de vida por rango" value={draft.armedAaHp} placeholder="8, 8.5, 9, 9.5, 10" onChange={armedAaHp => onChange({ armedAaHp })} />
            <HpSourceSelect label="Tipo de vida" value={draft.armedAaHpSource} onChange={armedAaHpSource => onChange({ armedAaHpSource })} />
            <Field label="% adicional de esa vida por cada 100 AP" value={draft.armedAaApPer100} placeholder="1.5" onChange={armedAaApPer100 => onChange({ armedAaApPer100 })} />
            <Field label="Explota en área a partir del nivel" value={draft.armedAaExplodeFromLevel} placeholder="11" onChange={armedAaExplodeFromLevel => onChange({ armedAaExplodeFromLevel })} />
            <Field label="Estado al impactar" value={draft.armedAaEffectName} placeholder="Ralentización" onChange={armedAaEffectName => onChange({ armedAaEffectName })} />
            <Field label="Estado: valor" value={draft.armedAaEffectValues} placeholder="25" onChange={armedAaEffectValues => onChange({ armedAaEffectValues })} />
            <Field label="Estado: duración (turnos)" value={draft.armedAaEffectDuration} placeholder="1" onChange={armedAaEffectDuration => onChange({ armedAaEffectDuration })} />
            <Toggle on={draft.armedAaEndsSelfStatus} label="Al consumir el AA armado, termina el estado propio de esta habilidad" disabled={disabled} onClick={() => onChange({ armedAaEndsSelfStatus: !draft.armedAaEndsSelfStatus })} />
            <Field label="Daño fijo extra por rango" value={draft.armedAaFlat} placeholder="1.5, 3, 4.5, 6, 7.5" onChange={armedAaFlat => onChange({ armedAaFlat })} />
            <Toggle on={draft.armedAaRefreshOnHit} label="Cada AA armado renueva la duración" disabled={disabled} onClick={() => onChange({ armedAaRefreshOnHit: !draft.armedAaRefreshOnHit })} />
            <Toggle on={draft.armedAaCritScales} label="Si el AA es crítico, el daño extra también critea" disabled={disabled} onClick={() => onChange({ armedAaCritScales: !draft.armedAaCritScales })} />
            <Toggle on={draft.armedAaLockWhileArmed} label="Bloqueada mientras queden AA armados" disabled={disabled} title="Vuelve a estar libre al gastar todos los AA armados o al acabar su duración" onClick={() => onChange({ armedAaLockWhileArmed: !draft.armedAaLockWhileArmed })} />
          </>
        )}
        <Toggle main on={draft.armArmedAa} label="Al usarla, arma el AA armado del portador" disabled={disabled} onClick={() => onChange({ armArmedAa: !draft.armArmedAa })} />
        <Toggle main on={draft.empoweredAa} label="AA potenciado periódico (cura, daño, área; entra en CD)" disabled={disabled} title="El siguiente AA se potencia (cura, % de daño, crítico propio, enemigos cercanos) y entra en CD. Usar habilidades, recibirlas o acertar AA puede reducir ese CD." onClick={() => onChange({ empoweredAa: !draft.empoweredAa })} />
        {draft.empoweredAa && (
          <>
            <Field label="% de cura por tramo o rango" value={draft.empoweredHeal} placeholder="4, 6.6, 9.2, 11.8" onChange={empoweredHeal => onChange({ empoweredHeal })} />
            <Field label="CD tras dispararse (turnos, por tramo o rango)" value={draft.empoweredCd} placeholder="15, 14, 13, 11" onChange={empoweredCd => onChange({ empoweredCd })} />
            <Toggle on={draft.empoweredByLevel} label="Escala por tramo de nivel (1/6/11/16)" disabled={disabled} onClick={() => onChange({ empoweredByLevel: !draft.empoweredByLevel })} />
            <Field label="Al usar una habilidad, quita (turnos)" value={draft.empoweredReduceAbility} placeholder="2" onChange={empoweredReduceAbility => onChange({ empoweredReduceAbility })} />
            <Field label="Al recibir una habilidad, quita (turnos)" value={draft.empoweredReduceStruck} placeholder="2" onChange={empoweredReduceStruck => onChange({ empoweredReduceStruck })} />
            <Field label="No se dispara por encima de este % de vida máx." value={draft.empoweredSkipHp} placeholder="95" onChange={empoweredSkipHp => onChange({ empoweredSkipHp })} />
            <Field label="Daño: el AA hace este % de su daño (por tramo o rango; vacío = normal)" value={draft.empoweredAaDamagePct} placeholder="120" onChange={empoweredAaDamagePct => onChange({ empoweredAaDamagePct })} />
            <Field label="Crítico contra el objetivo principal: este % × DAÑO CRÍT (vacío = el % de arriba × DAÑO CRÍT)" value={draft.empoweredCritPct} placeholder="110" onChange={empoweredCritPct => onChange({ empoweredCritPct })} />
            <Toggle on={draft.empoweredApplyDamage} label="Además aplica el daño de esta habilidad al objetivo del AA" disabled={disabled} onClick={() => onChange({ empoweredApplyDamage: !draft.empoweredApplyDamage })} />
            <Toggle on={draft.empoweredNearby} label="También golpea a enemigos cercanos (se eligen al dispararse)" disabled={disabled} title="Mismo % del daño del AA (sin crítico) a cada enemigo elegido; con «cura por enemigo», cura por cada uno." onClick={() => onChange({ empoweredNearby: !draft.empoweredNearby })} />
            {draft.empoweredNearby && (
              <Field label="Radio del área (casillas)" value={draft.empoweredNearbyRadius} placeholder="2" onChange={empoweredNearbyRadius => onChange({ empoweredNearbyRadius })} />
            )}
            <Field label="Cura plana (por tramo o rango)" value={draft.empoweredHealFlat} placeholder="2.6, 3.72, 4.84, 5.95" onChange={empoweredHealFlat => onChange({ empoweredHealFlat })} />
            {draft.empoweredHealFlat.trim() !== '' && (
              <Toggle on={draft.empoweredHealFlatByLevel} label="Cura plana por tramo de nivel (1/6/11/16)" disabled={disabled} onClick={() => onChange({ empoweredHealFlatByLevel: !draft.empoweredHealFlatByLevel })} />
            )}
            <label className="hab-field">
              <span>Cura: stat del ratio</span>
              <select className="hab-field__input" value={draft.empoweredHealRatioStat} onChange={e => onChange({ empoweredHealRatioStat: e.target.value })}>
                <option value="ap">Tirada de AP</option>
                <option value="ad">Tirada de AD total</option>
                <option value="bonusAd">Tirada de AD bonus</option>
                <option value="hp">Vida máx.</option>
                {(draft.empoweredHealRatioStat === 'apLol' || draft.empoweredHealRatioStat === 'adLol') && (
                  <option value={draft.empoweredHealRatioStat}>{draft.empoweredHealRatioStat === 'apLol' ? 'AP (antiguo: ahora es la tirada de AP)' : 'AD (antiguo: ahora es la tirada de AD)'}</option>
                )}
              </select>
            </label>
            <Field label="Cura: % de esa stat (por rango)" value={draft.empoweredHealRatio} placeholder="30" onChange={empoweredHealRatio => onChange({ empoweredHealRatio })} />
            <Toggle on={draft.empoweredHealLol} label="Cura plana en números del LoL (÷ 10)" disabled={disabled} title="Solo la parte plana: escríbela con números del LoL (13–32) y se divide entre 10. El % de AD / AP es siempre de la tirada de dados (no se divide)." onClick={() => onChange({ empoweredHealLol: !draft.empoweredHealLol })} />
            <Toggle on={draft.empoweredHealPerTarget} label="La cura es por cada enemigo alcanzado" disabled={disabled} onClick={() => onChange({ empoweredHealPerTarget: !draft.empoweredHealPerTarget })} />
            <Field label="Cada AA que acierte (en CD) quita (turnos)" value={draft.empoweredReduceAuto} placeholder="1" onChange={empoweredReduceAuto => onChange({ empoweredReduceAuto })} />
            {draft.empoweredReduceAuto.trim() !== '' && (
              <Toggle on={draft.empoweredReduceAutoChampMon} label="Solo si el AA acierta a un campeón o monstruo (no súbditos)" disabled={disabled} onClick={() => onChange({ empoweredReduceAutoChampMon: !draft.empoweredReduceAutoChampMon })} />
            )}
          </>
        )}
        <Field label="Al acertar a un campeón, quita al CD del AA potenciado (turnos)" value={draft.reduceEmpoweredOnHit} placeholder="2" onChange={reduceEmpoweredOnHit => onChange({ reduceEmpoweredOnHit })} />
        <Toggle main on={draft.onAbilityUse} label="Al usar una habilidad: vel. ataque temporal" disabled={disabled} onClick={() => onChange({ onAbilityUse: !draft.onAbilityUse })} />
          {draft.onAbilityUse && (
            <div className="hab-mechanic-fields">
              <Field label="Turnos" value={draft.onAbilityUseTurns} placeholder="2" onChange={onAbilityUseTurns => onChange({ onAbilityUseTurns })} />
              <Field label="% vel. ataque" value={draft.onAbilityUseAttackSpeed} placeholder="20" onChange={onAbilityUseAttackSpeed => onChange({ onAbilityUseAttackSpeed })} />
            </div>
          )}
        {slot === 'P' && (
          <>
            <Toggle main on={draft.critBonus} label="AA: daño extra por prob. de crítico" disabled={disabled} title="Daño extra = daño del AA × (% por cara × caras de prob. de crítico)" onClick={() => onChange({ critBonus: !draft.critBonus })} />
            {draft.critBonus && (
              <Field label="% de daño extra por cara de prob. de crítico" value={draft.critPctPerFace} placeholder="0 = sin valor" onChange={critPctPerFace => onChange({ critPctPerFace })} />
            )}
            <Toggle main on={draft.critNoDamage} label="Los críticos no hacen daño extra" disabled={disabled} title="Con «Crít.» marcado, el daño no se multiplica por DAÑO CRÍT (AA y habilidades del portador)" onClick={() => onChange({ critNoDamage: !draft.critNoDamage })} />
            <Toggle main on={draft.critDoublesPassive} label="Crítico duplica la ralentización de la pasiva" disabled={disabled} title="Con «Crít.» marcado, el estado de la pasiva se aplica con el valor doble (máx. 99 %)" onClick={() => onChange({ critDoublesPassive: !draft.critDoublesPassive })} />
            <p className="hab-modal__hint">El estado que aplican otras habilidades es el primer efecto de esta pasiva (nombre, valor y duración).</p>
          </>
        )}
      </Section>

      <Section title="Coste, cargas de uso y bloqueo" hint="Cargas en vez de CD, coste de vida o stacks, si gasta la acción, disparos por sector." used={[draft.charges, draft.noAction, draft.costHpMaxPct.trim() !== '', draft.costHpMinCurrentPct.trim() !== '', draft.costStacks, draft.requireStacks, draft.sectorShots, draft.resetSectorShots].filter(Boolean).length}>
        <Toggle main on={draft.charges} label="Cargas de uso (en vez de CD)" disabled={disabled} title="Empieza el combate con N cargas; usar gasta 1; recarga 1 cada X turnos según el rango" onClick={() => onChange({ charges: !draft.charges })} />
        {draft.charges && (
          <>
            <Field label="Cargas al empezar el combate" value={draft.chargesStart} placeholder="= máximo" onChange={chargesStart => onChange({ chargesStart })} />
            <Field label="Máximo de cargas" value={draft.chargesMax} placeholder="2" onChange={chargesMax => onChange({ chargesMax })} />
            <Field label="Recarga 1 carga cada (turnos, por rango)" value={draft.chargesRecharge} placeholder="45, 40, 35, 30, 25" onChange={chargesRecharge => onChange({ chargesRecharge })} />
            <Field label="Cada campeón enemigo alcanzado quita (turnos de recarga)" value={draft.chargesReduce} placeholder="Nada" onChange={chargesReduce => onChange({ chargesReduce })} />
          </>
        )}
        <Toggle main on={draft.noAction} label="No gasta la acción de habilidad" disabled={disabled} onClick={() => onChange({ noAction: !draft.noAction })} />
        <Toggle main on={draft.noEffectLock} label="Se puede usar aunque su efecto siga activo" disabled={disabled} title="Quita el bloqueo «Efecto activo» (por defecto, una habilidad sin CD no se puede repetir mientras dura su efecto)" onClick={() => onChange({ noEffectLock: !draft.noEffectLock })} />
        <Field label="También cuesta este % de la vida máx." value={draft.costHpMaxPct} placeholder="10" onChange={costHpMaxPct => onChange({ costHpMaxPct })} />
        <Field label="No se puede usar por debajo de este % de vida máx." value={draft.costHpMinCurrentPct} placeholder="5" onChange={costHpMinCurrentPct => onChange({ costHpMinCurrentPct })} />
        <Toggle main on={draft.costStacks} label="El coste sube con cada uso reciente" disabled={disabled} onClick={() => onChange({ costStacks: !draft.costStacks })} />
        {draft.costStacks && (
          <>
            <Field label="Coste extra por acumulación" value={draft.costStacksAmount} placeholder="20" onChange={costStacksAmount => onChange({ costStacksAmount })} />
            <Field label="Duración de las acumulaciones (turnos)" value={draft.costStacksTurns} placeholder="4" onChange={costStacksTurns => onChange({ costStacksTurns })} />
            <Field label="Máximo de acumulaciones" value={draft.costStacksMax} placeholder="9" onChange={costStacksMax => onChange({ costStacksMax })} />
          </>
        )}
        <Toggle main on={draft.requireStacks} label="Requiere cargas de otra habilidad" disabled={disabled} title="Solo se puede activar con N cargas del contador de otra habilidad (por su nombre) y, por defecto, las gasta" onClick={() => onChange({ requireStacks: !draft.requireStacks })} />
        {draft.requireStacks && (
          <>
            <Field label="Nombre de la habilidad que tiene las cargas" value={draft.requireStacksFrom} placeholder="Daredevil Impulse" onChange={requireStacksFrom => onChange({ requireStacksFrom })} />
            <Field label="Cargas necesarias" value={draft.requireStacksCount} placeholder="6" onChange={requireStacksCount => onChange({ requireStacksCount })} />
            <Toggle on={draft.requireStacksConsume} label="Las gasta al activarla" disabled={disabled} onClick={() => onChange({ requireStacksConsume: !draft.requireStacksConsume })} />
          </>
        )}
        <Toggle main on={draft.sectorShots} label="Disparos por sector (cada uno con su CD)" disabled={disabled} title="Varios disparos independientes (p. ej. 6 patas). Al acertar un AA, si hay alguno listo, se dispara y entra en su propio CD. La dirección o el cono van a mano." onClick={() => onChange({ sectorShots: !draft.sectorShots })} />
        {draft.sectorShots && (
          <>
            <Field label="Número de sectores" value={draft.sectorShotsCount} placeholder="6" onChange={sectorShotsCount => onChange({ sectorShotsCount })} />
            <Field label="CD de cada disparo (turnos, por rango o tramo)" value={draft.sectorShotsCooldown} placeholder="15, 10, 5, 3" onChange={sectorShotsCooldown => onChange({ sectorShotsCooldown })} />
            <Toggle on={draft.sectorShotsByLevel} label="Escala por tramo de nivel (1/6/11/16)" disabled={disabled} onClick={() => onChange({ sectorShotsByLevel: !draft.sectorShotsByLevel })} />
            <label className="hab-field"><span>Se gastan</span>
              <select value={draft.sectorShotsTrigger} onChange={e => onChange({ sectorShotsTrigger: e.target.value as 'aa' | 'cast' | 'both' })} disabled={disabled}>
                <option value="aa">Al acertar un AA</option>
                <option value="cast">Al usar la habilidad</option>
                <option value="both">AA o al usar la habilidad</option>
              </select>
            </label>
            <Field label="Turnos entre usos (por rango, opcional)" value={draft.sectorShotsGap} placeholder="2, 2, 2, 1, 1" onChange={sectorShotsGap => onChange({ sectorShotsGap })} />
            <Field label="Etiquetas (N, S, E, O)" value={draft.sectorShotsLabels} placeholder="N, S, E, O" onChange={sectorShotsLabels => onChange({ sectorShotsLabels })} />
          </>
        )}
          <Toggle main on={draft.resetSectorShots} label="Reinicia disparos por sector de otra habilidad" disabled={disabled} onClick={() => onChange({ resetSectorShots: !draft.resetSectorShots })} />
          {draft.resetSectorShots && (
            <div className="hab-mechanic-fields">
              <Field label="Habilidad" value={draft.resetSectorShotsFrom} placeholder="Void Surge" onChange={resetSectorShotsFrom => onChange({ resetSectorShotsFrom })} />
              <Field label="Cuántos dispara" value={draft.resetSectorShotsCount} placeholder="1" onChange={resetSectorShotsCount => onChange({ resetSectorShotsCount })} />
              <Toggle on={draft.resetSectorShotsChampionHit} label="Solo si alcanza a un campeón" disabled={disabled} onClick={() => onChange({ resetSectorShotsChampionHit: !draft.resetSectorShotsChampionHit })} />
            </div>
          )}
      </Section>

      <Section title="Cargas por impacto y contadores" hint="Stacks que se acumulan, stacks permanentes y umbrales por nivel." used={[draft.stacks, draft.permanentStacks, draft.grantPermanent, draft.levelThresholds].filter(Boolean).length}>
        <Toggle main on={draft.stacks} label="Cargas (este contador)" disabled={disabled} title="Esta habilidad posee un contador de cargas (p. ej. la pasiva). Se ganan al AA y/o al acertar una habilidad que dañe; duran N turnos y se refrescan" onClick={() => onChange({ stacks: !draft.stacks })} />
        {draft.stacks && (
          <>
            <Field label="Duración de las cargas (turnos, se refresca)" value={draft.stacksTurns} placeholder="2" onChange={stacksTurns => onChange({ stacksTurns })} />
            <Field label="Máximo de cargas" value={draft.stacksMax} placeholder="4" onChange={stacksMax => onChange({ stacksMax })} />
            <Toggle on={draft.stacksOnAa} label="Suma 1 al acertar un AA" disabled={disabled} onClick={() => onChange({ stacksOnAa: !draft.stacksOnAa })} />
            <Toggle on={draft.stacksOnAbilityHit} label="Suma 1 al acertar una habilidad que dañe" disabled={disabled} title="Aunque la habilidad no aplique efectos de impacto (no dispara on-hit de ítems)" onClick={() => onChange({ stacksOnAbilityHit: !draft.stacksOnAbilityHit })} />
            <Toggle on={draft.stacksOnChampionTakedown} label="Suma 1 al derribar a un campeón o jugador" disabled={disabled} onClick={() => onChange({ stacksOnChampionTakedown: !draft.stacksOnChampionTakedown })} />
            <Toggle on={draft.stacksOnNonChampionKill} label="Suma 1 al derribar un súbdito, monstruo u otro no campeón" disabled={disabled} onClick={() => onChange({ stacksOnNonChampionKill: !draft.stacksOnNonChampionKill })} />
            <Field label="También suma 1 al acertar con estas habilidades (nombres, separados por comas)" value={draft.stacksFromAbilities} placeholder="Vault Breaker" onChange={stacksFromAbilities => onChange({ stacksFromAbilities })} />
            {draft.stacksFromAbilities.trim() && <Field label="Cargas por cada uso de esas habilidades (vacío = 1)" value={draft.stacksFromAbilitiesStacks} placeholder="2" onChange={stacksFromAbilitiesStacks => onChange({ stacksFromAbilitiesStacks })} />}
            <Toggle on={draft.stacksOnMaxAdFromHit} label="Al completar las cargas, el % de AD usa la tirada de AD del golpe que las completa" disabled={disabled} title="Sin esto, se hace una tirada nueva de AD" onClick={() => onChange({ stacksOnMaxAdFromHit: !draft.stacksOnMaxAdFromHit })} />
            <Toggle on={draft.stacksPerTarget} label="Suma 1 por cada enemigo alcanzado (no 1 por uso)" disabled={disabled} onClick={() => onChange({ stacksPerTarget: !draft.stacksPerTarget })} />
            <Toggle on={!draft.stacksRequiresDamage} label="También cuenta si la habilidad no hace daño" disabled={disabled} title="Por defecto solo suma si la habilidad ha infligido daño" onClick={() => onChange({ stacksRequiresDamage: !draft.stacksRequiresDamage })} />
            <Field label="Stat por carga (vacío = sin bonus)" value={draft.stacksStat} placeholder="atkSpePct" onChange={stacksStat => onChange({ stacksStat })} />
            <Field label="Valor de esa stat por carga (por rango)" value={draft.stacksPerStack} placeholder="10" onChange={stacksPerStack => onChange({ stacksPerStack })} />
            <Field label="Cargas de este contador para poder activarla (opcional, las gasta)" value={draft.stacksRequired} placeholder="Sin requisito" onChange={stacksRequired => onChange({ stacksRequired })} />
            <Toggle on={draft.stacksOnChampionCc} label="Suma al aplicar un control de masas a un campeón" disabled={disabled} title="Aturdimiento, lanzado al aire, empuje y otros CC conocidos. +1 por campeón si también está «por cada enemigo alcanzado»" onClick={() => onChange({ stacksOnChampionCc: !draft.stacksOnChampionCc })} />
            <Toggle on={draft.stacksConsumeAtMax} label="Al llegar al máximo, gasta las cargas" disabled={disabled} onClick={() => onChange({ stacksConsumeAtMax: !draft.stacksConsumeAtMax })} />
            <Field label="Tras la cura al máximo, intervalo (turnos; aún se pueden ganar cargas)" value={draft.stacksOnMaxCooldown} placeholder="Sin intervalo" onChange={stacksOnMaxCooldown => onChange({ stacksOnMaxCooldown })} />
            <Field label="Al máximo, cura propia (ratio por rango o único)" value={draft.stacksOnMaxHealSelf} placeholder="5" onChange={stacksOnMaxHealSelf => onChange({ stacksOnMaxHealSelf })} />
            <Field label="Stat de esa cura propia (hp, ap…)" value={draft.stacksOnMaxHealSelfStat} placeholder="hp" onChange={stacksOnMaxHealSelfStat => onChange({ stacksOnMaxHealSelfStat })} />
            <Field label="Al máximo, cura a aliados (ratio por rango o único)" value={draft.stacksOnMaxHealAlly} placeholder="7" onChange={stacksOnMaxHealAlly => onChange({ stacksOnMaxHealAlly })} />
            <Field label="Stat de esa cura a aliados (hp, ap…)" value={draft.stacksOnMaxHealAllyStat} placeholder="hp" onChange={stacksOnMaxHealAllyStat => onChange({ stacksOnMaxHealAllyStat })} />
            <Field label="Al máximo, cura plana (por rango o tramo de nivel)" value={draft.stacksOnMaxHealFlat} placeholder="7, 10.5, 14, 17.6" onChange={stacksOnMaxHealFlat => onChange({ stacksOnMaxHealFlat })} />
            <Toggle on={draft.stacksOnMaxHealFlatByLevel} label="La cura plana al máximo usa tramos de nivel (1/6/11/16)" disabled={disabled} onClick={() => onChange({ stacksOnMaxHealFlatByLevel: !draft.stacksOnMaxHealFlatByLevel })} />
            <Toggle on={draft.stacksOnMaxHealAlliesToo} label="La cura al máximo también va a los aliados" disabled={disabled} onClick={() => onChange({ stacksOnMaxHealAlliesToo: !draft.stacksOnMaxHealAlliesToo })} />
            <Toggle on={draft.stacksOnMaxStatus} label="Al máximo, bonus de stat (Exaltada / similar)" disabled={disabled} title="Mientras las cargas estén al máximo, concede un bonus de stat que se quita al bajar" onClick={() => onChange({ stacksOnMaxStatus: !draft.stacksOnMaxStatus })} />
            {draft.stacksOnMaxStatus && (
              <>
                <Field label="Nombre del estado al máximo" value={draft.stacksOnMaxStatusName} placeholder="Exaltada" onChange={stacksOnMaxStatusName => onChange({ stacksOnMaxStatusName })} />
                <Field label="Stat del bonus (p. ej. spe)" value={draft.stacksOnMaxStatusStat} placeholder="spe" onChange={stacksOnMaxStatusStat => onChange({ stacksOnMaxStatusStat })} />
                <Field label="Cantidad plana (vacío = ninguna)" value={draft.stacksOnMaxStatusAmount} placeholder="" onChange={stacksOnMaxStatusAmount => onChange({ stacksOnMaxStatusAmount })} />
                <Field label="% de esa stat (vacío = ninguno)" value={draft.stacksOnMaxStatusPct} placeholder="10" onChange={stacksOnMaxStatusPct => onChange({ stacksOnMaxStatusPct })} />
              </>
            )}
            <Toggle on={draft.stacksArmArmedAaAtMax} label="Al llegar al máximo, arma el AA armado" disabled={disabled} onClick={() => onChange({ stacksArmArmedAaAtMax: !draft.stacksArmArmedAaAtMax })} />
            <Field label="Duración de ese AA armado (turnos)" value={draft.stacksArmArmedAaTurns} placeholder="No caduca solo" onChange={stacksArmArmedAaTurns => onChange({ stacksArmArmedAaTurns })} />
          </>
        )}
        <Toggle main on={draft.permanentStacks} label="Cargas permanentes (ficha)" disabled={disabled} title="Se guardan en la ficha del jugador (clave ability:<nombre>, como las cargas permanentes de ítems). Sobreviven entre combates. En un campeón o NPC solo duran ese combate." onClick={() => onChange({ permanentStacks: !draft.permanentStacks })} />
        {draft.permanentStacks && (
          <>
          <Toggle on={draft.permanentOnChampionHit} label="Suma 1 por cada campeón enemigo único alcanzado con una habilidad que dañe" disabled={disabled} onClick={() => onChange({ permanentOnChampionHit: !draft.permanentOnChampionHit })} />
          <Toggle on={draft.permanentOnTakedown} label="También al derribar" disabled={disabled} onClick={() => onChange({ permanentOnTakedown: !draft.permanentOnTakedown })} />
          {draft.permanentOnTakedown && (
            <div className="hab-mechanic-fields">
              <Field label="Por derribo de campeón" value={draft.permanentTakedownChampion} placeholder="2" onChange={permanentTakedownChampion => onChange({ permanentTakedownChampion })} />
              <Field label="Por derribo que no es campeón" value={draft.permanentTakedownOther} placeholder="1" onChange={permanentTakedownOther => onChange({ permanentTakedownOther })} />
            </div>
          )}
          <Field label="Stat por acumulación (vacío = solo el contador)" value={draft.permanentStat} placeholder="atkSpePct" onChange={permanentStat => onChange({ permanentStat })} />
          <Field label="Valor por acumulación (por rango o tramo)" value={draft.permanentPerStack} placeholder="0.1, 0.66, 1.22, 1.78" onChange={permanentPerStack => onChange({ permanentPerStack })} />
          <Toggle on={draft.permanentByLevel} label="Escala por tramo de nivel (1/6/11/16)" disabled={disabled} onClick={() => onChange({ permanentByLevel: !draft.permanentByLevel })} />
          </>
        )}
        <Toggle main on={draft.grantPermanent} label="Concede cargas permanentes de otra habilidad" disabled={disabled} title="Al usarla y dañar, suma cargas al contador permanente de otra habilidad (por su nombre)" onClick={() => onChange({ grantPermanent: !draft.grantPermanent })} />
        {draft.grantPermanent && (
          <>
            <Field label="Nombre de la habilidad que tiene el contador" value={draft.grantPermanentFrom} placeholder="Dragon Practice" onChange={grantPermanentFrom => onChange({ grantPermanentFrom })} />
            <Field label="Máximo por lanzamiento (vacío = 1 por campeón único)" value={draft.grantPermanentMax} placeholder="Sin tope por lanzamiento" onChange={grantPermanentMax => onChange({ grantPermanentMax })} />
            <Toggle on={draft.grantPermanentOnKill} label="También +1 al derribar súbditos o monstruos" disabled={disabled} onClick={() => onChange({ grantPermanentOnKill: !draft.grantPermanentOnKill })} />
            <Toggle on={draft.grantPermanentPerConsumed} label="Concede tantas como cargas consumidas en este uso" disabled={disabled} onClick={() => onChange({ grantPermanentPerConsumed: !draft.grantPermanentPerConsumed })} />
          </>
        )}
        <Toggle main on={draft.levelThresholds} label="Mejoras por nivel de campeón" disabled={disabled} title="Al alcanzar un nivel, suma alcance, desbloquea una oleada al AA o deja las cargas al máximo de forma permanente" onClick={() => onChange({ levelThresholds: !draft.levelThresholds })} />
        {draft.levelThresholds && (
          <>
            {(draft.levelThresholdRows.length ? draft.levelThresholdRows : [blankLevelThreshold()]).map((row, index) => (
              <div key={index} className="hab-mechanic-fields">
                <Field label={`Umbral ${index + 1}: nivel`} value={row.level} placeholder="6" onChange={level => onChange({ levelThresholdRows: patchThresholdRow(draft.levelThresholdRows, index, { level }) })} />
                <Field label="Nombre" value={row.name} placeholder="Alzada" onChange={name => onChange({ levelThresholdRows: patchThresholdRow(draft.levelThresholdRows, index, { name }) })} />
                <Field label="Casillas de alcance (bonus)" value={row.rangeBonus} placeholder="2" onChange={rangeBonus => onChange({ levelThresholdRows: patchThresholdRow(draft.levelThresholdRows, index, { rangeBonus }) })} />
                <Toggle on={row.permanentMaxStacks} label="Cargas permanentes al máximo" disabled={disabled} onClick={() => onChange({ levelThresholdRows: patchThresholdRow(draft.levelThresholdRows, index, { permanentMaxStacks: !row.permanentMaxStacks }) })} />
                <label className="hab-field">
                  <span>Oleada al AA: tipo</span>
                  <select className="hab-field__input" value={row.waveType} disabled={disabled} onChange={event => onChange({ levelThresholdRows: patchThresholdRow(draft.levelThresholdRows, index, { waveType: event.target.value as LevelThresholdDraft['waveType'] }) })}>
                    <option value="">(sin oleada / hereda)</option>
                    <option value="magic">Mágico</option>
                    <option value="true">Verdadero</option>
                    <option value="physical">Físico</option>
                  </select>
                </label>
                <Field label="Oleada: ratio AD" value={row.waveAd} placeholder="0.1" onChange={waveAd => onChange({ levelThresholdRows: patchThresholdRow(draft.levelThresholdRows, index, { waveAd }) })} />
                <SourceSelect label="Oleada: origen AD" value={row.waveAdSource} onChange={waveAdSource => onChange({ levelThresholdRows: patchThresholdRow(draft.levelThresholdRows, index, { waveAdSource }) })} />
                <Field label="Oleada: ratio AP" value={row.waveAp} placeholder="0.25" onChange={waveAp => onChange({ levelThresholdRows: patchThresholdRow(draft.levelThresholdRows, index, { waveAp }) })} />
                <SourceSelect label="Oleada: origen AP" value={row.waveApSource} onChange={waveApSource => onChange({ levelThresholdRows: patchThresholdRow(draft.levelThresholdRows, index, { waveApSource }) })} />
                <Toggle on={row.waveRequiresMaxStacks} label="La oleada exige cargas al máximo" disabled={disabled} onClick={() => onChange({ levelThresholdRows: patchThresholdRow(draft.levelThresholdRows, index, { waveRequiresMaxStacks: !row.waveRequiresMaxStacks }) })} />
              </div>
            ))}
            <button type="button" className="hab-learned" disabled={disabled} onClick={() => onChange({ levelThresholdRows: [...(draft.levelThresholdRows.length ? draft.levelThresholdRows : [blankLevelThreshold()]), blankLevelThreshold()] })}>
              Añadir umbral
            </button>
          </>
        )}
      </Section>

      <Section title="Pasiva, derribos y evolución" hint="Aprendida, escudo innato, efectos al derribar o morir, evoluciones." used={[draft.learned, draft.condStats, draft.innate, draft.takedownHeal, draft.recastOnTakedown, draft.deathBurst, draft.evolutions, draft.evolve].filter(Boolean).length}>
        <Toggle main on={draft.learned} label="Pasiva por tenerla aprendida" disabled={disabled} title="Bonus de stat siempre activo mientras la tenga aprendida (rango ≥ 1), valor por rango" onClick={() => onChange({ learned: !draft.learned })} />
        {draft.learned && (
          <>
            <label className="hab-field">
              <span>Stat</span>
              <select value={draft.learnedStat} onChange={e => onChange({ learnedStat: e.target.value })}>
                {STAT_COLUMNS.map(column => <option key={column.key} value={column.key}>{column.title}</option>)}
              </select>
            </label>
            <Field label="Valor por rango" value={draft.learnedValues} placeholder="20, 22, 25, 27, 30" onChange={learnedValues => onChange({ learnedValues })} />
          </>
        )}
        <Toggle main on={draft.allyAura} label="Aura al usarla (a ti y a aliados elegidos)" disabled={disabled} title="Al usarla, bonus de stat por rango durante N turnos al portador y a los campeones aliados que se elijan; otra igual la renueva (no se acumula)" onClick={() => onChange({ allyAura: !draft.allyAura })} />
        {draft.allyAura && (
          <>
            <Field label="Nombre del aura" value={draft.allyAuraName} placeholder="Estandarte demaciano" onChange={allyAuraName => onChange({ allyAuraName })} />
            <Field label="Turnos" value={draft.allyAuraTurns} placeholder="4" onChange={allyAuraTurns => onChange({ allyAuraTurns })} />
            <Field label="Alcance (casillas, guía)" value={draft.allyAuraRange} placeholder="5" onChange={allyAuraRange => onChange({ allyAuraRange })} />
            <label className="hab-field">
              <span>Stat</span>
              <select value={draft.allyAuraStat} onChange={e => onChange({ allyAuraStat: e.target.value })}>
                {STAT_COLUMNS.map(column => <option key={column.key} value={column.key}>{column.title}</option>)}
              </select>
            </label>
            <Field label="Valor por rango" value={draft.allyAuraValues} placeholder="20, 22.5, 25, 27.5, 30" onChange={allyAuraValues => onChange({ allyAuraValues })} />
            <Toggle on={draft.allyAuraSelf} label="Tú también puedes recibirla (sales en la lista, marcado)" disabled={disabled} onClick={() => onChange({ allyAuraSelf: !draft.allyAuraSelf })} />
          </>
        )}
        <Toggle main on={draft.condStats} label="Pasiva condicional (botón activar / quitar)" disabled={disabled} title="Mientras se cumpla una condición que marca el GM (p. ej. enemigo con miedo cerca), bonus de stat por rango hasta quitarlo" onClick={() => onChange({ condStats: !draft.condStats })} />
        {draft.condStats && (
          <>
            <Field label="Condición (texto del botón)" value={draft.condStatsLabel} placeholder="Enemigo con miedo cerca (5 casillas)" onChange={condStatsLabel => onChange({ condStatsLabel })} />
            <label className="hab-field">
              <span>Stat</span>
              <select value={draft.condStatsStat} onChange={e => onChange({ condStatsStat: e.target.value })}>
                {STAT_COLUMNS.map(column => <option key={column.key} value={column.key}>{column.title}</option>)}
              </select>
            </label>
            <Field label="Valor por rango" value={draft.condStatsValues} placeholder="90" onChange={condStatsValues => onChange({ condStatsValues })} />
            <Toggle on={draft.condStatsPct} label="El valor es % de la stat actual (al activarla)" disabled={disabled} onClick={() => onChange({ condStatsPct: !draft.condStatsPct })} />
            <Field label="Estado a buscar en enemigos (solo aviso, opcional)" value={draft.condStatsHint} placeholder="Miedo" onChange={condStatsHint => onChange({ condStatsHint })} />
          </>
        )}
        <Toggle main on={draft.innate} label="Escudo automático (CD al romperse)" disabled={disabled} title="Empieza el combate con el escudo; al romperse, CD; al acabar el CD vuelve solo" onClick={() => onChange({ innate: !draft.innate })} />
        {draft.innate && (
          <>
            <Field label="Base plana (por rango / tramo)" value={draft.innateFlat} placeholder="6, 15.6, 28.8, 45" onChange={innateFlat => onChange({ innateFlat })} />
            <PoolStatSelect label="Escala con" value={draft.innateStat} onChange={innateStat => onChange({ innateStat })} />
            <Field label="% por rango / tramo" value={draft.innateValues} placeholder="85, 90, 95, 100" onChange={innateValues => onChange({ innateValues })} />
            <Field label="CD al romperse (turnos, por rango / tramo)" value={draft.innateCd} placeholder="20, 16, 13, 9" onChange={innateCd => onChange({ innateCd })} />
            <Field label="CD menos por enemigo alcanzado (turnos)" value={draft.innateReduce} placeholder="0.5" onChange={innateReduce => onChange({ innateReduce })} />
          </>
        )}
        <Toggle main on={draft.takedownHeal} label="Al derribar, cura al portador" disabled={disabled} onClick={() => onChange({ takedownHeal: !draft.takedownHeal })} />
        {draft.takedownHeal && (
          <>
            <Field label="Cura al derribar: base plana (por rango o tramo)" value={draft.takedownHealFlat} placeholder="15, 20.3, 25.6, 30.9" onChange={takedownHealFlat => onChange({ takedownHealFlat })} />
            <Toggle on={draft.takedownHealFlatByLevel} label="La base plana usa tramos de nivel (1/6/11/16)" disabled={disabled} onClick={() => onChange({ takedownHealFlatByLevel: !draft.takedownHealFlatByLevel })} />
            <Field label="Cura al derribar: % AP" value={draft.takedownHealAp} placeholder="30" onChange={takedownHealAp => onChange({ takedownHealAp })} />
            <Toggle on={draft.takedownHealChampion} label="Solo al derribar a un campeón o jugador" disabled={disabled} onClick={() => onChange({ takedownHealChampion: !draft.takedownHealChampion })} />
          </>
        )}
        <Toggle main on={draft.recastOnTakedown} label="Recast al matar / asistir" disabled={disabled} onClick={() => onChange({ recastOnTakedown: !draft.recastOnTakedown })} />
        {draft.recastOnTakedown && (
          <>
            <Field label="Recast al matar: veces" value={draft.recastOnTakedownTimes} placeholder="1" onChange={recastOnTakedownTimes => onChange({ recastOnTakedownTimes })} />
            <Field label="Recast al matar: turnos (0 = hasta usarlo)" value={draft.recastOnTakedownTurns} placeholder="0" onChange={recastOnTakedownTurns => onChange({ recastOnTakedownTurns })} />
            <Field label="Máximo de recasts almacenados (vacío = sin tope)" value={draft.recastOnTakedownMax} placeholder="3" onChange={recastOnTakedownMax => onChange({ recastOnTakedownMax })} />
            <Toggle on={draft.recastOnTakedownChampion} label="Solo cuenta derribar a un campeón o jugador" disabled={disabled} onClick={() => onChange({ recastOnTakedownChampion: !draft.recastOnTakedownChampion })} />
            <Toggle on={draft.recastOnTakedownManaOnly} label="Reuso pagando maná (no gasta habilidad del turno; se salta el bloqueo por su efecto)" disabled={disabled} title="Sin esto es un recast gratis (sin maná) que sí gasta habilidad del turno." onClick={() => onChange({ recastOnTakedownManaOnly: !draft.recastOnTakedownManaOnly })} />
          </>
        )}
        <Toggle main on={draft.deathBurst} label="Al morir: estado y explosión" disabled={disabled} onClick={() => onChange({ deathBurst: !draft.deathBurst })} />
        {draft.deathBurst && (
          <>
            <Field label="Nombre del estado" value={draft.deathBurstName} placeholder="Icathian Surprise" onChange={deathBurstName => onChange({ deathBurstName })} />
            <Field label="Duración (turnos)" value={draft.deathBurstTurns} placeholder="2" onChange={deathBurstTurns => onChange({ deathBurstTurns })} />
            <Field label="% de SPE (opcional)" value={draft.deathBurstPct} placeholder="50" onChange={deathBurstPct => onChange({ deathBurstPct })} />
          </>
        )}
        <Toggle main on={draft.evolutions} label="Concede huecos de evolución permanente" disabled={disabled} title="Normalmente la R: 1, 2, 3 huecos según el rango" onClick={() => onChange({ evolutions: !draft.evolutions })} />
        {draft.evolutions && (
          <Field label="Huecos por rango" value={draft.evolutionsSlots} placeholder="1, 2, 3" onChange={evolutionsSlots => onChange({ evolutionsSlots })} />
        )}
        <Toggle main on={draft.evolve} label="Se puede evolucionar (forma permanente)" disabled={disabled} onClick={() => onChange({ evolve: !draft.evolve })} />
        {draft.evolve && (
          <>
            <Field label="Nombre de la evolución" value={draft.evolveName} placeholder="Reaper Claws" onChange={evolveName => onChange({ evolveName })} />
            <Field label="Efecto al evolucionar (nombre)" value={draft.evolveEffectName} placeholder="Ralentización" onChange={evolveEffectName => onChange({ evolveEffectName })} />
            <Field label="Efecto: valores" value={draft.evolveEffectValues} placeholder="40" onChange={evolveEffectValues => onChange({ evolveEffectValues })} />
            <Field label="Efecto: duración (turnos)" value={draft.evolveEffectDuration} placeholder="2" onChange={evolveEffectDuration => onChange({ evolveEffectDuration })} />
            <label className="hab-field">
              <span>Efecto: objetivo</span>
              <select className="hab-field__input" value={draft.evolveEffectTarget} disabled={disabled} onChange={event => onChange({ evolveEffectTarget: event.target.value as 'self' | 'enemy' })}>
                <option value="self">Portador</option>
                <option value="enemy">Enemigo</option>
              </select>
            </label>
            <Field label="Recast al evolucionar: veces" value={draft.evolveRecastTimes} placeholder="2" onChange={evolveRecastTimes => onChange({ evolveRecastTimes })} />
            <Field label="Recast al evolucionar: turnos (0 = hasta usarlo)" value={draft.evolveRecastTurns} placeholder="6" onChange={evolveRecastTurns => onChange({ evolveRecastTurns })} />
            <Field label="Aislado al evolucionar: multiplicador" value={draft.evolveIsolatedMultiplier} placeholder="" onChange={evolveIsolatedMultiplier => onChange({ evolveIsolatedMultiplier })} />
            <Field label="Aislado al evolucionar: ralentización %" value={draft.evolveIsolatedSlowPct} placeholder="60" onChange={evolveIsolatedSlowPct => onChange({ evolveIsolatedSlowPct })} />
            <Field label="Recast al matar (evolución): veces" value={draft.evolveRecastOnTakedownTimes} placeholder="1" onChange={evolveRecastOnTakedownTimes => onChange({ evolveRecastOnTakedownTimes })} />
            <Field label="Recast al matar (evolución): turnos (0 = hasta usarlo)" value={draft.evolveRecastOnTakedownTurns} placeholder="0" onChange={evolveRecastOnTakedownTurns => onChange({ evolveRecastOnTakedownTurns })} />
          </>
        )}
      </Section>

      {slot === 'P' && (
        <Section title="Versión reducida (kit incompleto)" hint="Si el player lleva esta pasiva sin tener todas las habilidades de su campeón (P + Q/W/E/R), va reducida. Sin tocar nada: valores al 50 % y solo un objetivo." used={draft.reducedKitMode === 'default' ? 0 : 1}>
          <label className="hab-field">
            <span>Con el kit incompleto</span>
            <select className="hab-field__input" value={draft.reducedKitMode} disabled={disabled} onChange={e => onChange({ reducedKitMode: e.target.value as MechanicsDraft['reducedKitMode'] })}>
              <option value="default">Por defecto (valores al 50 %, solo un objetivo)</option>
              <option value="custom">Personalizada</option>
              <option value="off">Sin reducir (siempre al 100 %)</option>
            </select>
          </label>
          {draft.reducedKitMode === 'custom' && (
            <>
              <Field label="% de los valores (daño, curación, escudo, stats…)" value={draft.reducedKitValuePct} placeholder="50" onChange={reducedKitValuePct => onChange({ reducedKitValuePct })} />
              <Toggle on={draft.reducedKitSingleTarget} label="Área → un solo objetivo" disabled={disabled} title="Quita el área, los objetivos cercanos / extra, «todos los enemigos» y las cadenas" onClick={() => onChange({ reducedKitSingleTarget: !draft.reducedKitSingleTarget })} />
              <Field label="% de las duraciones en turnos (mín. 1)" value={draft.reducedKitDurationPct} placeholder="100" onChange={reducedKitDurationPct => onChange({ reducedKitDurationPct })} />
              <Field label="% de las cargas máximas (mín. 1)" value={draft.reducedKitStacksPct} placeholder="100" onChange={reducedKitStacksPct => onChange({ reducedKitStacksPct })} />
              <Field label="% de los enfriamientos (100–300; 150 = un 50 % más largos)" value={draft.reducedKitCooldownPct} placeholder="100" onChange={reducedKitCooldownPct => onChange({ reducedKitCooldownPct })} />
              <Field label="Nota: qué más cambia (a mano)" value={draft.reducedKitNote} placeholder="Sin curación" onChange={reducedKitNote => onChange({ reducedKitNote })} />
            </>
          )}
        </Section>
      )}

      <Section title="Avanzado: rasgos de combate" hint="Captura, auras, Duro, R enemiga, marcas de AA, estados al entrar… Valen para NPCs, campeones y jugadores." used={[draft.combatTraits != null].filter(Boolean).length}>
          <p className="hab-modal__hint">Captura, auras, Duro, R enemiga, marcas de AA, estados al entrar… Valen para NPCs, campeones y jugadores.</p>
          <CombatTraitsFields
            value={draft.combatTraits}
            disabled={disabled}
            onChange={combatTraits => onChange({ combatTraits })}
          />
      </Section>
    </div>
  );
}


function CombatTraitsFields({ value, disabled, onChange }: { value: CombatTraits | null; disabled?: boolean; onChange: (value: CombatTraits | null) => void }) {
  const traits = value ?? {};
  const set = (patch: Partial<CombatTraits> | null) => {
    if (patch === null) { onChange(null); return; }
    const next = { ...traits, ...patch };
    const keys = Object.keys(next).filter(key => {
      const entry = next[key as keyof CombatTraits];
      return entry != null && (typeof entry !== 'object' || Object.keys(entry as object).length > 0);
    });
    onChange(keys.length ? next : null);
  };
  const num = (raw: string, fallback?: number): number | undefined => {
    const text = raw.trim();
    if (!text) return fallback;
    const value = Number(text.replace(',', '.'));
    return Number.isFinite(value) ? value : fallback;
  };
  return (
    <div className="hab-modal__block">
      <label className="hab-field"><span>Captura: nombre del estado</span>
        <input disabled={disabled} value={traits.capture?.name ?? ''} placeholder="Detenido" onChange={e => set({ capture: e.target.value.trim() ? { name: e.target.value.trim() } : undefined })} />
      </label>
      <label className="hab-field"><span>Al empezar el combate: estado</span>
        <input disabled={disabled} value={traits.combatStart?.statusName ?? ''} placeholder="Silenciado" onChange={e => {
          const name = e.target.value.trim();
          set({ combatStart: name ? { statusName: name, turns: traits.combatStart?.turns ?? 2, pick: 'enemy', count: traits.combatStart?.count ?? 1 } : undefined });
        }} />
      </label>
      {traits.combatStart && (
        <label className="hab-field"><span>Turnos del estado inicial</span>
          <input disabled={disabled} value={String(traits.combatStart.turns ?? '')} onChange={e => set({ combatStart: { ...traits.combatStart!, turns: num(e.target.value, 2) ?? 2 } })} />
        </label>
      )}
      <label className="hab-field"><span>Al entrar: estado (aliados / uno / enemigos)</span>
        <input disabled={disabled} value={traits.combatEntry?.statusName ?? ''} placeholder="Fantasmal" onChange={e => {
          const name = e.target.value.trim();
          set({ combatEntry: name ? { statusName: name, appliesTo: traits.combatEntry?.appliesTo ?? 'allies', turns: traits.combatEntry?.turns } : undefined });
        }} />
      </label>
      {traits.combatEntry && (
        <label className="hab-field"><span>A quién (allies / self / enemies)</span>
          <input disabled={disabled} value={traits.combatEntry.appliesTo} onChange={e => {
            const appliesTo = e.target.value.trim() === 'self' || e.target.value.trim() === 'enemies' ? e.target.value.trim() as 'self' | 'enemies' : 'allies';
            set({ combatEntry: { ...traits.combatEntry!, appliesTo } });
          }} />
        </label>
      )}
      <label className="hab-field"><span>Duro: reducción plana por golpe</span>
        <input disabled={disabled} value={traits.tough?.flat != null ? String(traits.tough.flat) : ''} placeholder="1" onChange={e => {
          const flat = num(e.target.value);
          set({ tough: flat ? { ...(traits.tough ?? { flat }), flat, name: traits.tough?.name ?? 'Duro' } : undefined });
        }} />
      </label>
      {traits.tough && (
        <>
          <label className="combat-crit-toggle">
            <input type="checkbox" disabled={disabled} checked={!!traits.tough.auraAllies} onChange={e => set({ tough: { ...traits.tough!, auraAllies: e.target.checked || undefined } })} />
            Los aliados también son Duros
          </label>
          <label className="hab-field"><span>Aliado que sobrevive: +ataques / +CA / +MR</span>
            <input disabled={disabled} value={traits.tough.onAllySurvive ? `${traits.tough.onAllySurvive.atkSpe ?? 0}/${traits.tough.onAllySurvive.ac ?? 0}/${traits.tough.onAllySurvive.mr ?? 0}` : ''} placeholder="1/1/0,25" onChange={e => {
              const raw = e.target.value.trim();
              if (!raw) { const { onAllySurvive: _drop, ...rest } = traits.tough!; set({ tough: rest }); return; }
              const [atk, ac, mr] = raw.split(/[/ ,]+/).map(part => Number(part.replace(',', '.')));
              set({ tough: { ...traits.tough!, onAllySurvive: { atkSpe: Number.isFinite(atk) ? atk : 1, ac: Number.isFinite(ac) ? ac : 1, ...(Number.isFinite(mr) && mr !== 0 ? { mr } : {}) } } });
            }} />
          </label>
        </>
      )}
      <label className="hab-field"><span>Aura: radio / etiqueta / habilidades (p. ej. 3 / Aura del Junior / -1)</span>
        <input disabled={disabled} value={traits.aura ? `${traits.aura.range}|${traits.aura.label ?? ''}|${traits.aura.abSpe ?? ''}` : ''} placeholder="3|En el aura del Junior|-1" onChange={e => {
          const raw = e.target.value.trim();
          if (!raw) { set({ aura: undefined }); return; }
          const [range, label, ab] = raw.split('|');
          const prev = traits.aura;
          set({ aura: { range: num(range, 3) ?? 3, label: (label ?? '').trim() || undefined, abSpe: num(ab ?? ''), minAbSpe: prev?.minAbSpe ?? 1, manaCost: prev?.manaCost, manaCostPct: prev?.manaCostPct } });
        }} />
      </label>
      <label className="hab-field"><span>Aura: % extra de coste de maná (p. ej. 50 = un 50 % más, ambos bandos)</span>
        <input disabled={disabled} value={traits.aura?.manaCostPct != null ? String(traits.aura.manaCostPct) : ''} placeholder="50" onChange={e => {
          const prev = traits.aura ?? { range: 3 };
          const pct = num(e.target.value);
          set({ aura: { ...prev, range: prev.range || 3, manaCostPct: pct } });
        }} />
      </label>
      <label className="hab-field"><span>Aviso al morir</span>
        <input disabled={disabled} value={traits.deathNotice?.text ?? ''} placeholder="Suelta el objeto (a mano)" onChange={e => set({ deathNotice: e.target.value.trim() ? { text: e.target.value.trim() } : undefined })} />
      </label>
      <label className="hab-field"><span>Desafío: nombre del estado</span>
        <input disabled={disabled} value={traits.challenge?.statusName ?? ''} placeholder="Desafío" onChange={e => set({ challenge: e.target.value.trim() ? { statusName: e.target.value.trim(), turns: traits.challenge?.turns ?? 99 } : undefined })} />
      </label>
      <label className="hab-field"><span>Marca de AA: nombre/máx/daño/estado (Pesadilla|3|4|Asustado)</span>
        <input disabled={disabled} value={traits.aaMark ? `${traits.aaMark.name}|${traits.aaMark.max}|${traits.aaMark.damage ?? ''}|${traits.aaMark.status ?? ''}` : ''} placeholder="Pesadilla|3|4|Asustado" onChange={e => {
          const raw = e.target.value.trim();
          if (!raw) { set({ aaMark: undefined }); return; }
          const [name, max, dmg, status] = raw.split('|');
          set({ aaMark: { name: (name ?? 'Marca').trim() || 'Marca', max: num(max, 3) ?? 3, consume: true, damage: num(dmg), status: (status ?? '').trim() || undefined, statusTurns: 1 } });
        }} />
      </label>
      <label className="hab-field"><span>R enemiga: +ataques/+CA/+MR / desafío / cargas (1/1/0,25/sí/1)</span>
        <input disabled={disabled} value={traits.onEnemyUltimate ? `${traits.onEnemyUltimate.atkSpe ?? 0}/${traits.onEnemyUltimate.ac ?? 0}/${traits.onEnemyUltimate.mr ?? 0}/${traits.onEnemyUltimate.taunt ? 'sí' : 'no'}/${traits.onEnemyUltimate.grantCharges ?? ''}` : ''} placeholder="1/1/0,25/sí/1" onChange={e => {
          const raw = e.target.value.trim();
          if (!raw) { set({ onEnemyUltimate: undefined }); return; }
          const parts = raw.split('/');
          const [atk, ac, mr, taunt, charges] = parts.length >= 5 ? parts : [parts[0], parts[1], '', parts[2], parts[3]];
          const prev = traits.onEnemyUltimate;
          set({ onEnemyUltimate: {
            oncePerCombat: prev?.oncePerCombat ?? true,
            atkSpe: num(atk),
            ac: num(ac),
            mr: num(mr),
            taunt: (taunt ?? '').trim().toLowerCase().startsWith('s') || (taunt ?? '').trim() === '1' || (taunt ?? '').trim().toLowerCase() === 'si',
            tauntName: prev?.tauntName,
            tauntTurns: prev?.tauntTurns,
            grantCharges: num(charges),
            grantChargeTo: prev?.grantChargeTo,
          } });
        }} />
      </label>
      <label className="hab-field"><span>MR según vida: máx / mín (p. ej. 12/6)</span>
        <input disabled={disabled} value={traits.mrScalesWithHp ? `${traits.mrScalesWithHp.max}/${traits.mrScalesWithHp.min}` : ''} placeholder="12/6" onChange={e => {
          const raw = e.target.value.trim();
          if (!raw) { set({ mrScalesWithHp: undefined }); return; }
          const [max, min] = raw.split(/[/ ,]+/).map(part => Number((part ?? '').replace(',', '.')));
          if (!Number.isFinite(max) || !Number.isFinite(min)) return;
          set({ mrScalesWithHp: { max, min } });
        }} />
      </label>
      <label className="hab-field"><span>Formidable: % de vida máx. al AA</span>
        <input disabled={disabled} value={traits.formidable?.hpPct != null ? String(traits.formidable.hpPct) : ''} placeholder="10" onChange={e => {
          const hpPct = num(e.target.value);
          set({ formidable: hpPct ? { hpPct } : undefined });
        }} />
      </label>
      <label className="hab-field"><span>Daño de habilidades recibido % (0 = inmune)</span>
        <input disabled={disabled} value={traits.abilityDamageTaken?.pct != null ? String(traits.abilityDamageTaken.pct) : ''} placeholder="0" onChange={e => {
          const raw = e.target.value.trim();
          if (raw === '') { set({ abilityDamageTaken: undefined }); return; }
          const pct = num(raw);
          if (pct == null) return;
          set({ abilityDamageTaken: { pct } });
        }} />
      </label>
      <label className="hab-field"><span>Custodia: nombre / turnos (p. ej. Custodia/1)</span>
        <input disabled={disabled} value={traits.guardAlly ? `${traits.guardAlly.name ?? 'Custodia'}/${traits.guardAlly.turns}` : ''} placeholder="Custodia/1" onChange={e => {
          const raw = e.target.value.trim();
          if (!raw) { set({ guardAlly: undefined }); return; }
          const [name, turns] = raw.split('/');
          set({ guardAlly: { name: (name ?? 'Custodia').trim() || 'Custodia', turns: num(turns, 1) ?? 1 } });
        }} />
      </label>
      <label className="hab-field"><span>Táctica de manada: etiqueta / +impacto (Aliado adyacente/2)</span>
        <input disabled={disabled} value={traits.packTactics ? `${traits.packTactics.label ?? ''}/${traits.packTactics.hitBonus}` : ''} placeholder="Aliado adyacente/2" onChange={e => {
          const raw = e.target.value.trim();
          if (!raw) { set({ packTactics: undefined }); return; }
          const parts = raw.split('/');
          const hit = num(parts[parts.length - 1], 2) ?? 2;
          const label = parts.slice(0, -1).join('/').trim() || 'Aliado adyacente';
          set({ packTactics: { label, hitBonus: hit } });
        }} />
      </label>
      <label className="hab-field"><span>Olfato / vista verdadera: alcance / etiqueta</span>
        <input disabled={disabled} value={traits.trueSight ? `${traits.trueSight.range}/${traits.trueSight.label ?? ''}` : ''} placeholder="3/Olfato agudo" onChange={e => {
          const raw = e.target.value.trim();
          if (!raw) { set({ trueSight: undefined }); return; }
          const [range, ...rest] = raw.split('/');
          set({ trueSight: { range: num(range, 3) ?? 3, label: rest.join('/').trim() || undefined } });
        }} />
      </label>
      <label className="hab-field"><span>Absorción de daño mágico aliado: % máx. / nombre (50/Absorción arcana)</span>
        <input disabled={disabled} value={traits.absorbAllyMagic ? `${traits.absorbAllyMagic.chancePct ?? 50}/${traits.absorbAllyMagic.name ?? 'Absorción arcana'}` : ''} placeholder="50/Absorción arcana" onChange={e => {
          const raw = e.target.value.trim();
          if (!raw) { set({ absorbAllyMagic: undefined }); return; }
          const [pct, ...rest] = raw.split('/');
          set({ absorbAllyMagic: { chancePct: num(pct, 50) ?? 50, name: rest.join('/').trim() || 'Absorción arcana' } });
        }} />
      </label>
      <label className="combat-crit-toggle">
        <input type="checkbox" disabled={disabled} checked={!!traits.unstoppableVsLowerHp} onChange={e => set({ unstoppableVsLowerHp: e.target.checked ? { name: 'Inexpugnable' } : undefined })} />
        Inexpugnable (inmune a CC de quien tenga menos vida)
      </label>
    </div>
  );
}

function patchThresholdRow(rows: LevelThresholdDraft[], index: number, patch: Partial<LevelThresholdDraft>): LevelThresholdDraft[] {
  const next = (rows.length ? rows : [blankLevelThreshold()]).map(row => ({ ...row }));
  while (next.length <= index) next.push(blankLevelThreshold());
  next[index] = { ...next[index], ...patch };
  return next;
}
