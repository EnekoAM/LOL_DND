import { useState } from 'react';
import SpellCard, { SPELL_TYPE_LABEL, type SpellTone } from './SpellCard';
import ResourceChip from '../../components/ResourceChip';
import AbilityCost from '../../components/AbilityCost';
import { parseAbilityCost } from '../combate/combatAbilityUse';
import { resolveAbilityResource } from '../../data/resources';
import StackCounter from './StackCounter';
import CooldownControl from './CooldownControl';
import { abilityCooldownKey, abilityStackKey, readCooldown, readStack } from '../../data/stacks';
import {
  MILESTONE_LEVELS,
  MILESTONE_RANKS,
  ULT_LEVELS,
  canLower,
  canRaise,
  maxRank,
  milestoneRank,
  normalizeRanks,
  ultRankCap,
  unassignedPoints,
  type RankedSlot,
} from '../../data/abilityRanks';
import { findAbilityRef, type Ability } from '../../data/champions';
import { kitReducedLabel, kitReducedTitle, playerSlotAbility } from '../../data/passiveKit';
import {
  PLAYER_ABILITY_SLOTS,
  type Player,
  type PlayerAbilitySlot,
} from '../../data/players';
import { cx } from '../../lib/cx';
import { bonusAbilityPoints } from '../../data/permanentStacks';
import AbilityAssignModal from '../habilidades/AbilityAssignModal';
import { playerTotalLine, playerBonusLine, playerPersistentBonusLines } from '../calculos/playerTotals';
import { passiveBonusBadge, playerAbilityPassives } from './abilityPassiveStats';
import AbilityDamageModal from './AbilityDamageModal';
import { hasDamageScaling, rollAbilityDamage, type AbilityDamageRoll } from './abilityDamage';
import { rollAmpsFor } from '../../data/rollAmps';
import { equippedItems } from '../combate/combatBonuses';
import { anyPhaseHasDamage, hasVariants, isChoosePhases, phaseLabels } from '../../data/abilityVariants';
import '../habilidades/Habilidades.css';
import './SheetAbilities.css';

type Props = {
  player: Player;
  /** Nivel del grupo (= nivel de personaje). */
  level: number;
  saving: boolean;
  error: string | null;
  onSelectAbility: (ability: Ability, rank?: number) => void;
  /** Guarda el hueco; rechaza si la API falla (el modal sigue abierto con el error). */
  onAbilityChange: (slot: PlayerAbilitySlot, name: string | null) => Promise<void>;
  onRankChange: (slot: RankedSlot, rank: number) => Promise<void>;
  onStacksChange: (stacks: Record<string, number>) => Promise<void>;
  onCooldownsChange: (cooldowns: Record<string, number>) => Promise<void>;
};

type Tone = SpellTone;

const RankPips = ({ rank, max, title }: { rank: number; max: number; title?: string }) => (
  <div className="sheet-rank__pips" title={title} aria-label={`Rango ${rank} de ${max}`}>
    {Array.from({ length: max }, (_, index) => (
      <span key={index} className={cx('sheet-rank__pip', index < rank && 'sheet-rank__pip--on')} />
    ))}
  </div>
);

const nextMilestone = (level: number) => MILESTONE_LEVELS.find(threshold => threshold > level);
const nextUltLevel = (level: number) => ULT_LEVELS.find(threshold => threshold > level);

const SheetAbilities = ({ player, level, saving, error, onSelectAbility, onAbilityChange, onRankChange, onStacksChange, onCooldownsChange }: Props) => {
  const [picking, setPicking] = useState<PlayerAbilitySlot | null>(null);
  const [damageRoll, setDamageRoll] = useState<{
    ability: Ability;
    rank: number;
    result: AbilityDamageRoll | null;
    error: string | null;
  } | null>(null);
  // Las pasivas con stats cuentan como bonus, igual que los ítems.
  const bonusLines = playerPersistentBonusLines(player, player.equipamiento, level);
  const stats = {
    ...playerTotalLine(player.sheet, player.equipamiento, level, bonusLines),
    bonus: playerBonusLine(player.sheet, player.equipamiento, bonusLines),
  };
  // "% a la tirada" de los items (Rabadon, Sangria del soberano...); la vida faltante sale de la vida de la ficha.
  const maxHp = typeof player.hp === 'number' && player.hp > 0 ? player.hp : undefined;
  const amps = rollAmpsFor(equippedItems(player.equipamiento), maxHp ? { current: typeof player.actualHp === 'number' ? player.actualHp : maxHp, max: maxHp } : null);
  const openAbility = (ability: Ability, rank: number) => {
    if (!anyPhaseHasDamage(ability)) {
      onSelectAbility(ability, rank);
      return;
    }
    if (!hasDamageScaling(ability.damage)) {
      setDamageRoll({ ability, rank, result: null, error: 'Esta fase no tiene escalado de daño.' });
      return;
    }
    try {
      const result = rollAbilityDamage(ability.damage!, stats, rank, Math.random, amps);
      setDamageRoll({ ability, rank, result, error: null });
    } catch (caught) {
      setDamageRoll({ ability, rank, result: null, error: caught instanceof Error ? caught.message : 'No se pudo tirar el daño' });
    }
  };
  const pickingEntry = PLAYER_ABILITY_SLOTS.find(entry => entry.slot === picking) ?? null;
  // Se recalcula en el cliente por si el nivel del grupo cambió tras cargar los players.
  // Puntos extra de su equipo (Eternidad al m\u00e1ximo de cargas): mismos que calcula el servidor.
  const extraPoints = bonusAbilityPoints(player.equipamiento, player.stacks);
  const ranks = normalizeRanks(player.abilityRanks, level, extraPoints);
  const free = unassignedPoints(ranks, level, extraPoints);
  const autoRank = milestoneRank(level);
  const upcoming = nextMilestone(level);
  const autoTitle = upcoming
    ? `Rango ${autoRank}/${MILESTONE_RANKS} por nivel · sube solo al nivel ${upcoming}`
    : `Rango ${autoRank}/${MILESTONE_RANKS} por nivel (máximo)`;

  const choose = async (name: string | null) => {
    if (!picking || saving) return;
    try {
      await onAbilityChange(picking, name);
      setPicking(null);
    } catch {
      // El error se enseña dentro del modal.
    }
  };

  const rankHint = (slot: RankedSlot): string => {
    if (slot !== 'R') return `Rango ${ranks[slot]}/${maxRank(slot)}`;
    const cap = ultRankCap(level);
    const next = nextUltLevel(level);
    const base = `Rango ${ranks.R}/${maxRank('R')} · desbloqueados ${cap}`;
    return next ? `${base} · siguiente al nivel ${next}` : base;
  };

  const autoRanks = (
    <div className="sheet-rank sheet-rank--auto">
      <RankPips rank={autoRank} max={MILESTONE_RANKS} title={autoTitle} />
    </div>
  );

  return (
    <>
      <section className="sheet-panel">
        <div className="sheet-panel__title">Auto-ataques</div>
        <div className="spell-grid spell-grid--auto">
          <SpellCard
            tone="auto"
            seal="AA"
            type="Daño físico"
            name="Ataque básico"
            note="AD total"
            ranks={autoRanks}
          />
        </div>
      </section>

      <section className="sheet-panel">
        <div className="sheet-panel__title sheet-abilities__title">
          <span>Habilidades</span>
          <span className={cx('sheet-points', free > 0 && 'sheet-points--free')} title={extraPoints ? `Incluye ${extraPoints} punto${extraPoints === 1 ? '' : 's'} extra de su equipo (cargas permanentes al m\u00e1ximo)` : undefined}>
            Puntos sin asignar: {free}{extraPoints ? ` (+${extraPoints} de \u00edtems)` : ''}
          </span>
        </div>
        {error && !pickingEntry && <div className="sheet-abilities__error">{error}</div>}
        <div className="spell-grid">
          {PLAYER_ABILITY_SLOTS.map(({ slot, key, label, kind }) => {
            const abilityName = player.abilities[slot];
            const ref = findAbilityRef(abilityName);
            // La pasiva va reducida si no tiene el kit completo de su campeón (passiveKit.ts).
            const ability = ref ? playerSlotAbility(player, slot, ref.ability) : null;
            const ranked = slot === 'P' ? null : (slot as RankedSlot);
            const rank = ranked ? ranks[ranked] : autoRank;
            const tone = kind as Exclude<Tone, 'auto'>;
            const empty = !abilityName;
            const note = empty
              ? 'Sin asignar'
              : !ability
                ? 'No implementada'
                : undefined;

            const rankControls = ranked ? (
              <div className="sheet-rank">
                <button
                  type="button"
                  className="sheet-rank__btn"
                  disabled={saving || !canLower(ranks, ranked)}
                  onClick={() => { void onRankChange(ranked, ranks[ranked] - 1); }}
                  aria-label={`Bajar ${label}`}
                >
                  −
                </button>
                <RankPips rank={ranks[ranked]} max={maxRank(ranked)} title={rankHint(ranked)} />
                <button
                  type="button"
                  className="sheet-rank__btn"
                  disabled={saving || !canRaise(ranks, ranked, level, extraPoints)}
                  onClick={() => { void onRankChange(ranked, ranks[ranked] + 1); }}
                  aria-label={`Subir ${label}`}
                  title={ranked === 'R' && ranks.R >= ultRankCap(level) && ranks.R < maxRank('R')
                    ? `La definitiva sube en los niveles ${ULT_LEVELS.join(' / ')}`
                    : undefined}
                >
                  +
                </button>
              </div>
            ) : autoRanks;

            return (
              <SpellCard
                key={slot}
                tone={tone}
                seal={key}
                type={SPELL_TYPE_LABEL[tone]}
                name={abilityName ?? 'No definida'}
                area={empty ? undefined : ability?.area ?? undefined}
                onHit={!empty && ability?.appliesOnHit === true}
                passiveBonus={empty || !ability ? undefined : passiveBonusBadge(ability, ability.name, rank, { level, playerStacks: player.stacks })}
                champion={ref?.champion}
                image={ref?.image}
                empty={empty}
                note={note}
                badge={(() => {
                  const resolved = resolveAbilityResource(ability ?? undefined, ref?.championResource ? { resource: ref.championResource } : undefined);
                  // Coste al lado del recurso (como en Combate): el del rango actual si es una lista 10/20/30.
                  const rawCost = ability?.cost?.trim();
                  const rankCost = rawCost ? parseAbilityCost(rawCost, rank) : null;
                  const costText = rankCost !== null && rankCost > 0 ? `Coste ${rankCost}` : rawCost ? `Coste ${rawCost}` : '';
                  if (!resolved && !costText && !ability?.kitReduced) return undefined;
                  return (
                    <span className="spell__badge-row">
                      {resolved && <ResourceChip resource={resolved.id} inherited={resolved.inherited} />}
                      {costText && <AbilityCost text={costText} resource={resolved?.id} />}
                      {ability?.kitReduced && <span className="spell__kit-badge" title={kitReducedTitle(ability)}>{kitReducedLabel(ability)}</span>}
                    </span>
                  );
                })()}
                onOpen={ability && (ability.damage || hasVariants(ability)) ? () => openAbility(ability, rank) : undefined}
                phases={ability && hasVariants(ability) ? phaseLabels(ability) : undefined}
                phasesChoose={isChoosePhases(ability)}
                ranks={rankControls}
                stacks={ability?.hasStacks && abilityName ? (
                  <StackCounter
                    value={readStack(player.stacks, abilityStackKey(abilityName))}
                    max={typeof ability.maxStacks === 'number' ? ability.maxStacks : undefined}
                    disabled={saving}
                    label={`Stacks · ${abilityName}`}
                    onChange={next => { void onStacksChange({ [abilityStackKey(abilityName)]: next }); }}
                  />
                ) : undefined}
                // Sin CD: las habilidades se bloquean mientras dura su efecto.
                action={(
                  <button
                    type="button"
                    className={cx('spell__btn', empty && 'spell__btn--primary')}
                    disabled={saving}
                    onClick={() => setPicking(slot)}
                    title={empty ? 'Asignar habilidad' : 'Cambiar habilidad'}
                    aria-label={empty ? 'Asignar habilidad' : 'Cambiar habilidad'}
                  >
                    {empty ? '+' : '⇄'}
                  </button>
                )}
              />
            );
          })}
        </div>
      </section>

      {damageRoll && (
        <AbilityDamageModal
          ability={damageRoll.ability}
          rank={damageRoll.rank}
          stats={stats}
          amps={amps}
          initialResult={damageRoll.result}
          initialError={damageRoll.error}
          onClose={() => setDamageRoll(null)}
        />
      )}

      {pickingEntry && (
        <AbilityAssignModal
          playerName={player.name}
          rol={player.rol}
          slotLabel={pickingEntry.key}
          kind={pickingEntry.kind}
          currentName={player.abilities[pickingEntry.slot] ?? null}
          takenNames={PLAYER_ABILITY_SLOTS
            .filter(({ slot }) => slot !== pickingEntry.slot)
            .map(({ slot }) => player.abilities[slot])
            .filter((name): name is string => !!name)}
          revision={0}
          saving={saving}
          error={error}
          onChoose={name => { void choose(name); }}
          onClose={() => {
            if (!saving) setPicking(null);
          }}
        />
      )}
    </>
  );
};

export default SheetAbilities;
