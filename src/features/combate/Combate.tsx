import { logCombat } from './combatConsole';
import { askCombatPick } from './combatPrompt';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { innatePlan, tickInnateCooldowns } from './innateShield';
import { partyComboBreaker, partyLevel, subscribeParty } from '../../data/party';
import { comboBreakerStep, isCcEffectName, isCcImmune, rollTenacity, withoutComboBreaker, type ComboBreakerTrigger, type TenacityRoll } from './comboBreaker';
import ComboBreakerSettingsForm from './ComboBreakerSettings';
import { useAppRole, useMyPlayerName } from '../../data/appRoleContext';
import { canSeeHp, participantHp, participantHpPools, type DamageAmount, type DamageApplyOpts, type TargetDamage } from './combatHp';
import { useNamedEffectDescriptions } from '../../data/namedEffectDescriptions';
import { critMultiplier } from './combatMitigation';
import { alwaysStatusEffects, combatExtraLines, setCombatRoster, hasVigorItem, participantContext, poolAmount, isTempGrant, receivedPct, receivedText, shieldWord, type PoolKind, type PoolOpts } from './effectRules';
import { participantItems } from './itemCombatHooks';
import { incomingCritReduction, afterDamageTaken, fireCcEffects, fireCcTakenEffects, fireTakedownEffects, HIT_BY_PREFIX, isImmobilizingEffectName, vulnerablePct, cinderbloomCrit, expiredPendingByPrefix, firePendingHalfShields, firePendingItemDamage, pendingDamageMeta, fireDealtDamageEffects, fireReactiveItemEffects, grievousCutPct, isShieldCutSource, shieldCutPct, incomingDamageReductionPct, incomingDeferPlan, linkPlans, type LinkPlan, itemDamageAmpPct, damageAmpRules } from './itemCombatHooks';
import { participantAbilities } from './abilityRules';
import { takedownRecastGrants } from '../../data/abilityMechanics';
import CombatTargetPicker from './CombatTargetPicker';
import CombatPromptHost from './CombatPromptHost';
import AttackSummaryHost from './AttackSummaryHost';
import { recordCombatSummary, registerSummarySnapshot } from './combatSummary';
import CombatHitCheck from './CombatHitCheck';
import CombatNotes from './CombatNotes';
import {
  abilityDamageTakenPct,
  applyAbilityDamageTaken,
  applyFlatDamageReduction,
  blocksControlFrom,
  combatEntryEffects,
  combatStartSource,
  incomingFlatDamageReduction,
  isCaptured,
  isControlEffectName,
  isAllyOf,
  isEnemyOf,
  ownedCombatTraits,
  redirectDamageTargetId,
  rollAbsorbAllyMagic,
  releaseCaptives,
  sourceBearerId,
  surviveHitBonuses,
  tauntSource,
  toughAuraEffect,
} from '../../data/combatTraits';
import { newBonusId } from './combatBonuses';
import { CHAMPIONS } from '../../data/champions';
import {
  endCombatRemote,
  loadCombat,
  newId,
  rollInitiative,
  saveCombat,
  saveCombatHp,
  saveCombatResource,
  saveCombatActions,
  saveCombatInitiative,
  saveCombatBonuses,
  sortByInitiative,
  applySourcedEffect,
  setEffectStacks,
  tickEffectsFor,
  tickCombatTrackers,
  VIGOR_MAX,
  type SourcedEffectInput,
  type CombatBonus,
  type CombatEffect,
  type CombatParticipant,
  type CombatState,
  hotTicks,
  type HotTick,
} from '../../data/combat';
import { useLiveRevision } from '../../data/live';
import { loadNpcs, type Npc } from '../../data/npcs';
import { needsSheet, participantChampion, snapshotChampion, snapshotNpc, withSheet } from '../../data/combatSheet';
import { championPool, playerPool } from './CombatAbilityUseSection';
import { PLAYERS, playerPortraitUrl, savePlayerPatch } from '../../data/players';
import { permanentStackSaver } from '../../data/permanentStacks';
import { tickActiveEffects, tickCooldowns } from '../../data/stacks';
import { cx } from '../../lib/cx';
import CombatParticipantCard from './CombatParticipantCard';
import { applyDamage } from '../players/HpPanel';
import CombatParticipantPanel from './CombatParticipantPanel';
import { setRollAmpRound } from './combatRollAmps';
import CombatSearchCombobox from './CombatSearchCombobox';
import {
  championOption,
  effectNeedsValue,
  emptyCombatState,
  npcOption,
  type AddMode,
  type SearchOption,
} from './combatHelpers';
import { championCombatPair, keepChampionCombatMarker, withChampionCombatMarker, withDamageTakenMarker } from './championCombat';
import { burnTicks, burnWord, deferSource, deferTicks, type BurnTick, type DeferTick } from './burns';
import './Combate.css';

const MODE_LABEL: Record<AddMode, string> = {
  player: 'Player',
  npc: 'NPC',
  champion: 'Campeón',
  custom: 'Custom',
};

/** Marcadores que no pasan de un combate a otro: cargas de combate y cargas / buffs de habilidades. */
type LinkPending = { id: string; bearerId: string; bearerName: string; allyName: string; share: number; damageType: 'physical' | 'magic' | 'true'; attackerId?: string; label: string; notice: string };

const isCombatScoped = (bonus: CombatBonus): boolean =>
  bonus.stat === 'charges' || bonus.stat === 'stacks' || bonus.stat === 'buff' || (bonus.source ?? '').startsWith('buffstat:ability:');

/** Vigor: con un ítem de Vigor, cada combate (o al entrar en uno ya empezado) arranca con las cargas al máximo. */
function withFullVigor(participant: CombatParticipant): CombatParticipant {
  return hasVigorItem(participantItems(participant)) ? { ...participant, vigor: VIGOR_MAX } : participant;
}

/** Quita los marcadores de cargas de combate (al empezar un combate). */
function withoutCharges(participant: CombatParticipant): CombatParticipant {
  if (!participant.bonuses?.some(isCombatScoped)) return participant;
  const bonuses = participant.bonuses.filter(bonus => !isCombatScoped(bonus));
  const { bonuses: _old, ...rest } = participant;
  return bonuses.length ? { ...rest, bonuses } : rest;
}

/** Consola: cargas de combate recargadas / cuenta atrás al empezar el turno del portador. */
function logChargeRecharges(before: CombatParticipant | undefined, after: CombatParticipant | undefined): void {
  if (!before || !after) return;
  const lines: string[] = [];
  for (const old of before.bonuses ?? []) {
    if (old.stat !== 'charges') continue;
    const now = after.bonuses?.find(bonus => bonus.source === old.source);
    if (!now) continue;
    const max = now.maxStacks ?? now.amount;
    if (now.amount > old.amount) lines.push(`${now.label ?? 'Cargas'}: recarga 1 carga → ${now.amount}/${max}${now.recharge ? ` · siguiente en ${now.recharge} t.` : ''}`);
    else if (now.recharge !== old.recharge && now.recharge) lines.push(`${now.label ?? 'Cargas'}: ${now.amount}/${max} · recarga en ${now.recharge} t.`);
  }
  if (lines.length) logCombat({ title: 'Cargas de combate', actor: after.name, lines });
}

/** Escudos de habilidad (castPool) cuyo marcador ha caducado al empezar el turno del portador. */
function expiredAbilityShields(before: CombatParticipant | undefined, after: CombatParticipant | undefined): CombatBonus[] {
  if (!before || !after) return [];
  return (before.bonuses ?? []).filter(old => old.stat === 'buff' && (old.source ?? '').startsWith('shield:')
    && !(after.bonuses ?? []).some(bonus => bonus.source === old.source));
}

export default function Combate() {
  const { role } = useAppRole();
  const isAdmin = role === 'admin';
  const effectData = useNamedEffectDescriptions();
  const reactingRef = useRef(false);
  /** Evita encadenar "Al infligir daño" dentro de otro. */
  const dealingRef = useRef(false);
  const allyHealRef = useRef(false);
  const myPlayer = useMyPlayerName();
  const combatRev = useLiveRevision('combat');
  const playersRev = useLiveRevision('players');
  const championsRev = useLiveRevision('champions');

  const [state, setState] = useState<CombatState>(emptyCombatState);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  /** Último estado / guardado en curso (para encadenar guardados sin closures viejas). */
  const stateRef = useRef<CombatState>(state);
  stateRef.current = state;
  // Reglas \u00abSiempre\u00bb que cuentan enemigos con un efecto tuyo (Fuego negro): la lista del combate abierto.
  setCombatRoster(state.participants);
  const savingRef = useRef(false);
  // Player (no admin) que está en el combate: usa sus habilidades / objetos sobre los demás (el server limita qué puede cambiar).
  const myParticipantId = !isAdmin && myPlayer
    ? state.participants.find(p => p.kind === 'player' && (p.sourceId ?? p.name).trim().toLocaleLowerCase('es') === myPlayer.trim().toLocaleLowerCase('es'))?.id ?? null
    : null;
  const canAct = isAdmin || !!myParticipantId;
  const [error, setError] = useState<string | null>(null);
  const [npcs, setNpcs] = useState<Npc[]>([]);

  const [addMode, setAddMode] = useState<AddMode>('npc');
  const [playerPick, setPlayerPick] = useState('');
  const [npcPick, setNpcPick] = useState<SearchOption | null>(null);
  const [championPick, setChampionPick] = useState<SearchOption | null>(null);
  const [customName, setCustomName] = useState('');
  const [qty, setQty] = useState('1');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [effectPick, setEffectPick] = useState<Record<string, string>>({});
  const [effectDur, setEffectDur] = useState<Record<string, string>>({});
  const [effectValue, setEffectValue] = useState<Record<string, string>>({});
  const [customEffect, setCustomEffect] = useState<Record<string, string>>({});
  const [trackerBump, setTrackerBump] = useState(0);
  type CombatStartPick = { bearerId: string; bearerName: string; abilityName: string; statusName: string; turns: number; count: number; source?: string; title?: string };
  const [startPicks, setStartPicks] = useState<CombatStartPick[]>([]);
  /** Calculadora de tiradas del GM (¿entra o no?). */
  const [showHitCheck, setShowHitCheck] = useState(false);
  /** Sacrificio: da\u00f1o redirigido al portador pendiente de su tirada a mano (Aplicar / Omitir). */
  const [linkPending, setLinkPending] = useState<LinkPending[]>([]);
  const [linkMiss, setLinkMiss] = useState<{ targetId: string; amount: string; type: 'physical' | 'magic' } | null>(null);
  const [showNotes, setShowNotes] = useState(false);
  /** Combo Breaker: avisos de esta sesi\u00f3n (con Deshacer) y ajustes del grupo. */
  const [comboNotices, setComboNotices] = useState<{ id: string; text: string; undo?: () => Promise<void> }[]>([]);
  const [showComboSettings, setShowComboSettings] = useState(false);
  const comboSettings = useSyncExternalStore(subscribeParty, partyComboBreaker);

  const reload = useCallback(async () => {
    try {
      const next = await loadCombat();
      setState(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el combate');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload, combatRev]);

  useEffect(() => {
    void loadNpcs().then(setNpcs).catch(() => { /* silent */ });
  }, []);

  useEffect(() => {
    if (!playerPick && PLAYERS[0]) setPlayerPick(PLAYERS[0].name);
  }, [playersRev, playerPick]);

  const npcOptions = useMemo(() => npcs.map(npcOption), [npcs]);
  const championOptions = useMemo(
    () => CHAMPIONS.map(championOption),
    // CHAMPIONS se hidrata in-place; la revisión fuerza el recálculo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [championsRev, CHAMPIONS.length],
  );

  const persist = async (next: CombatState) => {
    if (!canAct || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const saved = await saveCombat(next);
      stateRef.current = saved;
      setState(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar');
      await reload();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  /**
   * Daño a un objetivo (AA / habilidad / objeto): escudo → vida temporal → vida, como el Daño del HpPanel.
   * Players: su ficha (PATCH op hp); resto: su entrada del combate. Sin armadura/MR (no hay fórmula).
   */
  const damageTarget = async (targetId: string, amountIn: DamageAmount, opts?: DamageApplyOpts): Promise<TargetDamage | null> => {
    const target = stateRef.current.participants.find(p => p.id === targetId);
    if (!target) return null;
    const prev = participantHpPools(target);
    if (!prev) return null;
    let amount = typeof amountIn === 'function' ? amountIn(prev.current) : amountIn;
    if (!(amount > 0)) return null;
    const sent = amount;
    // Da\u00f1o antes de mitigaci\u00f3n: sin las reducciones del objetivo (Petricita, Placas, Resiliencia, Duro), con las amplificaciones del atacante.
    let preMitigation = amount;
    const redirectId = redirectDamageTargetId(target, stateRef.current.participants, opts?.redirected === true);
    const deferredTick = opts?.deferred === true;
    if (!deferredTick && redirectId !== targetId) {
      const guard = stateRef.current.participants.find(entry => entry.id === redirectId);
      logCombat({ title: `Custodia · ${target.name}`, actor: guard?.name ?? 'Guardián', lines: [`El daño a ${target.name} se redirige a ${guard?.name ?? redirectId}`] });
      return damageTarget(redirectId, amount, { ...opts, redirected: true });
    }
    // \u00abRedirige % del da\u00f1o del aliado vinculado\u00bb (Sacrificio): parte del golpe, antes de las reducciones del objetivo, al portador (mismo tipo).
    const linkUndos: (() => Promise<void>)[] = [];
    if (!deferredTick && !opts?.redirected && opts?.damageType) {
      const whole = amount;
      const word = opts.damageType === 'magic' ? 'm\u00e1gico' : opts.damageType === 'physical' ? 'f\u00edsico' : 'verdadero';
      for (const plan of linkPlans(target, stateRef.current.participants, effectData, 'link-redirect', opts.damageType)) {
        const share = Math.min(amount, Math.round(whole * plan.pct / 100));
        if (!(share > 0)) continue;
        amount -= share;
        preMitigation = Math.max(0, preMitigation - share);
        // Con pregunta (Sacrificio): el portador tira aparte, a mano, si le entra su parte; No = no la recibe (el aliado sigue con el resto).
        // Con \u00abPregunta antes de aplicar\u00bb (Sacrificio): el portador tira aparte, a mano \u2192 queda pendiente (Aplicar / Omitir).
        if (plan.confirmPrompt) {
          queueLinkPending(plan, target.name, whole, share, opts.damageType, opts.attackerId, 'impacta');
          continue;
        }
        const res = await damageTarget(plan.bearer.id, share, { damageType: opts.damageType, ...(opts.attackerId && opts.attackerId !== plan.bearer.id ? { attackerId: opts.attackerId } : {}), redirected: true, fromRule: true });
        if (res?.undo) linkUndos.push(res.undo);
        logCombat({ title: `${plan.name} \u00b7 ${target.name}`, actor: plan.bearer.name, lines: [`${plan.pct}% del da\u00f1o ${word} a ${target.name} (antes de mitigaciones) va a ${plan.bearer.name}: ${whole} \u2192 ${target.name} ${whole - share}, ${plan.bearer.name} ${share}${res ? ` (vida ${res.before} \u2192 ${res.after}${res.absorbed ? ` \u00b7 ${res.absorbed} absorbido` : ''})` : ' (sin efecto)'}`] });
      }
      if (!(amount > 0)) return null;
    }
    const absorbRolls = rollAbsorbAllyMagic({
      target,
      damageType: opts?.damageType,
      alreadyRedirected: opts?.redirected === true,
      participants: stateRef.current.participants.map(entry => {
        const hp = participantHp(entry);
        return { ...entry, abilities: abilitiesOf(entry), hp: hp ? { current: hp.current, max: hp.max ?? 0 } : { current: 0, max: 0 } };
      }),
    });
    if (absorbRolls.length) {
      const lines = absorbRolls.map(roll => `${roll.absorberName}: 1d100 = ${roll.roll} vs ${roll.chance} % → ${roll.success ? 'absorbe' : 'falla'}`);
      const success = absorbRolls.find(roll => roll.success);
      if (success) {
        const absorber = stateRef.current.participants.find(entry => entry.id === success.absorberId);
        const ctx = absorber ? participantContext(absorber, partyLevel()) : null;
        const mr = ctx?.ctx.stats.mr;
        const mrNum = typeof mr === 'number' && Number.isFinite(mr) ? mr : Number(mr);
        const mrText = Number.isFinite(mrNum) ? ` (RM actual ${String(mrNum).replace('.', ',')})` : '';
        logCombat({ title: `${success.traitName} · ${target.name}`, actor: success.absorberName, lines: [...lines, `El daño mágico a ${target.name} se redirige a ${success.absorberName}${mrText}`] });
        return damageTarget(success.absorberId, amount, { ...opts, redirected: true });
      }
      logCombat({ title: `Absorción arcana · ${target.name}`, actor: target.name, lines });
    }
    if (opts?.fromAbility) {
      const abilities = abilitiesOf(target);
      const pct = abilityDamageTakenPct(abilities);
      const reduced = applyAbilityDamageTaken(amount, pct);
      if (reduced !== amount) {
        logCombat({ title: `Petricita · ${target.name}`, actor: target.name, lines: [pct <= 0 ? `Inmune al daño de habilidades: ${amount} → 0` : `Daño de habilidad al ${pct}%: ${amount} → ${reduced}`] });
        amount = reduced;
      }
      if (!(amount > 0)) return null;
    }
    if (opts?.fromAutoAttack) {
      const cut = incomingDamageReductionPct(target, effectData, 'aa');
      if (cut) {
        const reduced = Math.max(0, Math.floor(amount * (1 - cut / 100)));
        if (reduced !== amount) {
          logCombat({ title: `Placas · ${target.name}`, actor: target.name, lines: [`${cut}% menos de daño de AA: ${amount} → ${reduced}`] });
          amount = reduced;
        }
        if (!(amount > 0)) return null;
      }
    }
    // Resiliencia: reducci\u00f3n del golpe cr\u00edtico entero que recibe (AA con cr\u00edtico, cr\u00edtico forzado, habilidades que critean).
    if (opts?.critical) {
      const crit = incomingCritReduction(target, effectData, partyLevel());
      if (crit.pct > 0) {
        const reduced = Math.max(0, Math.floor(amount * crit.factor));
        if (reduced !== amount) {
          logCombat({ title: `Resiliencia · ${target.name}`, actor: target.name, lines: [`${crit.names.join(' \u00d7 ')}: ${String(crit.pct).replace('.', ',')}% menos de da\u00f1o del golpe cr\u00edtico: ${amount} \u2192 ${reduced} (hacia abajo)`] });
          amount = reduced;
        }
        if (!(amount > 0)) return null;
      }
    }
    const flat = incomingFlatDamageReduction(
      target,
      stateRef.current.participants.map(entry => ({ ...entry, abilities: abilitiesOf(entry) })),
    );
    if (!deferredTick && flat.amount > 0) {
      const reduced = applyFlatDamageReduction(amount, flat.amount);
      if (reduced !== amount) {
        logCombat({ title: `Duro · ${target.name}`, actor: target.name, lines: [`−${flat.amount} de daño por golpe (${flat.labels.join(', ')}): ${amount} → ${reduced}`] });
        amount = reduced;
      }
      if (!(amount > 0)) return null;
    }
    const attacker = opts?.attackerId ? stateRef.current.participants.find(p => p.id === opts.attackerId) : undefined;
    if (opts?.critical && attacker && (opts.damageType === 'magic' || opts.damageType === 'true')) {
      const ctx = participantContext(attacker, partyLevel());
      const base = ctx ? critMultiplier(ctx.ctx.stats as Record<string, unknown>) : 1.5;
      const bloom = cinderbloomCrit(attacker, target, effectData, opts.damageType, true, base);
      if (bloom.apply) {
        const boosted = Math.ceil(amount * bloom.factor);
        logCombat({ title: `Llamasombría · ${target.name}`, actor: attacker.name, lines: [`Crít. mágico/verdadero al ${bloom.potency}% de potencia (× ${bloom.factor.toFixed(2).replace('.', ',')}): ${amount} → ${boosted}`] });
        amount = boosted;
        preMitigation = Math.ceil(preMitigation * bloom.factor);
      }
    }
    // Reglas «Amplifica el daño» del atacante (Llamasombría): tipo de daño y vida del objetivo antes del golpe.
    if (attacker && opts?.damageType) {
      for (const amp of damageAmpRules(attacker, target, effectData, opts.damageType, partyLevel(), opts.fromAbility ? 'ability' : opts.fromAutoAttack ? 'attack' : undefined)) {
        const boosted = Math.ceil(amount * (1 + amp.pct / 100));
        const factor = String(Math.round((1 + amp.pct / 100) * 1000) / 1000).replace('.', ',');
        const word = opts.damageType === 'magic' ? 'mágico' : opts.damageType === 'true' ? 'verdadero' : 'físico';
        preMitigation = Math.ceil(preMitigation * (1 + amp.pct / 100));
        logCombat({ title: `${amp.name} · ${target.name}`, actor: attacker.name, lines: [amp.stacked ? `${amp.name}: +${String(amp.pct).replace('.', ',')}% (${amp.why}) \u00b7 da\u00f1o ${word} ${amount} \u2192 ${boosted}` : `${amp.name}: cr\u00edtico \u00d7${factor} (${amp.why}) \u00b7 da\u00f1o ${word} ${amount} \u2192 ${boosted}`] });
        amount = boosted;
      }
    }
    if (attacker) {
      const amp = itemDamageAmpPct(target, effectData, attacker);
      // Mandato antiguo y Vulnerable no se suman: vale el mayor.
      if (amp && amp >= vulnerablePct(target, opts?.damageType, attacker.id)) {
        const boosted = Math.ceil(amount * (1 + amp / 100));
        preMitigation = Math.ceil(preMitigation * (1 + amp / 100));
        logCombat({ title: `Mandato · ${target.name}`, actor: attacker.name, lines: [`+${amp}% de daño a objetivo inmovilizado: ${amount} → ${boosted}`] });
        amount = boosted;
      }
    }
    // Vulnerable (reglas «Vulnerable»): +% de da\u00f1o recibido de todas las fuentes (con o sin atacante).
    {
      const vuln = vulnerablePct(target, opts?.damageType, attacker?.id);
      const legacy = attacker ? itemDamageAmpPct(target, effectData, attacker) : 0;
      if (!deferredTick && vuln && vuln > legacy) {
        const boosted = Math.ceil(amount * (1 + vuln / 100));
        logCombat({ title: `Vulnerable \u00b7 ${target.name}`, ...(attacker ? { actor: attacker.name } : {}), lines: [`+${vuln}% de da\u00f1o recibido (todas las fuentes)${legacy ? ' (no se suma con Mandato)' : ''}: ${amount} \u2192 ${boosted}`] });
        amount = boosted;
      }
    }
    // \u00abDiferir da\u00f1o recibido\u00bb (Ignorar el dolor): el % del golpe f\u00edsico / m\u00e1gico ya mitigado se guarda (se recibe luego como verdadero).
    const deferPlan = !deferredTick && (opts?.damageType === 'physical' || opts?.damageType === 'magic') ? incomingDeferPlan(target, effectData, partyLevel(), opts.damageType) : null;
    let deferredStored = 0;
    if (deferPlan && amount > 0) {
      deferredStored = Math.min(amount, Math.round(amount * deferPlan.pct / 100));
      if (deferredStored > 0) amount -= deferredStored;
    }
    if (!(amount > 0) && !(deferredStored > 0)) return null;
    const next = applyDamage(Math.floor(amount), { actualHp: prev.current, escudo: prev.shield, vidaTemporal: prev.tempHp, escudoFisico: prev.physicalShield, escudoMagico: prev.magicShield }, opts?.damageType);
    const save = async (current: number, tempHp: number, shield: number, physicalShield?: number, magicShield?: number) => {
      const result = await saveCombatHp(targetId, current, undefined, { tempHp, shield, ...(physicalShield === undefined ? {} : { physicalShield }), ...(magicShield === undefined ? {} : { magicShield }) });
      stateRef.current = result.combat;
      setState(result.combat);
      setTrackerBump(n => n + 1);
    };
    await save(next.actualHp, next.vidaTemporal, next.escudo, next.escudoFisico, next.escudoMagico);
    // Guarda lo diferido (suma a lo que quedaba y vuelve a repartir en sus turnos).
    let deferBefore: CombatBonus[] | null = null;
    const deferKey = deferPlan ? deferSource(deferPlan.base, targetId) : '';
    if (deferPlan && deferredStored > 0) {
      const current = stateRef.current.participants.find(p => p.id === targetId)?.bonuses ?? [];
      const had = current.find(bonus => bonus.source === deferKey);
      const pool = (had?.amount ?? 0) + deferredStored;
      const entry: CombatBonus = { id: had?.id ?? `defer-${deferPlan.base}`.slice(0, 64), stat: 'buff', amount: pool, turns: deferPlan.turns, source: deferKey, label: `${deferPlan.name}: da\u00f1o diferido`.slice(0, 80) };
      try {
        const saved = await saveCombatBonuses(targetId, [...current.filter(bonus => bonus.source !== deferKey), entry]);
        stateRef.current = saved;
        setState(saved);
        deferBefore = current;
        logCombat({ title: `${deferPlan.name} \u00b7 ${target.name}`, actor: target.name, lines: [`${deferPlan.pct}% del da\u00f1o ${opts?.damageType === 'magic' ? 'm\u00e1gico' : 'f\u00edsico'} diferido: recibe ${amount + deferredStored} \u2192 ${amount} ahora, ${deferredStored} se guarda${had ? ` (+${had.amount} que quedaba = ${pool})` : ''} \u2192 verdadero en ${deferPlan.turns} t. (al empezar sus turnos)`] });
      } catch {
        // Sin guardar: el da\u00f1o diferido se pierde (aviso en consola).
        logCombat({ title: `${deferPlan.name} \u00b7 ${target.name}`, actor: target.name, lines: [`No se pudo guardar el da\u00f1o diferido (${deferredStored}); apl\u00edcalo a mano`] });
      }
    }
    const restoreDefer = async () => {
      if (!deferBefore) return;
      const old = deferBefore.find(bonus => bonus.source === deferKey);
      const current = stateRef.current.participants.find(p => p.id === targetId)?.bonuses ?? [];
      const saved = await saveCombatBonuses(targetId, [...current.filter(bonus => bonus.source !== deferKey), ...(old ? [old] : [])]);
      stateRef.current = saved;
      setState(saved);
    };
    // Vida temporal de reglas \u00abVida temporal\u00bb: lo gastado sale de esas concesiones (las m\u00e1s antiguas primero).
    const usedTemp = prev.tempHp - next.vidaTemporal;
    const grantsBefore = (target.bonuses ?? []).filter(isTempGrant);
    let grantsTouched = false;
    if (usedTemp > 0 && grantsBefore.length) {
      let left = usedTemp;
      const spent = new Map<string, number>();
      for (const grant of grantsBefore) {
        if (left <= 0) break;
        const take = Math.min(left, Math.max(0, grant.amount));
        if (take > 0) { spent.set(grant.id, grant.amount - take); left -= take; }
      }
      if (spent.size) {
        const current = stateRef.current.participants.find(p => p.id === targetId)?.bonuses ?? [];
        try {
          const saved = await saveCombatBonuses(targetId, current.map(bonus => (spent.has(bonus.id) ? { ...bonus, amount: spent.get(bonus.id)! } : bonus)));
          stateRef.current = saved;
          setState(saved);
          grantsTouched = true;
        } catch {
          // Sin seguimiento: al caducar se quita como mucho lo que quede de vida temporal.
        }
      }
    }
    const restoreGrants = async () => {
      if (!grantsTouched) return;
      const current = stateRef.current.participants.find(p => p.id === targetId)?.bonuses ?? [];
      const saved = await saveCombatBonuses(targetId, current.map(bonus => {
        const old = grantsBefore.find(grant => grant.id === bonus.id);
        return old ? { ...bonus, amount: old.amount } : bonus;
      }));
      stateRef.current = saved;
      setState(saved);
    };
    const result: TargetDamage = {
      name: target.name,
      before: prev.current,
      after: next.actualHp,
      absorbed: (prev.shield - next.escudo) + (prev.physicalShield - next.escudoFisico) + (prev.magicShield - next.escudoMagico) + (prev.tempHp - next.vidaTemporal),
      sent,
      taken: Math.floor(amount) + deferredStored,
      undo: async () => { await save(prev.current, prev.tempHp, prev.shield, prev.physicalShield, prev.magicShield); await restoreGrants(); await restoreDefer(); for (const undoLink of linkUndos) await undoLink(); },
    };
    // Resumen de la acción en curso (ventana «Qué ha pasado»).
    recordCombatSummary({
      kind: 'damage',
      targetId,
      target: target.name,
      sent,
      taken: Math.floor(amount) + deferredStored,
      absorbed: result.absorbed,
      before: prev.current,
      after: next.actualHp,
      ...(opts?.damageType ? { type: opts.damageType } : {}),
      ...(opts?.critical ? { crit: true } : {}),
      source: opts?.dot || deferredTick ? 'dot' : opts?.fromAutoAttack ? 'aa' : opts?.fromAbility ? 'ability' : opts?.fromRule ? 'extra' : 'other',
    });
    // \u00abCura % del da\u00f1o del aliado vinculado\u00bb (Sacrificio): el portador se cura del da\u00f1o (tras mitigaciones) que su vinculado hace.
    if (attacker && attacker.id !== targetId && !deferredTick) {
      const dealt = Math.floor(amount) + deferredStored;
      const champion = target.kind === 'player' || target.kind === 'champion';
      for (const plan of dealt > 0 ? linkPlans(attacker, stateRef.current.participants, effectData, 'link-heal') : []) {
        if (plan.bearer.id === targetId || (plan.championTargetsOnly && !champion)) continue;
        const bearerCtx = participantContext(plan.bearer, partyLevel());
        const raw = (dealt * plan.pct) / 100;
        const fin = bearerCtx ? poolAmount(raw, bearerCtx.ctx, true) : { amount: Math.round(raw), text: `${raw} \u2192 ${Math.round(raw)}` };
        const undoHeal = fin.amount > 0 ? await poolChange(plan.bearer.id, 'heal', fin.amount) : null;
        if (undoHeal) linkUndos.push(undoHeal);
        logCombat({ title: `${plan.name} \u00b7 ${plan.bearer.name}`, actor: plan.bearer.name, lines: [`${attacker.name} hace ${dealt} a ${target.name}: ${plan.bearer.name} se cura ${plan.pct}% = ${fin.text}${undoHeal ? '' : ' (vida al m\u00e1ximo o a mano)'}`] });
      }
    }
    if (canAct && !reactingRef.current) {
      reactingRef.current = true;
      try {
        const fresh = stateRef.current.participants.find(p => p.id === targetId);
        if (fresh) {
          const hooks = {
            level: partyLevel(),
            effectData,
            participants: stateRef.current.participants,
            callbacks: {
              onTargetDamage: (id: string, value: DamageAmount, opts?: DamageApplyOpts) => damageTarget(id, value, opts),
              onTargetBonuses: targetBonuses,
              onSelfPool: (kind: PoolKind, value: number, opts?: PoolOpts) => poolChange(fresh.id, kind, value, opts),
              onTargetPool: (id: string, kind: Exclude<PoolKind, 'mana'>, value: number, opts?: PoolOpts) => poolChange(id, kind, value, opts),
              onApplySourcedEffect: (ids: string[], input: SourcedEffectInput) => applySourcedToMany(ids, input, fresh.id),
            },
          };
          const nextBonuses = await afterDamageTaken(fresh, result, amount, hooks, opts);
          if (nextBonuses) {
            const saved = await saveCombatBonuses(targetId, nextBonuses);
            stateRef.current = saved;
            setState(saved);
          }
        }
      } finally {
        reactingRef.current = false;
      }
    }
    // "Al infligir daño físico / mágico / verdadero": reacciona el atacante (AA y habilidades con atacante y tipo).
    // Da\u00f1o de reglas (fromRule): solo \u00abAl infligir da\u00f1o o aplicar control\u00bb (Eclipse cuenta el da\u00f1o de efectos de \u00edtems).
    if (canAct && attacker && opts?.damageType && !dealingRef.current) {
      dealingRef.current = true;
      try {
        const fresh = stateRef.current.participants.find(p => p.id === attacker.id);
        if (fresh) {
          const prevBonuses = fresh.bonuses ?? [];
          const fired = await fireDealtDamageEffects(fresh, opts.damageType, targetId, Math.floor(amount), {
            level: partyLevel(),
            effectData,
            participants: stateRef.current.participants,
            callbacks: {
              onTargetDamage: (id: string, value: DamageAmount, opts?: DamageApplyOpts) => damageTarget(id, value, opts),
              onTargetBonuses: targetBonuses,
              onSelfPool: (kind: PoolKind, value: number, opts?: PoolOpts) => poolChange(fresh.id, kind, value, opts),
              onTargetPool: (id: string, kind: Exclude<PoolKind, 'mana'>, value: number, opts?: PoolOpts) => poolChange(id, kind, value, opts),
              onApplySourcedEffect: (ids: string[], input: SourcedEffectInput) => applySourcedToMany(ids, input, fresh.id),
            },
          }, opts.fromRule ? { stackOnly: true, preMitigation } : { preMitigation });
          let undoBonuses: (() => Promise<void>) | undefined;
          if (fired.bonuses) {
            const saved = await saveCombatBonuses(fresh.id, fired.bonuses);
            stateRef.current = saved;
            setState(saved);
            undoBonuses = async () => {
              const back = await saveCombatBonuses(fresh.id, prevBonuses);
              stateRef.current = back;
              setState(back);
            };
          }
          if (fired.undo || undoBonuses) {
            const baseUndo = result.undo;
            const firedUndo = fired.undo;
            result.undo = async () => {
              if (undoBonuses) await undoBonuses();
              if (firedUndo) await firedUndo();
              await baseUndo();
            };
          }
        }
      } finally {
        dealingRef.current = false;
      }
    }
    // \u00abSin recibir da\u00f1o en N turnos\u00bb (Coraz\u00f3n de Warmog): marca oculta en el objetivo (campe\u00f3n / player o sin atacante; o no campe\u00f3n).
    if (opts?.attackerId !== targetId && !deferredTick) await markDamageTaken(targetId, attacker);
    // Asistencias: marca en el objetivo de qui\u00e9n le ha da\u00f1ado (2 turnos).
    if (opts?.attackerId && opts.attackerId !== targetId) await touchChampionCombat(opts.attackerId, [targetId]);
    if (opts?.attackerId && opts.attackerId !== targetId && result.after > 0) {
      try { await markHitBy(targetId, opts.attackerId); } catch { /* sin marca: no cuenta como asistencia */ }
    }
    if (result.after > 0 && result.before > result.after) {
      const survived = surviveHitBonuses({
        targetId,
        targetName: target.name,
        participants: stateRef.current.participants.map(entry => ({ ...entry, abilities: abilitiesOf(entry) })),
        existing: stateRef.current.participants.find(entry => entry.id === targetId)?.bonuses,
        newId: newBonusId,
      });
      if (survived) {
        const saved = await saveCombatBonuses(targetId, survived.bonuses);
        stateRef.current = saved;
        setState(saved);
        logCombat({ title: `Resiste · ${target.name}`, actor: target.name, lines: survived.log });
      }
    }
    if (result.before > 0 && result.after <= 0) {
      const assisters = assistersOf(targetId, opts?.attackerId);
      const nextList = applyDeathConsequences(stateRef.current.participants, targetId).map(entry => (
        entry.id === targetId ? { ...entry, defeated: true } : entry
      ));
      await persist(syncOrder(nextList, stateRef.current.participants[stateRef.current.turnIndex]?.id));
      await fireDelayedDeathArea(targetId);
      // Da\u00f1o en el tiempo (Quemadura): el portador no tiene acci\u00f3n propia que dispare sus reglas \u00abAl matar\u00bb; cuenta aqu\u00ed.
      const credited = opts?.dot && opts.attackerId && opts.attackerId !== targetId && !assisters.includes(opts.attackerId) ? [...assisters, opts.attackerId] : assisters;
      if (credited.length) await fireAssistTakedowns(targetId, credited);
    }
    return result;
  };

  /** Debuffs / bonus de otro participante (reglas de efectos con nombre): guarda y devuelve el Deshacer. */
  const targetBonuses = async (targetId: string, update: (current: CombatBonus[]) => CombatBonus[]): Promise<(() => Promise<void>) | null> => {
    const target = stateRef.current.participants.find(p => p.id === targetId);
    if (!target) return null;
    const prev = target.bonuses ?? [];
    const save = async (bonuses: CombatBonus[]) => {
      const saved = await saveCombatBonuses(targetId, bonuses);
      stateRef.current = saved;
      setState(saved);
    };
    await save(update(prev));
    return () => save(prev);
  };

  /** Cura / escudo / maná al propio participante (reglas de efectos con nombre), con Deshacer. */
  /** Vida temporal (reglas \u00abVida temporal\u00bb): suma o resta (renovar / caducar); nunca baja de 0. Devuelve su Deshacer. */
  const tempHpChange = async (participantId: string, delta: number): Promise<(() => Promise<void>) | null> => {
    const self = stateRef.current.participants.find(p => p.id === participantId);
    const pools = self ? participantHpPools(self) : null;
    if (!self || !pools || !delta) return null;
    const next = Math.max(0, pools.tempHp + Math.round(delta));
    if (next === pools.tempHp) return null;
    const save = async (tempHp: number) => {
      const fresh = stateRef.current.participants.find(p => p.id === participantId);
      const now = fresh ? participantHpPools(fresh) : null;
      const result = await saveCombatHp(participantId, now?.current ?? pools.current, undefined, { tempHp, shield: now?.shield ?? pools.shield });
      stateRef.current = result.combat;
      setState(result.combat);
      setTrackerBump(n => n + 1);
    };
    await save(next);
    return () => save(pools.tempHp);
  };

  /** Cura repartida: aplica los tramos de este turno (con heridas graves, como cualquier cura) y los apunta. */
  const fireHotTicks = async (participantId: string, ticks: HotTick[]) => {
    const self = stateRef.current.participants.find(p => p.id === participantId);
    if (!self) return;
    const lines: string[] = [];
    for (const tick of ticks) {
      if (tick.amount <= 0) continue;
      try {
        const undo = await poolChange(participantId, 'heal', tick.amount);
        lines.push(`${tick.label}: cura ${tick.amount}${tick.total ? `/${tick.total}` : ''} (${tick.index}/${tick.count})${undo ? '' : ' (sin efecto: vida al m\u00e1ximo)'}`);
      } catch {
        lines.push(`${tick.label}: cura ${tick.amount} (${tick.index}/${tick.count}) \u2192 aplicar a mano`);
      }
    }
    if (lines.length) logCombat({ title: `Cura repartida \u00b7 ${self.name}`, actor: self.name, lines });
  };

  /** Al caducar una concesi\u00f3n de vida temporal se quita lo que quede de ella (no la puesta a mano). */
  const removeExpiredTempHp = async (participantId: string, expired: CombatBonus[], why = 'caduca') => {
    const self = stateRef.current.participants.find(p => p.id === participantId);
    const pools = self ? participantHpPools(self) : null;
    if (!self || !pools) return;
    const left = expired.reduce((sum, bonus) => sum + Math.max(0, bonus.amount), 0);
    const removed = Math.min(pools.tempHp, left);
    const names = expired.map(bonus => bonus.label ?? 'efecto').join(', ');
    if (removed <= 0) {
      logCombat({ title: 'Vida temporal caducada', actor: self.name, lines: [`Vida temporal de ${names}: ${why} (ya estaba gastada)`] });
      return;
    }
    try {
      const result = await saveCombatHp(participantId, pools.current, undefined, { tempHp: pools.tempHp - removed, shield: pools.shield });
      stateRef.current = result.combat;
      setState(result.combat);
      setTrackerBump(n => n + 1);
      logCombat({ title: 'Vida temporal caducada', actor: self.name, lines: [`Vida temporal de ${names}: ${why} \u2192 -${removed} (vida temporal ${pools.tempHp} \u2192 ${pools.tempHp - removed})`] });
    } catch {
      logCombat({ title: 'Vida temporal caducada', actor: self.name, lines: [`Vida temporal de ${names}: ${why} \u2192 quitar ${removed} a mano`] });
    }
  };

  /**
   * \u00abAl curar o escudar a un aliado\u00bb (Torrentes): cura o escudo de un participante a OTRO campe\u00f3n aliado (a s\u00ed mismo no; la vida
   * temporal no cuenta). Tras aplicarlo reaccionan las reglas de quien cura, con ese aliado de objetivo. Sin anidar.
   */
  const allyPoolChange = async (healerId: string, targetId: string, kind: Exclude<PoolKind, 'mana'>, amount: number, opts?: PoolOpts): Promise<(() => Promise<void>) | null> => {
    const undo = await poolChange(targetId, kind, amount, opts);
    if (!undo || kind === 'temp' || healerId === targetId || allyHealRef.current) return undo;
    const healer = stateRef.current.participants.find(entry => entry.id === healerId);
    const ally = stateRef.current.participants.find(entry => entry.id === targetId);
    if (!healer || !ally || (ally.kind !== 'champion' && ally.kind !== 'player') || !isAllyOf(ally, healer)) return undo;
    allyHealRef.current = true;
    try {
      const next = await fireReactiveItemEffects('on-ally-heal-shield', healer, {
        level: partyLevel(),
        effectData,
        participants: stateRef.current.participants,
        callbacks: {
          onTargetDamage: (id: string, value: DamageAmount, o?: DamageApplyOpts) => damageTarget(id, value, o),
          onTargetBonuses: targetBonuses,
          onSelfPool: (k: PoolKind, value: number, o?: PoolOpts) => poolChange(healer.id, k, value, o),
          onTargetPool: (id: string, k: Exclude<PoolKind, 'mana'>, value: number, o?: PoolOpts) => poolChange(id, k, value, o),
          onApplySourcedEffect: (ids: string[], input: SourcedEffectInput) => applySourcedToMany(ids, input, healer.id),
        },
      }, [targetId], 0, undefined, { healDone: kind === 'heal' ? amount : 0, shieldDone: kind === 'heal' ? 0 : amount, shieldDoneKind: kind === 'heal' ? undefined : kind });
      if (next) {
        const saved = await saveCombatBonuses(healer.id, next);
        stateRef.current = saved;
        setState(saved);
      }
    } finally {
      allyHealRef.current = false;
    }
    return undo;
  };

  const poolChange = async (participantId: string, kind: PoolKind, amount: number, opts?: PoolOpts): Promise<(() => Promise<void>) | null> => {
    if (kind === 'temp') return tempHpChange(participantId, amount);
    const self = stateRef.current.participants.find(p => p.id === participantId);
    if (!self || !(amount > 0)) return null;
    // Curación y escudos recibidos % de quien lo recibe (Semblante espiritual): tras el poder de quien cura (multiplicativo) y
    // antes de Heridas graves. La vida temporal ya la lleva su regla; el robo de vida / omnivamp. la lleva en su % (noReceived).
    if (kind !== 'mana' && !opts?.noReceived) {
      const recPct = receivedPct(participantContext(self, partyLevel())?.ctx.stats);
      if (recPct) {
        const boosted = Math.max(0, Math.round(amount * (1 + recPct / 100)));
        logCombat({ title: `Curación y escudos recibidos · ${self.name}`, actor: self.name, lines: [`${kind === 'heal' ? 'Cura' : shieldWord(kind)}: ${amount}${receivedText(recPct)} → ${boosted} (redondeo al más cercano)`] });
        amount = boosted;
        if (!(amount > 0)) return null;
      }
    }
    // \u00abReducci\u00f3n de escudos recibidos\u00bb (veneno de Colmillo de serpiente): el mayor % activo, redondeo al m\u00e1s cercano.
    if (kind === 'shield' || kind === 'shield-physical' || kind === 'shield-magic') {
      const shieldCut = shieldCutPct(self);
      if (shieldCut) {
        const reduced = Math.max(0, Math.round(amount * (1 - shieldCut / 100)));
        if (reduced !== amount) logCombat({ title: `Escudos reducidos \u00b7 ${self.name}`, actor: self.name, lines: [`${shieldWord(kind)}: ${amount} \u2192 ${reduced} (\u2212${shieldCut}% por reducci\u00f3n de escudos recibidos; redondeo al m\u00e1s cercano)`] });
        amount = reduced;
        if (!(amount > 0)) return null;
      }
    }
    if (kind === 'heal') {
      const cut = grievousCutPct(self);
      if (cut) {
        const reduced = Math.max(0, Math.round(amount * (1 - cut / 100)));
        if (reduced !== amount) {
          logCombat({ title: `Heridas graves · ${self.name}`, actor: self.name, lines: [`Cura reducida un ${cut}%: ${amount} → ${reduced}`] });
          amount = reduced;
        }
        if (!(amount > 0)) return null;
      }
    }
    const bump = () => setTrackerBump(n => n + 1);
    if (kind === 'mana') {
      const player = self.kind === 'player' ? PLAYERS.find(entry => entry.name === self.sourceId) : undefined;
      const max = player ? player.mana : undefined;
      const current = player ? (player.actualMana ?? player.mana ?? 0) : (self.currentResource ?? 0);
      const next = typeof max === 'number' ? Math.min(max, current + amount) : current + amount;
      if (next === current) return null;
      const result = await saveCombatResource(participantId, next, max);
      stateRef.current = result.combat;
      setState(result.combat);
      bump();
      return async () => {
        const back = await saveCombatResource(participantId, current, max);
        stateRef.current = back.combat;
        setState(back.combat);
        bump();
      };
    }
    const pools = participantHpPools(self);
    const hp = participantHp(self);
    if (!pools || !hp) return null;
    if (kind === 'shield-physical' || kind === 'shield-magic') {
      const key = kind === 'shield-physical' ? 'physicalShield' : 'magicShield';
      const before = pools[key];
      const saveTyped = async (value: number) => {
        const fresh = stateRef.current.participants.find(p => p.id === participantId);
        const now = fresh ? participantHpPools(fresh) : null;
        const result = await saveCombatHp(participantId, now?.current ?? pools.current, undefined, { tempHp: now?.tempHp ?? pools.tempHp, shield: now?.shield ?? pools.shield, [key]: value });
        stateRef.current = result.combat;
        setState(result.combat);
        bump();
      };
      await saveTyped(before + amount);
      recordCombatSummary({ kind: 'shield', targetId: participantId, target: self.name, amount });
      return () => saveTyped(before);
    }
    const next = kind === 'heal'
      ? { current: typeof hp.max === 'number' ? Math.min(hp.max, pools.current + amount) : pools.current + amount, shield: pools.shield }
      : { current: pools.current, shield: pools.shield + amount };
    if (next.current === pools.current && next.shield === pools.shield) return null;
    const save = async (current: number, shield: number) => {
      const result = await saveCombatHp(participantId, current, undefined, { tempHp: pools.tempHp, shield });
      stateRef.current = result.combat;
      setState(result.combat);
      bump();
    };
    await save(next.current, next.shield);
    if (kind === 'heal') recordCombatSummary({ kind: 'heal', targetId: participantId, target: self.name, amount: next.current - pools.current, before: pools.current, after: next.current });
    else if (next.shield !== pools.shield) recordCombatSummary({ kind: 'shield', targetId: participantId, target: self.name, amount: next.shield - pools.shield });
    return () => save(pools.current, pools.shield);
  };

  const ordered = useMemo(() => sortByInitiative(state.participants), [state.participants]);
  // Ronda para los "% a la tirada" que dependen de ella (Sufrimiento de Liandry); 0 sin combate activo.
  setRollAmpRound(state.active ? state.round : 0);

  // Combates guardados antes de las copias: el admin las crea una vez (si la base está cargada).
  const sheetFillTried = useRef<string | null>(null);
  useEffect(() => {
    if (!isAdmin || loading || saving || !state.active) return;
    if (!state.participants.some(needsSheet)) return;
    const participants = state.participants.map(p => withSheet(p, npcs));
    if (participants.every((p, i) => p === state.participants[i])) return;
    const attempt = `${state.updatedAt ?? ''}|${npcs.length}|${championsRev}`;
    if (sheetFillTried.current === attempt) return;
    sheetFillTried.current = attempt;
    void persist({ ...state, participants });
    // persist cambia en cada render; el resto basta para no repetir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, loading, saving, state, npcs, championsRev]);

  const syncOrder = (participants: CombatParticipant[], turnId?: string): CombatState => {
    const sorted = sortByInitiative(participants);
    let turnIndex = 0;
    if (turnId) {
      const idx = sorted.findIndex(p => p.id === turnId);
      turnIndex = idx >= 0 ? idx : 0;
    } else if (sorted.length > 0) {
      const currentId = ordered[state.turnIndex]?.id;
      const idx = currentId ? sorted.findIndex(p => p.id === currentId) : 0;
      turnIndex = idx >= 0 ? idx : 0;
    }
    return { ...stateRef.current, participants: sorted, turnIndex };
  };

  // «Al aplicar control»: tras poner un estado de CC, reacciona quien lo aplica (sus reglas on-cc) sobre los que lo han recibido.
  // Asistencias (\u00abAl matar / asistir\u00bb): quien da\u00f1\u00f3 al derrotado desde su turno anterior (marca hitby: de 2 turnos en el objetivo)
  // y no le ha dado el golpe final (las reglas del que mata las dispara su propia acci\u00f3n de AA / habilidad).
  const ASSIST_TURNS = 2;
  const markHitBy = async (targetId: string, attackerId: string) => {
    const target = stateRef.current.participants.find(p => p.id === targetId);
    const attacker = stateRef.current.participants.find(p => p.id === attackerId);
    if (!target || !attacker) return;
    const source = `${HIT_BY_PREFIX}${attackerId}`;
    const prev = target.bonuses ?? [];
    const had = prev.find(bonus => bonus.source === source);
    if (had && had.turns === ASSIST_TURNS) return;
    const next: CombatBonus[] = [...prev.filter(bonus => bonus.source !== source), { id: had?.id ?? newBonusId(), stat: 'buff', amount: 0, turns: ASSIST_TURNS, source, label: attacker.name.slice(0, 80) }];
    const saved = await saveCombatBonuses(targetId, next);
    stateRef.current = saved;
    setState(saved);
  };
  const markDamageTaken = async (targetId: string, attacker: CombatParticipant | undefined) => {
    if (!canAct) return;
    const target = stateRef.current.participants.find(p => p.id === targetId);
    const fromChampion = !attacker || attacker.kind === 'champion' || attacker.kind === 'player';
    const next = target ? withDamageTakenMarker(target.bonuses, fromChampion) : null;
    if (!next) return;
    try {
      const saved = await saveCombatBonuses(targetId, next);
      stateRef.current = saved;
      setState(saved);
    } catch {
      // Sin permiso para ese participante (User): no se marca.
    }
  };
  // \u00abFuera de combate con campeones enemigos\u00bb: da\u00f1o o control entre campeones / players enemigos renueva la marca de los dos.
  const championCombatRef = useRef(false);
  const touchChampionCombat = async (aId: string | undefined, bIds: string[]) => {
    if (!canAct || !aId) return;
    const pair = championCombatPair(stateRef.current.participants, aId, bIds);
    for (const id of pair) {
      const who = stateRef.current.participants.find(p => p.id === id);
      const next = who ? withChampionCombatMarker(who.bonuses) : null;
      if (!next) continue;
      try {
        const saved = await saveCombatBonuses(id, next);
        stateRef.current = saved;
        setState(saved);
      } catch {
        // Sin permiso para ese participante (User): no se marca.
      }
    }
    // \u00abAl combatir con campeones enemigos\u00bb (Sufrimiento): reglas de los dos lados; sin anidar (lo que hagan esas reglas no vuelve a disparar).
    if (!pair.length || championCombatRef.current) return;
    championCombatRef.current = true;
    try {
      for (const id of pair) {
        const who = stateRef.current.participants.find(p => p.id === id);
        if (!who || who.defeated) continue;
        const others = id === aId ? pair.filter(other => other !== aId) : [aId];
        const next = await fireReactiveItemEffects('on-champion-combat', who, {
          level: partyLevel(),
          effectData,
          participants: stateRef.current.participants,
          callbacks: {
            onTargetDamage: (tid: string, value: DamageAmount, o?: DamageApplyOpts) => damageTarget(tid, value, o),
            onTargetBonuses: targetBonuses,
            onSelfPool: (kind: PoolKind, value: number, o?: PoolOpts) => poolChange(who.id, kind, value, o),
            onTargetPool: (tid: string, kind: Exclude<PoolKind, 'mana'>, value: number, o?: PoolOpts) => poolChange(tid, kind, value, o),
            onApplySourcedEffect: (ids: string[], input: SourcedEffectInput) => applySourcedToMany(ids, input, who.id),
          },
        }, others);
        if (next) {
          try {
            const saved = await saveCombatBonuses(id, next);
            stateRef.current = saved;
            setState(saved);
            setTrackerBump(n => n + 1);
          } catch {
            // Sin permiso para ese participante (User).
          }
        }
      }
    } finally {
      championCombatRef.current = false;
    }
  };
  const assistersOf = (victimId: string, killerId: string | undefined): string[] => {
    const victim = stateRef.current.participants.find(p => p.id === victimId);
    const ids = (victim?.bonuses ?? [])
      .filter(bonus => (bonus.source ?? '').startsWith(HIT_BY_PREFIX) && (bonus.turns ?? 0) > 0)
      .map(bonus => (bonus.source ?? '').slice(HIT_BY_PREFIX.length));
    return [...new Set(ids)].filter(id => !!id && id !== killerId && id !== victimId);
  };
  const fireAssistTakedowns = async (victimId: string, assisters: string[]) => {
    if (!canAct) return;
    for (const id of assisters) {
      const fresh = stateRef.current.participants.find(p => p.id === id);
      if (!fresh || fresh.defeated) continue;
      try {
        const fired = await fireTakedownEffects(fresh, victimId, {
          level: partyLevel(),
          effectData,
          participants: stateRef.current.participants,
          callbacks: {
            onTargetDamage: (tid: string, value: DamageAmount, o?: DamageApplyOpts) => damageTarget(tid, value, o),
            onTargetBonuses: targetBonuses,
            onSelfPool: (kind: PoolKind, value: number, o?: PoolOpts) => poolChange(fresh.id, kind, value, o),
            onTargetPool: (tid: string, kind: Exclude<PoolKind, 'mana'>, value: number, o?: PoolOpts) => poolChange(tid, kind, value, o),
            onApplySourcedEffect: (next: string[], effect: SourcedEffectInput) => applySourcedToMany(next, effect, fresh.id),
            onPermanentStack: permanentStackSaver(fresh, async (playerName, patch) => { await savePlayerPatch(playerName, patch); setTrackerBump(n => n + 1); }),
          },
        });
        if (fired.bonuses) {
          const saved = await saveCombatBonuses(fresh.id, fired.bonuses);
          stateRef.current = saved;
          setState(saved);
          setTrackerBump(n => n + 1);
        }
        // Recast / reuso «al matar o asistir» de sus habilidades (la marca de asistencia dura 2 turnos desde su daño).
        const latest = stateRef.current.participants.find(p => p.id === id);
        if (latest && !latest.defeated) {
          const victim = stateRef.current.participants.find(p => p.id === victimId);
          const championVictim = victim?.kind === 'champion' || victim?.kind === 'player';
          const grant = takedownRecastGrants(latest.bonuses ?? [], participantAbilities(latest, partyLevel()), championVictim, newBonusId);
          if (grant.log.length) {
            const saved = await saveCombatBonuses(latest.id, grant.bonuses);
            stateRef.current = saved;
            setState(saved);
            setTrackerBump(n => n + 1);
            logCombat({ title: `Asistencia · ${latest.name}`, actor: latest.name, lines: [...grant.log, 'Se puede quitar desde sus bonus si no correspondía.'] });
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudieron aplicar las reglas \u00abAl matar / asistir\u00bb (asistencia)');
      }
    }
  };
  const ccFiringRef = useRef(false);
  const fireCcTrigger = async (bearerId: string | undefined, targetIds: string[], input: SourcedEffectInput) => {
    if (!canAct || !bearerId || input.restore || ccFiringRef.current) return;
    if (!isControlEffectName(input.name) && !isImmobilizingEffectName(input.name)) return;
    const base = stateRef.current.participants;
    const fresh = base.find(entry => entry.id === bearerId);
    if (!fresh || fresh.defeated) return;
    // Solo los que de verdad lo tienen ahora (no el portador, ni bloqueados por Inexpugnable / l\u00edmite de estados).
    const ids = targetIds.filter(id => id !== bearerId && base.some(entry => entry.id === id && !entry.defeated && entry.effects.some(fx => fx.source === input.source && fx.duration > 0)));
    if (!ids.length) return;
    ccFiringRef.current = true;
    try {
      const fired = await fireCcEffects(fresh, ids, isImmobilizingEffectName(input.name), input.name, {
        level: partyLevel(),
        effectData,
        participants: stateRef.current.participants,
        callbacks: {
          onTargetDamage: (id: string, value: DamageAmount, opts?: DamageApplyOpts) => damageTarget(id, value, opts),
          onTargetBonuses: targetBonuses,
          onSelfPool: (kind: PoolKind, value: number, opts?: PoolOpts) => poolChange(fresh.id, kind, value, opts),
          onTargetPool: (id: string, kind: Exclude<PoolKind, 'mana'>, value: number, opts?: PoolOpts) => poolChange(id, kind, value, opts),
          onApplySourcedEffect: (next: string[], effect: SourcedEffectInput) => applySourcedToMany(next, effect, fresh.id),
        },
      });
      if (fired.bonuses) {
        const saved = await saveCombatBonuses(fresh.id, fired.bonuses);
        stateRef.current = saved;
        setState(saved);
        setTrackerBump(n => n + 1);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron aplicar las reglas \u00abAl aplicar control\u00bb');
    } finally {
      ccFiringRef.current = false;
    }
  };

  /** \u00abAl recibir control\u00bb: reglas de cada controlado (solo si el control viene de un enemigo o no se sabe de qui\u00e9n). */
  const ccTakenRef = useRef(false);
  const fireCcTakenTrigger = async (applierId: string | undefined, targetIds: string[], input: SourcedEffectInput) => {
    if (!canAct || input.restore || ccTakenRef.current) return;
    if (!isControlEffectName(input.name) && !isImmobilizingEffectName(input.name)) return;
    ccTakenRef.current = true;
    try {
      for (const id of targetIds) {
        const base = stateRef.current.participants;
        const target = base.find(entry => entry.id === id);
        if (!target || target.defeated || id === applierId) continue;
        if (!target.effects.some(fx => fx.source === input.source && fx.duration > 0)) continue;
        const applier = applierId ? base.find(entry => entry.id === applierId) : undefined;
        if (applier && !isEnemyOf(target, applier)) continue;
        const next = await fireCcTakenEffects(target, applier?.id, isImmobilizingEffectName(input.name), input.name, {
          level: partyLevel(),
          effectData,
          participants: stateRef.current.participants,
          callbacks: {
            onTargetDamage: (tid: string, value: DamageAmount, opts?: DamageApplyOpts) => damageTarget(tid, value, opts),
            onTargetBonuses: targetBonuses,
            onSelfPool: (kind: PoolKind, value: number, opts?: PoolOpts) => poolChange(target.id, kind, value, opts),
            onTargetPool: (tid: string, kind: Exclude<PoolKind, 'mana'>, value: number, opts?: PoolOpts) => poolChange(tid, kind, value, opts),
            onApplySourcedEffect: (next: string[], effect: SourcedEffectInput) => applySourcedToMany(next, effect, target.id),
          },
        });
        if (next) {
          const saved = await saveCombatBonuses(target.id, next);
          stateRef.current = saved;
          setState(saved);
          setTrackerBump(n => n + 1);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron aplicar las reglas \u00abAl recibir control\u00bb');
    } finally {
      ccTakenRef.current = false;
    }
  };

  /** Combo Breaker: quita de ids a quien tiene \u00abInmune a CC\u00bb si el estado es un control (y lo apunta en el log). */
  const dropCcImmune = (ids: Set<string>, input: SourcedEffectInput): void => {
    if (input.restore || !isCcEffectName(input.name)) return;
    const immune: string[] = [];
    for (const id of [...ids]) {
      const who = stateRef.current.participants.find(entry => entry.id === id);
      if (who && isCcImmune(who)) { ids.delete(id); immune.push(who.name); }
    }
    if (immune.length) logCombat({ title: 'Ruptura de control', lines: [`${immune.join(', ')}: inmune a CC \u2192 ignora \u00ab${input.name}\u00bb`] });
  };

  const applySourcedToMany = (targetIds: string[] | string, input: SourcedEffectInput, bearerId?: string): Promise<void> | undefined => {
    const ids = new Set(Array.isArray(targetIds) ? targetIds : [targetIds]);
    dropCcImmune(ids, input);
    const base = stateRef.current.participants;
    if (!base.some(entry => ids.has(entry.id))) return;
    const applierId = bearerId ?? sourceBearerId(input.source);
    const applier = applierId ? base.find(entry => entry.id === applierId) : undefined;
    const blocked: string[] = [];
    if (isControlEffectName(input.name) && applier) {
      for (const id of ids) {
        const who = base.find(entry => entry.id === id);
        if (!who) continue;
        const targetHp = participantHp(who);
        const applierHp = participantHp(applier);
        if (blocksControlFrom(
          { id: who.id, abilities: abilitiesOf(who), hp: targetHp ? { current: targetHp.current } : undefined },
          { id: applier.id, hp: applierHp ? { current: applierHp.current } : undefined },
        )) {
          ids.delete(id);
          blocked.push(who.name);
        }
      }
    }
    if (blocked.length) {
      logCombat({ title: 'Inexpugnable', lines: [`${blocked.join(', ')} ignora «${input.name}» de ${applier?.name ?? 'un enemigo más débil'}`] });
    }
    if (!base.some(entry => ids.has(entry.id))) return;
    // \u00abTambi\u00e9n reduce los escudos activos\u00bb: solo a quien no ten\u00eda ya ning\u00fan estado de reducci\u00f3n de escudos activo.
    const cutIds = input.cutActiveShields && !input.restore && isShieldCutSource(input.source) && (input.value ?? 0) > 0
      ? [...ids].filter(id => !(base.find(entry => entry.id === id)?.effects ?? []).some(fx => isShieldCutSource(fx.source) && (fx.duration ?? 0) > 0))
      : [];
    const participants = base.map(entry => (ids.has(entry.id) ? applySourcedEffect(entry, input) : entry));
    const isCc = !input.restore && (isControlEffectName(input.name) || isImmobilizingEffectName(input.name));
    return persist(syncOrder(participants, stateRef.current.participants[stateRef.current.turnIndex]?.id))
      .then(() => (isCc ? touchChampionCombat(applierId, [...ids]) : undefined))
      .then(() => fireCcTrigger(applierId, [...ids], input))
      .then(() => fireCcTakenTrigger(applierId, [...ids], input))
      .then(() => (cutIds.length ? cutActiveShieldsBy(cutIds, input.value ?? 0, input.name) : undefined));
  };

  const current = ordered[state.turnIndex];
  const selected = selectedId ? state.participants.find(p => p.id === selectedId) ?? null : null;

  const switchMode = (mode: AddMode) => {
    setAddMode(mode);
    setError(null);
    setNpcPick(null);
    setChampionPick(null);
  };

  const addParticipants = () => {
    if (!isAdmin) return;
    const count = Math.max(1, Math.min(12, Number.parseInt(qty, 10) || 1));
    const nextList = [...state.participants];

    if (addMode === 'player') {
      const player = PLAYERS.find(p => p.name === playerPick);
      if (!player) return;
      if (nextList.some(p => p.kind === 'player' && p.sourceId === player.name)) {
        setError(`${player.name} ya está en el combate`);
        return;
      }
      nextList.push({
        id: newId(),
        kind: 'player',
        name: player.name,
        sourceId: player.name,
        initiative: 0,
        defeated: false,
        image: playerPortraitUrl(player.image) || undefined,
        effects: [],
      });
    } else if (addMode === 'npc') {
      if (!npcPick) { setError('Elige un NPC'); return; }
      const npc = npcs.find(n => n.id === npcPick.id);
      if (!npc) return;
      for (let i = 1; i <= count; i += 1) {
        nextList.push({
          id: newId(),
          kind: 'npc',
          name: count > 1 ? `${npc.name} (${i})` : npc.name,
          baseName: npc.name,
          copyIndex: count > 1 ? i : undefined,
          sourceId: npc.id,
          initiative: 0,
          defeated: false,
          image: npc.image || undefined,
          effects: [],
          // Copia propia por participante: dos del mismo NPC no comparten nada.
          sheet: snapshotNpc(npc),
        });
      }
    } else if (addMode === 'champion') {
      if (!championPick) { setError('Elige un campeón'); return; }
      const champion = CHAMPIONS.find(c => c.champion === championPick.id);
      if (!champion) return;
      for (let i = 1; i <= count; i += 1) {
        nextList.push({
          id: newId(),
          kind: 'champion',
          name: count > 1 ? `${champion.champion} (${i})` : champion.champion,
          baseName: champion.champion,
          copyIndex: count > 1 ? i : undefined,
          sourceId: champion.champion,
          initiative: 0,
          defeated: false,
          image: champion.image || undefined,
          effects: [],
          sheet: snapshotChampion(champion),
        });
      }
    } else {
      const name = customName.trim();
      if (!name) return;
      for (let i = 1; i <= count; i += 1) {
        nextList.push({
          id: newId(),
          kind: 'custom',
          name: count > 1 ? `${name} (${i})` : name,
          baseName: name,
          copyIndex: count > 1 ? i : undefined,
          initiative: 0,
          defeated: false,
          effects: [],
        });
      }
    }

    const wasActive = stateRef.current.active;
    const previousIds = new Set(state.participants.map(entry => entry.id));
    const newcomers = nextList.filter(entry => !previousIds.has(entry.id));
    if (wasActive && newcomers.length) {
      // Entra con el Vigor al máximo (como al empezar el combate).
      for (let i = 0; i < nextList.length; i += 1) {
        if (!previousIds.has(nextList[i].id)) nextList[i] = withFullVigor(nextList[i]);
      }
      const joinPicks: CombatStartPick[] = [];
      const entryLogs: string[] = [];
      for (const newbie of newcomers) {
        for (const { name, traits } of ownedCombatTraits(abilitiesOf(newbie))) {
          if (!traits.combatEntry) continue;
          const applied = combatEntryEffects({ bearerId: newbie.id, bearerName: newbie.name, traitsName: name, entry: traits.combatEntry, participants: nextList });
          for (const id of applied.targetIds) {
            const idx = nextList.findIndex(entry => entry.id === id);
            if (idx < 0) continue;
            nextList[idx] = { ...nextList[idx], effects: [...(nextList[idx].effects ?? []), { ...applied.effect, id: newId() }] };
          }
          entryLogs.push(applied.log);
        }
      }
      for (const bearer of state.participants) {
        if (bearer.defeated) continue;
        for (const { name, traits } of ownedCombatTraits(abilitiesOf(bearer))) {
          const join = traits.onAllyJoin;
          if (!join) continue;
          const allied = newcomers.some(entry => isAllyOf(entry, bearer) || entry.id === bearer.id);
          if (!allied) continue;
          const statusName = join.challenge ? (join.statusName ?? 'Desafío') : (join.statusName ?? name);
          const turns = join.turns ?? 99;
          joinPicks.push({
            bearerId: bearer.id,
            bearerName: bearer.name,
            abilityName: name,
            statusName,
            turns,
            count: 1,
            source: join.challenge ? tauntSource(bearer.id) : undefined,
            title: `Aliado entra · ${bearer.name}`,
          });
        }
      }
      if (entryLogs.length) logCombat({ title: 'Entra en combate', lines: entryLogs });
      void persist(syncOrder(nextList)).then(() => { if (joinPicks.length) setStartPicks(current => [...current, ...joinPicks]); });
      return;
    }
    void persist(syncOrder(nextList));
  };

  const updateOne = (id: string, patch: Partial<CombatParticipant>): Promise<void> => {
    const participants = stateRef.current.participants.map(p => (p.id === id ? { ...p, ...patch } : p));
    return persist(syncOrder(participants, current?.id));
  };

  const removeOne = (id: string) => {
    setSelectedId(current => (current === id ? null : current));
    void persist(syncOrder(state.participants.filter(p => p.id !== id)));
  };

  const tickPlayerTrackers = (participant: CombatParticipant) => {
    if (participant.kind !== 'player' || !participant.sourceId) return;
    const player = PLAYERS.find(p => p.name === participant.sourceId);
    if (!player) return;
    const patch: { cooldowns?: Record<string, number>; activeEffects?: Record<string, number> } = {};
    if (player.cooldowns && Object.keys(player.cooldowns).length > 0) {
      patch.cooldowns = tickCooldowns(player.cooldowns);
    }
    if (player.activeEffects && Object.keys(player.activeEffects).length > 0) {
      patch.activeEffects = tickActiveEffects(player.activeEffects);
    }
    if (!patch.cooldowns && !patch.activeEffects) return;
    void savePlayerPatch(player.name, patch)
      .then(() => setTrackerBump(n => n + 1))
      .catch(() => {
        /* el combate sigue; se puede ajustar a mano */
      });
  };

  const patchPlayerTrackers = async (
    playerName: string,
    patch: {
      cooldowns?: Record<string, number>;
      activeEffects?: Record<string, number>;
      stacks?: Record<string, number>;
    },
  ) => {
    await savePlayerPatch(playerName, patch);
    setTrackerBump(n => n + 1);
  };


  const abilitiesOf = (entry: CombatParticipant) => participantAbilities(entry, partyLevel()).map(owned => ({ name: owned.name, mechanics: owned.ability.mechanics }));

  const applyDeathConsequences = (list: CombatParticipant[], deadId: string): CombatParticipant[] => {
    const dead = list.find(entry => entry.id === deadId);
    if (!dead) return list;
    const notices: string[] = [];
    for (const { name, traits } of ownedCombatTraits(abilitiesOf(dead))) {
      if (traits.deathNotice?.text) notices.push(`${dead.name} («${name}»): ${traits.deathNotice.text}`);
    }
    const released = releaseCaptives(deadId, list);
    if (released.releasedIds.length) {
      const names = released.releasedIds.map(id => list.find(entry => entry.id === id)?.name ?? id);
      notices.push(`${dead.name} cae: se liberan ${names.join(', ')}`);
    }
    if (notices.length) logCombat({ title: `Muerte · ${dead.name}`, actor: dead.name, lines: notices });
    return released.participants;
  };

  const startCombat = () => {
    // Cargas de combate (Flujo de maná…): cada combate empieza con las de inicio (sin marcador).
    // Vigor al máximo al empezar (antes no se inicializaba: undefined contaba como 0).
    const sorted = sortByInitiative(state.participants).map(p => withFullVigor(withSheet(withoutCharges(p), npcs)));
    if (sorted.length === 0) return;
    const first = tickCombatTrackers(tickEffectsFor(sorted[0]));
    let participants = sorted.map((p, i) => (i === 0 ? first : p));
    const picks: CombatStartPick[] = [];
    const entryLogs: string[] = [];
    for (const bearer of participants) {
      for (const { name, traits } of ownedCombatTraits(abilitiesOf(bearer))) {
        if (traits.combatEntry) {
          const applied = combatEntryEffects({ bearerId: bearer.id, bearerName: bearer.name, traitsName: name, entry: traits.combatEntry, participants });
          participants = participants.map(entry => applied.targetIds.includes(entry.id)
            ? applySourcedEffect(entry, { source: applied.effect.source ?? `entry:${bearer.id}`, name: applied.effect.name, duration: applied.effect.duration })
            : entry);
          entryLogs.push(applied.log);
        }
        if (traits.tough) {
          const fx = toughAuraEffect(traits.tough.name ?? 'Duro', traits.tough.flat, bearer.id, name);
          const ids = traits.tough.auraAllies
            ? participants.filter(entry => !entry.defeated && (entry.id === bearer.id || entry.kind === bearer.kind || (entry.kind !== 'player' && bearer.kind !== 'player') || (entry.kind === 'player' && bearer.kind === 'player'))).map(entry => entry.id)
            : [bearer.id];
          // allies: same combat side (players vs dm)
          const allyIds = traits.tough.auraAllies
            ? participants.filter(entry => !entry.defeated && ((entry.kind === 'player') === (bearer.kind === 'player'))).map(entry => entry.id)
            : [bearer.id];
          void ids;
          participants = participants.map(entry => allyIds.includes(entry.id)
            ? applySourcedEffect(entry, { source: fx.source ?? `tough:${bearer.id}:${name}`, name: fx.name, duration: fx.duration, ...(fx.value ? { value: fx.value } : {}) })
            : entry);
          entryLogs.push(`${bearer.name}: «${fx.name}» −${traits.tough.flat} de daño por golpe${traits.tough.auraAllies ? ' (él y sus aliados)' : ''}`);
        }
        if (traits.combatStart) {
          picks.push({
            bearerId: bearer.id,
            bearerName: bearer.name,
            abilityName: name,
            statusName: traits.combatStart.statusName,
            turns: traits.combatStart.turns,
            count: traits.combatStart.count ?? 1,
          });
        }
      }
    }
    if (entryLogs.length) logCombat({ title: 'Inicio de combate', lines: entryLogs });
    tickPlayerTrackers(sorted[0]);
    void persist({ active: true, round: 1, turnIndex: 0, participants }).then(async () => {
      setStartPicks(picks);
      await fireReadyEffects(participants.map(p => p.id), 'combat-start', 'when-ready');
    });
  };

  const endCombat = () => {
    if (!isAdmin || saving) return;
    const ok = window.confirm(
      '¿Terminar el combate? Se vaciará la lista (vuelve a Preparación) y se reiniciarán cooldowns y efectos de los players. Stacks y PG no se tocan.',
    );
    if (!ok) return;
    setSaving(true);
    setError(null);
    // Players: la vida temporal que quede de reglas \u00abVida temporal\u00bb est\u00e1 en su ficha; se quita al acabar el combate.
    const clearTempGrants = async () => {
      for (const p of stateRef.current.participants) {
        const grants = (p.bonuses ?? []).filter(isTempGrant);
        if (p.kind === 'player' && grants.length) await removeExpiredTempHp(p.id, grants, 'fin del combate');
      }
    };
    void clearTempGrants()
      .catch(() => undefined)
      .then(() => endCombatRemote())
      .then(saved => {
        setState(saved);
        setSelectedId(null);
        setTrackerBump(n => n + 1);
      })
      .catch(err => {
        setError(err instanceof Error ? err.message : 'No se pudo terminar el combate');
        return reload();
      })
      .finally(() => setSaving(false));
  };

  /** \u00abTambi\u00e9n reduce los escudos activos al aplicarse\u00bb (Colmillo de serpiente): \u2212% de todos sus escudos (redondeo al m\u00e1s cercano). */
  const cutActiveShieldsBy = async (ids: string[], pct: number, name: string) => {
    if (!(pct > 0)) return;
    for (const id of ids) {
      const self = stateRef.current.participants.find(p => p.id === id);
      const pools = self ? participantHpPools(self) : null;
      if (!self || !pools) continue;
      const cut = (value: number) => Math.max(0, Math.round(value * (1 - pct / 100)));
      const next = { shield: cut(pools.shield), physicalShield: cut(pools.physicalShield), magicShield: cut(pools.magicShield) };
      const lines = (['shield', 'physicalShield', 'magicShield'] as const)
        .filter(key => next[key] !== pools[key])
        .map(key => `${key === 'shield' ? 'Escudo' : key === 'physicalShield' ? 'Escudo f\u00edsico' : 'Escudo m\u00e1gico'}: ${pools[key]} \u2192 ${next[key]} (\u2212${pct}%)`);
      if (!lines.length) continue;
      try {
        const result = await saveCombatHp(id, pools.current, undefined, { tempHp: pools.tempHp, ...next });
        stateRef.current = result.combat;
        setState(result.combat);
        setTrackerBump(n => n + 1);
        logCombat({ title: `${name} \u00b7 ${self.name}`, actor: self.name, lines: ['Escudos activos reducidos al aplicarse:', ...lines] });
      } catch {
        logCombat({ title: `${name} \u00b7 ${self.name}`, actor: self.name, lines: [`Reducir a mano sus escudos activos un ${pct}%`] });
      }
    }
  };

  /** Escudo puesto a mano en la ficha del combate: con reducci\u00f3n de escudos recibidos activa, lo que SUBE se reduce ese %. */
  const manualShieldCut = (p: CombatParticipant, extra: { tempHp?: number; shield?: number; physicalShield?: number; magicShield?: number } | undefined) => {
    const pct = extra ? shieldCutPct(p) : 0;
    const pools = pct ? participantHpPools(p) : null;
    if (!extra || !pct || !pools) return extra;
    const out = { ...extra };
    const lines: string[] = [];
    for (const key of ['shield', 'physicalShield', 'magicShield'] as const) {
      const value = out[key];
      if (typeof value !== 'number' || !(value > pools[key])) continue;
      const gain = value - pools[key];
      const reduced = Math.max(0, Math.round(gain * (1 - pct / 100)));
      out[key] = pools[key] + reduced;
      lines.push(`${key === 'shield' ? 'Escudo' : key === 'physicalShield' ? 'Escudo f\u00edsico' : 'Escudo m\u00e1gico'}: +${gain} \u2192 +${reduced} (\u2212${pct}%)`);
    }
    if (lines.length) logCombat({ title: `Escudos reducidos \u00b7 ${p.name}`, actor: p.name, lines });
    return out;
  };

  const reduceShieldBy = async (participantId: string, amount: number, kind?: 'physical' | 'magic'): Promise<boolean> => {
    const self = stateRef.current.participants.find(p => p.id === participantId);
    const pools = self ? participantHpPools(self) : null;
    const key = kind === 'physical' ? 'physicalShield' : kind === 'magic' ? 'magicShield' : 'shield';
    if (!self || !pools || !(pools[key] > 0) || !(amount > 0)) return false;
    const next = Math.max(0, pools[key] - amount);
    const result = await saveCombatHp(participantId, pools.current, undefined, { tempHp: pools.tempHp, shield: pools.shield, [key]: next });
    stateRef.current = result.combat;
    setState(result.combat);
    setTrackerBump(n => n + 1);
    return true;
  };

  /**
   * Regeneraci\u00f3n de man\u00e1 en combate: al empezar su turno, +1 man\u00e1 por punto de \u00abRegen. man\u00e1\u00bb total
   * (rol + \u00edtems + bonus + reglas \u00abSiempre\u00bb; hacia abajo), hasta el m\u00e1ximo. 3 puntos = 100% de regen. base del LoL.
   * Players: man\u00e1 actual de la ficha; campeones: su recurso si es man\u00e1. Derrotados no regeneran.
   * Solo lo hace la pesta\u00f1a que pasa el turno (como las curas repartidas): no se aplica dos veces.
   */
  const regenManaAtTurnStart = async (participantId: string) => {
    const self = stateRef.current.participants.find(p => p.id === participantId);
    if (!self || self.defeated) return;
    const level = partyLevel();
    const context = participantContext(self, level, combatExtraLines(self, level, effectData));
    const raw = context?.ctx.stats.manaRegen;
    const points = Math.floor((typeof raw === 'number' ? raw : Number(raw)) + 1e-9);
    if (!Number.isFinite(points) || points <= 0) return;
    let pool: { current: number; max: number } | null = null;
    if (self.kind === 'player') {
      const player = PLAYERS.find(entry => entry.name === self.sourceId);
      if (player) pool = playerPool(player, 'pool');
    } else {
      const champion = participantChampion(self);
      if (champion) {
        const view = championPool(champion, self, 'pool');
        if (!view.resourceId || view.resourceId === 'mana') pool = view;
      }
    }
    if (!pool || !(pool.max > 0)) return;
    const next = Math.min(pool.max, pool.current + points);
    if (next <= pool.current) return;
    try {
      const result = await saveCombatResource(participantId, next, pool.max);
      stateRef.current = result.combat;
      setState(result.combat);
      setTrackerBump(n => n + 1);
      logCombat({ title: `Regeneraci\u00f3n de man\u00e1 \u00b7 ${self.name}`, actor: self.name, lines: [`Regen. man\u00e1 ${points} \u2192 +${next - pool.current} man\u00e1 al empezar su turno (${pool.current} \u2192 ${next} / ${pool.max})${next === pool.max && pool.current + points > pool.max ? ' (tope: man\u00e1 m\u00e1ximo)' : ''}`] });
    } catch {
      // Sin permiso (otra ficha) o sin conexi\u00f3n: no se regenera en este paso de turno.
    }
  };

  // Quemaduras: al empezar el turno del quemado, un tramo de cada una (da\u00f1o del tipo de la regla, con el portador como atacante).
  const fireBurnTicks = async (targetId: string, ticks: BurnTick[]) => {
    for (const tick of ticks) {
      const who = stateRef.current.participants.find(p => p.id === targetId);
      if (!who || who.defeated) return;
      const attacker = tick.attackerId ? stateRef.current.participants.find(p => p.id === tick.attackerId) : undefined;
      let line: string;
      try {
        const result = await damageTarget(targetId, tick.amount, { damageType: tick.type, ...(attacker ? { attackerId: attacker.id } : {}), fromRule: true, dot: true });
        line = result
          ? `${tick.label}: ${tick.amount} de da\u00f1o ${burnWord(tick.type)} \u2192 ${result.name} (vida ${result.before} \u2192 ${result.after})${result.absorbed ? ` \u00b7 ${result.absorbed} absorbido` : ''}${tick.left > 0 ? ` \u00b7 quedan ${tick.left} t.` : ' \u00b7 se apaga'}${result.before > 0 && result.after <= 0 ? ' \u00b7 \u00a1derrotado!' : ''}`
          : `${tick.label}: sin efecto (${who.name})`;
      } catch (err) {
        line = `${tick.label}: error (${err instanceof Error ? err.message : 'da\u00f1o'})`;
      }
      logCombat({ title: `${tick.poison ? 'Veneno' : 'Quemadura'} \u00b7 ${who.name}`, actor: attacker?.name ?? '', lines: [line] });
    }
  };

  /**
   * Da\u00f1o retrasado con \u00absi muere antes, a los de alrededor\u00bb (Turbonada): al morir el objetivo, se quita la marca pendiente del portador
   * y el mismo da\u00f1o va al momento a los campeones enemigos del portador que se elijan (el radio lo decide la mesa).
   */
  const fireDelayedDeathArea = async (deadId: string) => {
    const dead = stateRef.current.participants.find(p => p.id === deadId);
    for (const holder of stateRef.current.participants) {
      const marks = (holder.bonuses ?? []).filter(bonus => bonus.stat === 'buff' && pendingDamageMeta(bonus.source).area && pendingDamageMeta(bonus.source).targetId === deadId);
      if (!marks.length) continue;
      const fresh = stateRef.current.participants.find(p => p.id === holder.id);
      try {
        const saved = await saveCombatBonuses(holder.id, (fresh?.bonuses ?? []).filter(bonus => !marks.some(mark => mark.source === bonus.source)));
        stateRef.current = saved;
        setState(saved);
      } catch { /* la marca caducar\u00e1 sola */ }
      for (const mark of marks) {
        const meta = pendingDamageMeta(mark.source);
        const label = (mark.label ?? 'Da\u00f1o retrasado').split(' \u2192 ')[0];
        const word = meta.damageType === 'magic' ? 'm\u00e1gico' : meta.damageType === 'physical' ? 'f\u00edsico' : meta.damageType === 'true' ? 'verdadero' : '';
        const me = stateRef.current.participants.find(p => p.id === holder.id) ?? holder;
        const enemies = stateRef.current.participants.filter(p => !p.defeated && p.id !== deadId && p.id !== holder.id && (p.kind === 'player' || p.kind === 'champion') && isEnemyOf(p, me) && (participantHp(p)?.current ?? 1) > 0);
        if (!enemies.length) { logCombat({ title: `${label} \u00b7 ${dead?.name ?? deadId}`, actor: holder.name, lines: [`${dead?.name ?? deadId} muere antes del golpe: no hay campeones enemigos alrededor \u2192 nadie recibe los ${mark.amount}`] }); continue; }
        const picked = await askCombatPick({
          title: `${label}: ${dead?.name ?? deadId} muere antes del golpe`,
          body: `Campo el\u00e9ctrico al morir: marca a los campeones enemigos de ${holder.name} que haya alrededor de ${dead?.name ?? deadId} (radio: ver la descripci\u00f3n del efecto; lo decide la mesa). Cada uno recibe ${mark.amount} de da\u00f1o ${word}. Ninguno o Escape = nadie.`,
          options: enemies.map(p => { const hp = participantHp(p); return { id: p.id, label: p.name, ...(hp ? { hint: `${hp.current}${hp.max ? ` / ${hp.max}` : ''} PV` } : {}) }; }),
          confirmLabel: 'Da\u00f1ar seleccionados',
          noneLabel: 'Ninguno',
        });
        const lines: string[] = [`${dead?.name ?? deadId} muere antes del golpe \u2192 ${mark.amount} de da\u00f1o ${word} a los de alrededor`];
        for (const id of picked ?? []) {
          try {
            const res = await damageTarget(id, mark.amount, { ...(meta.damageType ? { damageType: meta.damageType } : {}), attackerId: holder.id, fromRule: true });
            lines.push(res ? `${res.name}: vida ${res.before} \u2192 ${res.after}${res.absorbed ? ` \u00b7 ${res.absorbed} absorbido` : ''}${res.before > 0 && res.after <= 0 ? ' \u00b7 \u00a1derrotado!' : ''}` : `${id}: sin efecto`);
          } catch (err) {
            lines.push(`error (${err instanceof Error ? err.message : 'da\u00f1o'})`);
          }
        }
        if (!(picked ?? []).length) lines.push('Nadie elegido');
        logCombat({ title: `${label} \u00b7 ${dead?.name ?? deadId}`, actor: holder.name, lines });
      }
    }
  };

  /** Aviso + pendiente de la parte redirigida al portador (Sacrificio): el portador tira a mano si le entra. */
  const queueLinkPending = (plan: LinkPlan, allyName: string, whole: number, share: number, damageType: 'physical' | 'magic' | 'true', attackerId: string | undefined, why: 'impacta' | 'falla') => {
    const word = damageType === 'magic' ? 'm\u00e1gico' : damageType === 'physical' ? 'f\u00edsico' : 'verdadero';
    const notice = `${plan.name}: ${share} de da\u00f1o ${word} redirigido a ${plan.bearer.name} \u2014 tira a mano si entra`;
    logCombat({ title: `${plan.name} \u00b7 ${allyName}`, actor: plan.bearer.name, lines: [`${notice} (${plan.pct}% de ${whole} dirigido a ${allyName}, que ${why === 'impacta' ? `recibe ${whole - share}` : 'no recibe nada: fallo'})`] });
    setLinkPending(list => [...list, { id: newBonusId(), bearerId: plan.bearer.id, bearerName: plan.bearer.name, allyName, share, damageType, ...(attackerId && attackerId !== plan.bearer.id ? { attackerId } : {}), label: plan.name, notice }].slice(-12));
  };
  const resolveLinkPending = async (item: LinkPending, apply: boolean) => {
    setLinkPending(list => list.filter(entry => entry.id !== item.id));
    if (!apply) {
      logCombat({ title: `${item.label} \u00b7 ${item.bearerName}`, actor: item.bearerName, lines: [`No le entra a ${item.bearerName} (tirada a mano): ${item.share} sin aplicar`] });
      return;
    }
    try {
      const res = await damageTarget(item.bearerId, item.share, { damageType: item.damageType, ...(item.attackerId ? { attackerId: item.attackerId } : {}), redirected: true, fromRule: true });
      logCombat({ title: `${item.label} \u00b7 ${item.bearerName}`, actor: item.bearerName, lines: [res ? `Le entra a ${item.bearerName}: ${item.share} (vida ${res.before} \u2192 ${res.after}${res.absorbed ? ` \u00b7 ${res.absorbed} absorbido` : ''})${res.before > 0 && res.after <= 0 ? ' \u00b7 \u00a1derrotado!' : ''}` : `Le entra a ${item.bearerName}: sin efecto`] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo aplicar el da\u00f1o redirigido');
    }
  };
  /** Ataque o habilidad que falla sobre el aliado vinculado: la parte del portador se redirige igual (antes de los dados). */
  const linkMissRedirect = (targetId: string, whole: number, damageType: 'physical' | 'magic') => {
    const target = stateRef.current.participants.find(p => p.id === targetId);
    if (!target || !(whole > 0)) return;
    const plans = linkPlans(target, stateRef.current.participants, effectData, 'link-redirect', damageType);
    if (!plans.length) { logCombat({ title: `Fallo \u00b7 ${target.name}`, lines: [`${target.name}: ning\u00fan portador le redirige da\u00f1o ${damageType === 'magic' ? 'm\u00e1gico' : 'f\u00edsico'} ahora (sin v\u00ednculo o portador al 30% de vida o menos)`] }); return; }
    for (const plan of plans) {
      const share = Math.round(whole * plan.pct / 100);
      if (share > 0) queueLinkPending(plan, target.name, whole, share, damageType, undefined, 'falla');
    }
  };

  /** Tramos de da\u00f1o diferido (Ignorar el dolor): da\u00f1o verdadero sin atacante, al empezar su turno. */
  const fireDeferTicks = async (targetId: string, ticks: DeferTick[]) => {
    for (const tick of ticks) {
      const who = stateRef.current.participants.find(p => p.id === targetId);
      if (!who || who.defeated) return;
      let line: string;
      try {
        const result = await damageTarget(targetId, tick.amount, { damageType: 'true', fromRule: true, deferred: true });
        line = result
          ? `${tick.label}: ${tick.amount} de da\u00f1o verdadero \u2192 ${result.name} (vida ${result.before} \u2192 ${result.after})${result.absorbed ? ` \u00b7 ${result.absorbed} absorbido` : ''}${tick.left > 0 ? ` \u00b7 quedan ${tick.left}` : ' \u00b7 terminado'}${result.before > 0 && result.after <= 0 ? ' \u00b7 \u00a1derrotado!' : ''}`
          : `${tick.label}: sin efecto (${who.name})`;
      } catch (err) {
        line = `${tick.label}: error (${err instanceof Error ? err.message : 'da\u00f1o'})`;
      }
      logCombat({ title: `Da\u00f1o diferido \u00b7 ${who.name}`, actor: who.name, lines: [line] });
    }
  };

  const nextTurn = () => {
    if (ordered.length === 0) return;
    let turnIndex = state.turnIndex + 1;
    let round = state.round;
    if (turnIndex >= ordered.length) {
      turnIndex = 0;
      round += 1;
    }
    const target = ordered[turnIndex];
    const targetId = target?.id;
    const ticked = state.participants.map(p => (p.id === targetId ? tickInnateCooldowns(tickCombatTrackers(tickEffectsFor(p))) : p));
    // Ruptura de control: al empezar su turno se apunta si empez\u00f3 inmovilizado; si salta, sale ya limpio de CC e inmune.
    const comboBefore = state.participants.find(p => p.id === targetId);
    const comboTicked = ticked.find(p => p.id === targetId);
    const combo = isAdmin && comboBefore && comboTicked ? comboBreakerStep(comboBefore, comboTicked, comboSettings) : null;
    // Tenacidad: por cada CC que le quede, 1d100 \u2264 tenacidad total (%) \u2192 se lo quita.
    const afterCombo = combo ? combo.participant : comboTicked;
    const tenacityPct = isAdmin && comboBefore && afterCombo ? Number(participantContext(comboBefore, partyLevel())?.ctx.stats.tenacityPct ?? 0) || 0 : 0;
    const tenacity = afterCombo && tenacityPct > 0 ? rollTenacity(afterCombo, tenacityPct) : null;
    const finalTarget = tenacity ? tenacity.participant : afterCombo;
    const participants = ticked.map(p => (p.id === targetId && finalTarget ? finalTarget : p.defeated ? withoutComboBreaker(p) : p));
    const beforeTarget = state.participants.find(p => p.id === targetId);
    const afterTarget = participants.find(p => p.id === targetId);
    const expiredHeals = expiredPendingByPrefix(beforeTarget?.bonuses, afterTarget?.bonuses, 'pending:').filter(bonus => !(bonus.source ?? '').startsWith('pending-dmg:') && !(bonus.source ?? '').startsWith('pending-half:'));
    const expiredDamage = expiredPendingByPrefix(beforeTarget?.bonuses, afterTarget?.bonuses, 'pending-dmg:');
    const expiredHalf = expiredPendingByPrefix(beforeTarget?.bonuses, afterTarget?.bonuses, 'pending-half:');
    logChargeRecharges(state.participants.find(p => p.id === targetId), participants.find(p => p.id === targetId));
    const expiredShields = expiredAbilityShields(state.participants.find(p => p.id === targetId), participants.find(p => p.id === targetId));
    const expiredTemp = expiredPendingByPrefix(beforeTarget?.bonuses, afterTarget?.bonuses, 'temphp:');
    // Cura repartida: un tramo al empezar su turno (lo que queda se guarda en el bonus).
    const hot = hotTicks(beforeTarget, afterTarget);
    const burns = burnTicks(beforeTarget);
    const participantsAfterHot = hot.bonuses && targetId ? participants.map(p => (p.id === targetId ? { ...p, bonuses: hot.bonuses } : p)) : participants;
    const defer = deferTicks(beforeTarget, participantsAfterHot.find(p => p.id === targetId));
    const participantsAfterDefer = defer.bonuses && targetId ? participantsAfterHot.map(p => (p.id === targetId ? { ...p, bonuses: defer.bonuses } : p)) : participantsAfterHot;
    const sorted = sortByInitiative(participantsAfterDefer);
    const idx = sorted.findIndex(p => p.id === targetId);
    if (target) tickPlayerTrackers(target);
    void persist({ ...stateRef.current, active: true, round, turnIndex: idx >= 0 ? idx : 0, participants: sorted })
      .then(() => (targetId && combo?.trigger && comboBefore ? fireComboBreaker(comboBefore, combo.trigger) : undefined))
      .then(() => (targetId && tenacity?.rolls.length ? reportTenacity(targetId, tenacityPct, tenacity.rolls) : undefined))
      .then(() => (targetId && expiredShields.length ? removeExpiredShields(targetId, expiredShields) : undefined))
      .then(() => (targetId && expiredHeals.length ? firePendingHeals(targetId, expiredHeals) : undefined))
      .then(() => (targetId && expiredTemp.length ? removeExpiredTempHp(targetId, expiredTemp) : undefined))
      .then(() => (targetId && hot.ticks.length ? fireHotTicks(targetId, hot.ticks) : undefined))
      .then(() => (targetId && burns.length ? fireBurnTicks(targetId, burns) : undefined))
      .then(() => (targetId && defer.ticks.length ? fireDeferTicks(targetId, defer.ticks) : undefined))
      .then(() => (targetId ? regenManaAtTurnStart(targetId) : undefined))
      .then(() => (targetId && expiredDamage.length ? firePendingItemDamage(targetId, expiredDamage, (id, value, damageType) => damageTarget(id, value, damageType ? { damageType, attackerId: targetId, fromRule: true } : undefined)) : undefined))
      .then(() => (targetId && expiredHalf.length ? firePendingHalfShields(targetId, expiredHalf, reduceShieldBy, async (id, bonuses) => { const saved = await saveCombatBonuses(id, bonuses); stateRef.current = saved; setState(saved); }, () => stateRef.current.participants.find(p => p.id === targetId)?.bonuses ?? []) : undefined))
      .then(async () => {
        if (!targetId || !isAdmin) return;
        const bearer = stateRef.current.participants.find(p => p.id === targetId);
        if (!bearer) return;
        const hooks = {
          level: partyLevel(),
          effectData,
          participants: stateRef.current.participants,
          callbacks: {
            onTargetDamage: (id: string, value: DamageAmount, opts?: DamageApplyOpts) => damageTarget(id, value, opts),
            onTargetBonuses: targetBonuses,
            onSelfPool: (kind: PoolKind, value: number, opts?: PoolOpts) => poolChange(bearer.id, kind, value, opts),
            onTargetPool: (id: string, kind: Exclude<PoolKind, 'mana'>, value: number, opts?: PoolOpts) => poolChange(id, kind, value, opts),
            onApplySourcedEffect: (ids: string[], input: SourcedEffectInput) => applySourcedToMany(ids, input, bearer.id),
            // Cargas permanentes por turnos (Eternidad: cada 30 turnos propios): progreso y cargas en la ficha del player.
            onPermanentStack: permanentStackSaver(bearer, async (playerName, patch) => { await savePlayerPatch(playerName, patch); setTrackerBump(n => n + 1); }),
          },
        };
        const bonuses = await fireReactiveItemEffects('each-turn', bearer, hooks, []);
        if (bonuses) {
          const saved = await saveCombatBonuses(targetId, bonuses);
          stateRef.current = saved;
          setState(saved);
          setTrackerBump(n => n + 1);
        }
        // Sus CD ya han bajado: lo que est\u00e9 listo ("Cuando est\u00e9 disponible") se pone ahora.
        await fireReadyEffects([targetId], 'when-ready');
      });
  };

  /** Tenacidad: registro de las tiradas y, si quit\u00f3 algo, aviso con Deshacer (vuelven esos controles). */
  const reportTenacity = (participantId: string, pct: number, rolls: TenacityRoll[]) => {
    const who = stateRef.current.participants.find(p => p.id === participantId);
    const name = who?.name ?? 'Participante';
    const lines = rolls.map(entry => `\u00ab${entry.effect.name}\u00bb: 1d100 = ${entry.roll} vs ${pct}% \u2192 ${entry.removed ? 'se lo quita' : 'sigue'}`);
    logCombat({ title: `Tenacidad ${pct}%`, actor: name, lines });
    const removed = rolls.filter(entry => entry.removed).map(entry => entry.effect);
    if (!removed.length) return;
    const undo = async () => {
      const now = stateRef.current.participants.find(p => p.id === participantId);
      if (!now) return;
      const back = removed.filter(effect => !now.effects.some(fx => fx.id === effect.id));
      await updateOne(participantId, { effects: [...now.effects, ...back] });
      logCombat({ title: 'Tenacidad (deshecha)', actor: name, lines: [`Vuelven: ${back.map(effect => effect.name).join(', ') || '\u2014'}`] });
    };
    setComboNotices(list => [...list, { id: newId(), text: `${name}: tenacidad ${pct}% \u2014 se quita ${removed.map(effect => effect.name).join(', ')} (${rolls.filter(entry => entry.removed).map(entry => `d100 ${entry.roll}`).join(', ')})`, undo }]);
  };

  /** Ruptura de control: aviso con Deshacer (vuelven los controles y el historial). */
  const fireComboBreaker = async (before: CombatParticipant, trigger: ComboBreakerTrigger) => {
    const who = stateRef.current.participants.find(p => p.id === before.id);
    if (!who) return;
    const lines = [
      `Inmovilizado ${trigger.hits} de sus \u00faltimos ${trigger.window} turnos \u2192 Ruptura de control`,
      trigger.removed.length ? `Se limpia de: ${trigger.removed.join(', ')}` : 'No ten\u00eda controles que limpiar',
      trigger.immuneTurns > 0 ? `Inmune a CC ${trigger.immuneTurns} turno${trigger.immuneTurns === 1 ? '' : 's'}` : 'Sin inmunidad (0 turnos)',
    ];
    logCombat({ title: 'Ruptura de control', actor: who.name, lines });
    const id = newId();
    const undo = async () => {
      const now = stateRef.current.participants.find(p => p.id === before.id);
      if (now) {
        const restored = before.effects.map(effect => {
          const current = now.effects.find(fx => fx.id === effect.id);
          return current ?? { ...effect, duration: Math.max(0, effect.duration - 1) };
        }).filter(effect => effect.duration > 0);
        const others = now.effects.filter(fx => !before.effects.some(b => b.id === fx.id) && !(fx.source ?? '').startsWith('combo:'));
        await updateOne(before.id, { effects: [...restored, ...others], comboBreaker: before.comboBreaker });
      }
      logCombat({ title: 'Ruptura de control (deshecha)', actor: who.name, lines: ['Controles e historial como antes'] });
    };
    setComboNotices(list => [...list, { id, text: `${who.name}: Ruptura de control \u2014 limpio de CC${trigger.removed.length ? ` (${trigger.removed.join(', ')})` : ''}${trigger.immuneTurns > 0 ? ` e inmune ${trigger.immuneTurns} t.` : ''}`, undo }]);
  };

  /**
   * Reglas "Al empezar el combate" y "Cuando est\u00e9 disponible (sin CD)" de los participantes indicados.
   * "Cuando est\u00e9 disponible" se mira al empezar el combate y al empezar el turno del portador (justo tras bajar sus CD).
   */
  const fireReadyEffects = async (ids: string[], ...triggers: Array<'combat-start' | 'when-ready'>) => {
    if (!isAdmin) return;
    for (const id of ids) {
      for (const trigger of triggers) {
        const bearer = stateRef.current.participants.find(p => p.id === id);
        if (!bearer || bearer.defeated) break;
        const hooks = {
          level: partyLevel(),
          effectData,
          participants: stateRef.current.participants,
          callbacks: {
            onTargetDamage: (targetId: string, value: DamageAmount, opts?: DamageApplyOpts) => damageTarget(targetId, value, opts),
            onTargetBonuses: targetBonuses,
            onSelfPool: (kind: PoolKind, value: number, opts?: PoolOpts) => poolChange(bearer.id, kind, value, opts),
            onTargetPool: (targetId: string, kind: Exclude<PoolKind, 'mana'>, value: number, opts?: PoolOpts) => poolChange(targetId, kind, value, opts),
            onApplySourcedEffect: (ids: string[], input: SourcedEffectInput) => applySourcedToMany(ids, input, bearer.id),
          },
        };
        const bonuses = await fireReactiveItemEffects(trigger, bearer, hooks, []);
        if (bonuses) {
          const saved = await saveCombatBonuses(id, bonuses);
          stateRef.current = saved;
          setState(saved);
          setTrackerBump(n => n + 1);
        }
      }
    }
  };

  /** Cura retrasada (Pluma resplandeciente) que vence al empezar el turno del lanzador: cura al lanzador y a los aliados marcados. */
  const firePendingHeals = async (casterId: string, expired: CombatBonus[]) => {
    const caster = stateRef.current.participants.find(p => p.id === casterId);
    for (const marker of expired) {
      const lines: string[] = [];
      const done = await poolChange(casterId, 'heal', marker.amount);
      lines.push(`${caster?.name ?? 'Lanzador'}: +${marker.amount} PV${done ? '' : ' (a mano / ya al máximo)'}`);
      for (const ally of stateRef.current.participants) {
        if (ally.id === casterId) continue;
        const held = (ally.bonuses ?? []).find(bonus => bonus.source === marker.source);
        if (!held) continue;
        const healed = await poolChange(ally.id, 'heal', held.amount);
        lines.push(`${ally.name}: +${held.amount} PV${healed ? '' : ' (a mano / ya al máximo)'}`);
        const saved = await saveCombatBonuses(ally.id, (stateRef.current.participants.find(p => p.id === ally.id)?.bonuses ?? []).filter(bonus => bonus.source !== marker.source));
        stateRef.current = saved;
        setState(saved);
      }
      logCombat({ title: `Cura de ${marker.label ?? 'habilidad'} (pasados los turnos)`, actor: caster?.name ?? '', lines });
    }
  };

  /** Escudos automáticos (Plumas feéricas): al empezar el combate, al romperse → CD, al acabar el CD → vuelve. */
  const level = useSyncExternalStore(subscribeParty, partyLevel);
  const innateBusy = useRef(false);
  useEffect(() => {
    if (!isAdmin || loading || saving || !state.active || innateBusy.current) return;
    const plans = state.participants.map(p => ({ p, plan: innatePlan(p, level) })).filter(entry => entry.plan);
    if (!plans.length) return;
    innateBusy.current = true;
    void (async () => {
      try {
        for (const { p, plan } of plans) {
          if (!plan) continue;
          if (plan.shield) await poolChange(p.id, 'shield', plan.shield);
          const saved = await saveCombatBonuses(p.id, plan.bonuses);
          stateRef.current = saved;
          setState(saved);
          setTrackerBump(n => n + 1);
          logCombat({ title: 'Escudo automático', actor: p.name, lines: plan.lines });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo aplicar el escudo automático');
      } finally {
        innateBusy.current = false;
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, isAdmin, loading, saving, level]);

  /** Al caducar el escudo de una habilidad se quita lo que quede de él (como mucho lo que dio). */
  const removeExpiredShields = async (participantId: string, expired: CombatBonus[]) => {
    const self = stateRef.current.participants.find(p => p.id === participantId);
    const pools = self ? participantHpPools(self) : null;
    if (!self || !pools) return;
    // Tipo por el final de la marca (|physical / |magic: escudos f\u00edsico / m\u00e1gico de reglas de objeto); sin \u00e9l, escudo normal.
    const typeOf = (bonus: CombatBonus): 'shield' | 'physicalShield' | 'magicShield' => ((bonus.source ?? '').endsWith('|physical') ? 'physicalShield' : (bonus.source ?? '').endsWith('|magic') ? 'magicShield' : 'shield');
    const givenOf = (key: 'shield' | 'physicalShield' | 'magicShield') => expired.filter(bonus => typeOf(bonus) === key).reduce((sum, bonus) => sum + Math.max(0, bonus.amount), 0);
    const cut = { shield: Math.min(pools.shield, givenOf('shield')), physicalShield: Math.min(pools.physicalShield, givenOf('physicalShield')), magicShield: Math.min(pools.magicShield, givenOf('magicShield')) };
    const given = expired.reduce((sum, bonus) => sum + Math.max(0, bonus.amount), 0);
    const removed = cut.shield + cut.physicalShield + cut.magicShield;
    const names = expired.map(bonus => bonus.label ?? 'habilidad').join(', ');
    if (removed <= 0) {
      logCombat({ title: 'Escudo caducado', actor: self.name, lines: [`Escudo de ${names}: caduca (ya estaba gastado)`] });
      return;
    }
    try {
      const result = await saveCombatHp(participantId, pools.current, undefined, { tempHp: pools.tempHp, shield: pools.shield - cut.shield, ...(cut.physicalShield ? { physicalShield: pools.physicalShield - cut.physicalShield } : {}), ...(cut.magicShield ? { magicShield: pools.magicShield - cut.magicShield } : {}) });
      stateRef.current = result.combat;
      setState(result.combat);
      setTrackerBump(n => n + 1);
      logCombat({ title: 'Escudo caducado', actor: self.name, lines: [`Escudo de ${names}: caduca → −${removed} (escudo ${pools.shield} → ${pools.shield - removed}; dio ${given})`] });
    } catch {
      logCombat({ title: 'Escudo caducado', actor: self.name, lines: [`Escudo de ${names}: caduca → quitar ${removed} a mano`] });
    }
  };

  const prevTurn = () => {
    if (ordered.length === 0) return;
    let turnIndex = state.turnIndex - 1;
    let round = state.round;
    if (turnIndex < 0) {
      turnIndex = ordered.length - 1;
      round = Math.max(1, round - 1);
    }
    void persist({ ...state, active: true, round, turnIndex });
  };

  const addEffect = (participantId: string) => {
    const preset = effectPick[participantId] ?? 'Aturdido';
    const custom = (customEffect[participantId] ?? '').trim();
    const name = custom || preset;
    const duration = Math.max(1, Number.parseInt(effectDur[participantId] ?? '2', 10) || 1);
    const participant = state.participants.find(p => p.id === participantId);
    if (!participant) return;
    if (isCcImmune(participant) && isCcEffectName(name)) {
      setError(`${participant.name} es inmune a CC (Ruptura de control): no se le puede poner \u00ab${name}\u00bb. Quita antes \u00abInmune a CC\u00bb si quieres forzarlo.`);
      return;
    }
    const effect: CombatEffect = { id: newId(), name, duration };
    const rawVal = Number.parseInt(effectValue[participantId] ?? '', 10);
    if (effectNeedsValue(name) && Number.isInteger(rawVal) && rawVal >= 1) effect.value = rawVal;
    updateOne(participantId, { effects: [...participant.effects, effect] });
    setCustomEffect(cur => ({ ...cur, [participantId]: '' }));
    setEffectValue(cur => ({ ...cur, [participantId]: '' }));
  };

  const panelFor = (p: CombatParticipant, layout: 'drawer' | 'sheet') => (
        <CombatParticipantPanel
          key={layout === 'sheet' ? p.id : undefined}
          layout={layout}
          onSelect={id => setSelectedId(id)}
          participant={p}
          innateEffects={alwaysStatusEffects(p, partyLevel(), effectData)}
          isAdmin={isAdmin}
          myPlayer={myPlayer}
          onHpSave={async (current, max, extra) => {
            const result = await saveCombatHp(p.id, current, max, manualShieldCut(p, extra));
            setState(result.combat);
            setTrackerBump(n => n + 1);
          }}
          onResourceSave={async (current, max) => {
            const result = await saveCombatResource(p.id, current, max);
            setState(result.combat);
            setTrackerBump(n => n + 1);
          }}
          onTargetDamage={isAdmin || p.id === myParticipantId ? damageTarget : undefined}
          onTargetBonuses={isAdmin || p.id === myParticipantId ? targetBonuses : undefined}
          onPoolChange={isAdmin || p.id === myParticipantId ? (kind, amount, opts) => poolChange(p.id, kind, amount, opts) : undefined}
          onTargetPool={isAdmin || p.id === myParticipantId ? (targetId, kind, amount, opts) => allyPoolChange(p.id, targetId, kind, amount, opts) : undefined}
          onManualDamage={canAct ? async amount => {
            // Daño apuntado a mano (players: enemigos con «Vida ?»): mismo camino que las habilidades.
            const result = await damageTarget(p.id, amount);
            logCombat({ title: `Daño a mano · ${p.name}`, actor: isAdmin ? 'Admin' : (myPlayer ?? 'Player'), lines: [`${amount} de daño a ${p.name}${result ? '' : ' (sin efecto)'}`] });
            return result;
          } : undefined}
          vigorPerMove={state.vigorPerMove}
          onVigorPerMoveChange={isAdmin ? rate => persist({ ...stateRef.current, vigorPerMove: rate }) : undefined}
          onBonusesSave={async bonuses => {
            // CD puestos durante la acci\u00f3n por reacciones (\u00abAl infligir da\u00f1o\u00bb, Eclipse...): la lista de la acci\u00f3n no los trae; no se pisan.
            const before = new Set((p.bonuses ?? []).map(bonus => bonus.source));
            const fresh = stateRef.current.participants.find(entry => entry.id === p.id)?.bonuses ?? [];
            // Igual con los buffs de efectos (fx:) que pone una reacci\u00f3n durante la acci\u00f3n (Torrentes al curar a un aliado): nuevos se a\u00f1aden;
            // si la acci\u00f3n trae el de antes sin tocar y la reacci\u00f3n lo renov\u00f3, vale el renovado.
            const beforeJson = new Map((p.bonuses ?? []).map(bonus => [bonus.source ?? '', JSON.stringify(bonus)] as const));
            const kept = fresh.filter(bonus => {
              const source = bonus.source ?? '';
              if (before.has(bonus.source) || bonuses.some(entry => entry.source === bonus.source)) return false;
              return (bonus.stat === 'cooldown' && source.startsWith('cd:')) || source.startsWith('fx:');
            });
            const renewed = new Map(fresh.filter(bonus => (bonus.source ?? '').startsWith('fx:') && beforeJson.has(bonus.source ?? '') && beforeJson.get(bonus.source ?? '') !== JSON.stringify(bonus)).map(bonus => [bonus.source ?? '', bonus] as const));
            const merged = renewed.size ? bonuses.map(entry => (renewed.has(entry.source ?? '') && beforeJson.get(entry.source ?? '') === JSON.stringify(entry) ? renewed.get(entry.source ?? '')! : entry)) : bonuses;
            const saved = await saveCombatBonuses(p.id, keepChampionCombatMarker(kept.length ? [...merged, ...kept] : merged, fresh));
            stateRef.current = saved;
            setState(saved);
          }}
          onActionsSave={async (kind, left, extra) => {
            // También en stateRef: lo siguiente que se guarde (CD del ítem, bonus…) parte de aquí y no lo pisa.
            const saved = await saveCombatActions(p.id, kind, left, extra);
            stateRef.current = saved;
            setState(saved);
          }}
          saving={saving}
          trackerRev={playersRev + trackerBump}
          onPlayerTrackersChange={patchPlayerTrackers}
          onPlayerResourceChange={async (playerName, patch) => {
            await savePlayerPatch(playerName, patch);
            setTrackerBump(n => n + 1);
          }}
          onCombatPatch={patch => updateOne(p.id, patch)}
          effectPick={effectPick[p.id] ?? 'Aturdido'}
          effectDur={effectDur[p.id] ?? '2'}
          effectValue={effectValue[p.id] ?? ''}
          customEffect={customEffect[p.id] ?? ''}
          onEffectPick={value => setEffectPick(cur => ({ ...cur, [p.id]: value }))}
          onEffectDur={value => setEffectDur(cur => ({ ...cur, [p.id]: value }))}
          onEffectValue={value => setEffectValue(cur => ({ ...cur, [p.id]: value }))}
          onCustomEffect={value => setCustomEffect(cur => ({ ...cur, [p.id]: value }))}
          onClose={() => setSelectedId(null)}
          canEditInitiative={isAdmin || p.id === myParticipantId}
          onInitiative={value => {
            if (isAdmin) return updateOne(p.id, { initiative: value });
            // Player: solo la suya; la API reordena y el turno sigue en quien lo tenía.
            return saveCombatInitiative(p.id, value)
              .then(saved => { stateRef.current = saved; setState(saved); })
              .catch(err => { setError(err instanceof Error ? err.message : 'No se pudo guardar la iniciativa'); });
          }}
          onRollInitiative={() => updateOne(p.id, { initiative: rollInitiative(p.initiativeBonus ?? 0) })}
          onToggleDefeated={() => {
            const nextDefeated = !p.defeated;
            if (nextDefeated) {
              const nextList = applyDeathConsequences(stateRef.current.participants, p.id).map(entry => (
                entry.id === p.id ? { ...entry, defeated: true } : entry
              ));
              void persist(syncOrder(nextList, current?.id)).then(() => fireDelayedDeathArea(p.id));
            } else {
              void updateOne(p.id, { defeated: false });
            }
          }}
          onRemove={() => removeOne(p.id)}
          onAddEffect={() => addEffect(p.id)}
          onRemoveEffect={effectId => {
            updateOne(p.id, { effects: p.effects.filter(e => e.id !== effectId) });
          }}
          participants={state.participants}
          onApplySourcedEffect={(targetIds, input: SourcedEffectInput) => {
            // Uno o varios objetivos (área): todos en un solo guardado, sobre el último estado.
            const ids = new Set(Array.isArray(targetIds) ? targetIds : [targetIds]);
            dropCcImmune(ids, input);
            const base = stateRef.current.participants;
            if (!base.some(entry => ids.has(entry.id))) return;
            const participants = base.map(entry => (ids.has(entry.id) ? applySourcedEffect(entry, input) : entry));
            // El que aplica es el due\u00f1o del panel: si es un control, salta su «Al aplicar control».
            return persist(syncOrder(participants, current?.id)).then(() => fireCcTrigger(p.id, [...ids], input));
          }}
          onEffectStacksChange={(effectId, stacks) => {
            updateOne(p.id, { effects: setEffectStacks(p, effectId, stacks).effects });
          }}
        />
  );

  // Al empezar el combate la ficha central es la del turno; después Siguiente/Anterior no cambian de ficha.
  useEffect(() => {
    if (state.active) setSelectedId(null);
  }, [state.active]);
  // Sin ficha elegida (inicio, o la elegida se quitó): fijar la del turno actual y quedarse en ella.
  useEffect(() => {
    if (state.active && !selected && current) setSelectedId(current.id);
  }, [state.active, selected, current]);

  // En combate la ficha va en el área central: la elegida o, si no, la del turno.
  const viewed = state.active ? (selected ?? current ?? ordered[0] ?? null) : null;

  // Resumen de acciones: CA / RM de cada uno (con sus bonus del combate) antes y después del ataque.
  useEffect(() => registerSummarySnapshot(() => {
    const level = partyLevel();
    const num = (value: unknown): number => { const parsed = typeof value === 'number' ? value : Number(value); return Number.isFinite(parsed) ? parsed : NaN; };
    return Object.fromEntries(stateRef.current.participants.map(p => {
      const ctx = participantContext(p, level);
      return [p.id, { name: p.name, ac: num(ctx?.ctx.stats.ac), mr: num(ctx?.ctx.stats.mr) }];
    }));
  }));

  return (
    <div className={cx('combat-page', state.active && 'combat-page--active')}>
      <CombatPromptHost />
      <AttackSummaryHost />
      <header className="combat-page__head">
        {!state.active && (
          <div>
            <p className="combat-page__kicker">Tracker</p>
            <h1 className="combat-page__title">Combate</h1>
          </div>
        )}
        <div className="combat-turnbar">
          <span className="combat-turnbar__round">
            {state.active ? `Ronda ${state.round}` : 'Preparación'}
            {state.active && current ? ` · ${current.name}` : ''}
          </span>
          {isAdmin && (
            <button type="button" className={cx('combat-btn', showHitCheck && 'combat-btn--gold')} title="Calcular si entra un ataque o habilidad" onClick={() => setShowHitCheck(on => !on)}>
              🎯 Tiradas
            </button>
          )}
          {isAdmin && state.participants.some(p => (p.effects ?? []).some(fx => fx.duration > 0 && (fx.source ?? '').startsWith('link:'))) && (
            <button type="button" className={cx('combat-btn', linkMiss && 'combat-btn--gold')} title="Un ataque o habilidad falla sobre un aliado vinculado (Digno): su portador recibe igual su parte (Sacrificio)" onClick={() => setLinkMiss(on => (on ? null : { targetId: state.participants.find(p => (p.effects ?? []).some(fx => fx.duration > 0 && (fx.source ?? '').startsWith('link:')))?.id ?? '', amount: '', type: 'physical' }))}>
              🛡 Fallo a vinculado
            </button>
          )}
          {isAdmin && (
            <button type="button" className={cx('combat-btn', showComboSettings && 'combat-btn--gold')} title={`Ruptura de control (siempre activa): ${comboSettings.requiredTurns} de ${comboSettings.windowTurns} turnos inmovilizado \u2192 limpia CC e inmune ${comboSettings.immuneTurns} t.`} onClick={() => setShowComboSettings(on => !on)}>
              {'\u26D3'} Ruptura de control
            </button>
          )}
          <button type="button" className={cx('combat-btn', showNotes && 'combat-btn--gold')} title="Notas públicas del combate (toda la party)" onClick={() => setShowNotes(on => !on)}>
            📝 Notas
          </button>
          {isAdmin && !state.active && (
            <button type="button" className="combat-btn combat-btn--gold" disabled={saving || ordered.length === 0} onClick={startCombat}>
              Empezar
            </button>
          )}
          {isAdmin && state.active && (
            <>
              <button type="button" className="combat-btn" disabled={saving} onClick={prevTurn}>Anterior</button>
              <button type="button" className="combat-btn combat-btn--gold" disabled={saving} onClick={nextTurn}>Siguiente</button>
              <button type="button" className="combat-btn combat-btn--danger" disabled={saving} onClick={endCombat}>Terminar combate</button>
            </>
          )}
        </div>
      </header>

      {error && <p className="combat-page__error">{error}</p>}
      {loading && <p className="combat-page__hint">Cargando…</p>}
      {isAdmin && showHitCheck && (
        <CombatHitCheck participants={state.participants} level={level} effectData={effectData} onClose={() => setShowHitCheck(false)} />
      )}
      {showNotes && <CombatNotes onClose={() => setShowNotes(false)} />}
      {isAdmin && showComboSettings && <ComboBreakerSettingsForm value={comboSettings} onClose={() => setShowComboSettings(false)} />}
      {isAdmin && comboNotices.length > 0 && (
        <div role="status" aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', margin: '0.5rem 0', padding: '0.5rem 0.75rem', border: '1px solid #c8aa6e', borderRadius: '6px', background: 'rgba(200, 170, 110, 0.12)' }}>
          {comboNotices.map(item => (
            <div key={item.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              <strong>{'\u26D3'} {item.text}</strong>
              {item.undo && (
                <button type="button" className="combat-btn combat-btn--small" disabled={saving} onClick={() => { const undo = item.undo; setComboNotices(list => list.filter(entry => entry.id !== item.id)); void undo?.().catch(err => setError(err instanceof Error ? err.message : 'No se pudo deshacer')); }}>Deshacer</button>
              )}
              <button type="button" className="combat-btn combat-btn--small" onClick={() => setComboNotices(list => list.filter(entry => entry.id !== item.id))}>OK</button>
            </div>
          ))}
        </div>
      )}
      {isAdmin && linkMiss && (
        <div className="combat-page__hint" role="group" aria-label="Fallo sobre un aliado vinculado" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
          <span>Fallo sobre</span>
          <select value={linkMiss.targetId} onChange={e => setLinkMiss({ ...linkMiss, targetId: e.target.value })}>
            {state.participants.filter(p => (p.effects ?? []).some(fx => fx.duration > 0 && (fx.source ?? '').startsWith('link:'))).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <span>daño (antes de los dados)</span>
          <input type="number" min={1} step={1} style={{ width: '5rem' }} value={linkMiss.amount} onChange={e => setLinkMiss({ ...linkMiss, amount: e.target.value })} />
          <select value={linkMiss.type} onChange={e => setLinkMiss({ ...linkMiss, type: e.target.value === 'magic' ? 'magic' : 'physical' })}>
            <option value="physical">Físico</option>
            <option value="magic">Mágico</option>
          </select>
          <button type="button" className="combat-btn combat-btn--gold" disabled={!linkMiss.targetId || !(Number(linkMiss.amount) > 0)} onClick={() => { linkMissRedirect(linkMiss.targetId, Math.round(Number(linkMiss.amount)), linkMiss.type); setLinkMiss(null); }}>Redirigir al portador</button>
          <button type="button" className="combat-btn" onClick={() => setLinkMiss(null)}>Cancelar</button>
        </div>
      )}
      {isAdmin && linkPending.length > 0 && (
        <div role="status" aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', margin: '0.5rem 0', padding: '0.5rem 0.75rem', border: '1px solid #c8aa6e', borderRadius: '6px', background: 'rgba(200, 170, 110, 0.12)' }}>
          {linkPending.map(item => (
            <div key={item.id} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              <strong>{'\u26A0'} {item.notice}</strong>
              <span>(de {item.allyName})</span>
              <button type="button" className="combat-btn combat-btn--gold combat-btn--small" onClick={() => { void resolveLinkPending(item, true); }}>Entra: aplicar {item.share}</button>
              <button type="button" className="combat-btn combat-btn--small" onClick={() => { void resolveLinkPending(item, false); }}>No entra</button>
            </div>
          ))}
        </div>
      )}
      {isAdmin && startPicks.length > 0 && (() => {
        const pick = startPicks[0];
        const bearer = state.participants.find(entry => entry.id === pick.bearerId);
        const candidates = state.participants.filter(entry => entry.id !== pick.bearerId && !entry.defeated && !isCaptured(entry) && ((entry.kind === 'player') !== (bearer?.kind === 'player')));
        return (
          <CombatTargetPicker
            title={`${pick.bearerName}: «${pick.abilityName}» al empezar — ${pick.statusName} ${pick.turns} t.`}
            targets={candidates}
            maxTargets={pick.count}
            confirmLabel="Aplicar"
            onConfirm={ids => {
              const currentPick = startPicks[0];
              if (!currentPick) return;
              const idsSet = new Set(ids);
              const participants = stateRef.current.participants.map(entry => idsSet.has(entry.id)
                ? applySourcedEffect(entry, { source: currentPick.source ?? combatStartSource(currentPick.bearerId, currentPick.abilityName), name: currentPick.statusName, duration: currentPick.turns })
                : entry);
              logCombat({ title: `Inicio · ${currentPick.bearerName}`, actor: currentPick.bearerName, lines: [`${currentPick.statusName} ${currentPick.turns} t. a ${ids.map(id => stateRef.current.participants.find(entry => entry.id === id)?.name ?? id).join(', ')}`] });
              void persist(syncOrder(participants, current?.id));
              setStartPicks(current => current.slice(1));
            }}
            onSkip={() => setStartPicks(current => current.slice(1))}
          />
        );
      })()}

      {state.active ? (
        <div className="combat-stage">
          <nav className="combat-rail" aria-label="Orden de iniciativa">
            {ordered.map((p, index) => (
              <CombatParticipantCard
                key={p.id}
                compact
                participant={p}
                innateEffects={alwaysStatusEffects(p, partyLevel(), effectData)}
                isTurn={index === state.turnIndex}
                selected={viewed?.id === p.id}
                onOpen={() => setSelectedId(p.id)}
              />
            ))}
          </nav>
          <div className="combat-stage__main">
            {viewed && panelFor(viewed, 'sheet')}
          </div>
        </div>
      ) : (
        <>
          {isAdmin && (
            <section className="combat-card combat-add">
              <h2 className="combat-card__title">Añadir participante</h2>
              <div className="combat-add__modes">
                {(['player', 'npc', 'champion', 'custom'] as const).map(mode => (
                  <button
                    key={mode}
                    type="button"
                    className={cx('combat-chip', addMode === mode && 'combat-chip--on')}
                    onClick={() => switchMode(mode)}
                  >
                    {MODE_LABEL[mode]}
                  </button>
                ))}
              </div>

              {addMode === 'player' && (
                <div className="combat-add__players">
                  {PLAYERS.map(player => {
                    const portrait = playerPortraitUrl(player.image);
                    const on = playerPick === player.name;
                    return (
                      <button
                        key={player.name}
                        type="button"
                        className={cx('combat-player-chip', on && 'combat-player-chip--on')}
                        disabled={saving}
                        onClick={() => setPlayerPick(player.name)}
                      >
                        {portrait
                          ? <img src={portrait} alt="" width={28} height={28} />
                          : <span className="combat-player-chip__fallback" aria-hidden>👤</span>}
                        <span>{player.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="combat-add__row">
                {addMode === 'npc' && (
                  <CombatSearchCombobox
                    placeholder="Buscar NPC…"
                    options={npcOptions}
                    selected={npcPick}
                    onSelect={setNpcPick}
                    disabled={saving}
                  />
                )}
                {addMode === 'champion' && (
                  <CombatSearchCombobox
                    placeholder="Buscar campeón…"
                    options={championOptions}
                    selected={championPick}
                    onSelect={setChampionPick}
                    disabled={saving}
                  />
                )}
                {addMode === 'custom' && (
                  <input value={customName} placeholder="Nombre" onChange={e => setCustomName(e.target.value)} />
                )}
                {addMode !== 'player' && (
                  <input
                    className="combat-add__qty"
                    value={qty}
                    placeholder="×"
                    inputMode="numeric"
                    title="Cantidad"
                    onChange={e => setQty(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addParticipants();
                      }
                    }}
                  />
                )}
                <button type="button" className="combat-btn combat-btn--gold" disabled={saving} onClick={addParticipants}>
                  Añadir
                </button>
              </div>
            </section>
          )}

          <section className="combat-board">
            {ordered.length === 0 ? (
              <p className="combat-page__hint">No hay participantes.</p>
            ) : (
              <div className="combat-board__grid">
                {ordered.map((p, index) => (
                  <CombatParticipantCard
                    key={p.id}
                    participant={p}
                    innateEffects={alwaysStatusEffects(p, partyLevel(), effectData)}
                    isTurn={state.active && index === state.turnIndex}
                    onOpen={() => setSelectedId(p.id)}
                    hp={canSeeHp(p, isAdmin, myPlayer) ? participantHp(p) ?? undefined : undefined}
                  />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {!isAdmin && (
        <p className="combat-page__hint">Vista en vivo. Toca una carta para ver detalle (solo lectura).</p>
      )}

      {!state.active && selected && panelFor(selected, 'drawer')}
    </div>
  );
}
