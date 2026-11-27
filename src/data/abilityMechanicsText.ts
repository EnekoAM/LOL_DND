import type { Ability, AbilityDamage } from './champions';
import { stacksOnAa, stacksOnAbilityHit, type AbilityMechanics, type AbilitySelfStatus, type AbilityStackHeal } from './abilityMechanics';
import { describeCombatTraits } from './combatTraits';
import { phaseLabel } from './abilityVariants';
import { reducedKitSummaryLine } from './passiveKit';

/**
 * «Mecánicas de combate» en frases claras (ficha de la habilidad y resumen del editor).
 * Valores por rango «30 / 35 / 40 (según el rango)»; un solo valor se muestra solo; «turnos» con todas las letras.
 */

const STAT_NAMES: Record<string, string> = {
  hp: 'vida', ac: 'armadura (CA)', mr: 'resistencia mágica (RM)', mana: 'maná', ad: 'AD', ap: 'AP',
  critChance: 'probabilidad de crítico', critDamage: 'daño crítico', spe: 'velocidad de movimiento',
  atkSpe: 'ataques por turno', atkSpePct: 'velocidad de ataque', abSpe: 'habilidades por turno', abSpePct: 'velocidad de habilidad',
  lethality: 'letalidad', magicPen: 'penetración mágica', armorPenPct: 'penetración de armadura', magicPenPct: 'penetración mágica',
  healShieldPct: 'poder de curación y escudos', healShieldReceivedPct: 'curación y escudos recibidos', tenacityPct: 'tenacidad',
  slowResistPct: 'resistencia a ralentizaciones', lifeStealPct: 'robo de vida', omnivampPct: 'omnisucción', range: 'alcance',
  healthRegen: 'regeneración de vida', manaRegen: 'regeneración de maná',
  bonusAd: 'AD bonus', baseAd: 'AD base', bonusHp: 'vida bonus', missingHp: 'vida que le falta', armor: 'armadura',
  bonusArmor: 'armadura bonus', bonusMr: 'RM bonus', bonusMana: 'maná bonus',
  apLol: 'AP', adLol: 'AD',
};
/** Escalados de AD / AP: siempre de la tirada de dados. */
const RATIO_NAMES: Record<string, string> = {
  ad: 'tirada de AD', adLol: 'tirada de AD', ap: 'tirada de AP', apLol: 'tirada de AP', hp: 'vida máxima', maxHp: 'vida máxima',
  bonusAd: 'tirada de AD bonus', bonusAp: 'tirada de AP bonus', baseAd: 'tirada de AD base',
};
const ratioName = (key: string): string => RATIO_NAMES[key] ?? statName(key);
/** Stats que ya son porcentajes (se escribe «+30 %»). */
const PCT_STATS = new Set(['atkSpePct', 'abSpePct', 'armorPenPct', 'magicPenPct', 'healShieldPct', 'healShieldReceivedPct', 'tenacityPct', 'slowResistPct', 'lifeStealPct', 'omnivampPct']);

const statName = (key: string): string => STAT_NAMES[key] ?? key;
const num = (value: number): string => String(Math.round(value * 100) / 100).replace('.', ',');
const allSame = (values: number[]): boolean => values.every(value => value === values[0]);
/** «30 / 35 / 40» o «30» si todos son iguales. */
const nums = (values: number[] | undefined, unit = ''): string => {
  if (!values?.length) return '';
  return allSame(values) ? `${num(values[0])}${unit}` : `${values.map(num).join(' / ')}${unit}`;
};
/** « según el rango» si los valores cambian por rango. */
const varies = (values: number[] | undefined): boolean => !!values && values.length > 1 && !allSame(values);
/** « (según el rango)», o « (según el nivel)» en pasivas por tramos de nivel (mechanicsSummary byLevel). */
let rankNote = ' (según el rango)';
const byRank = (values: number[] | undefined): string => (varies(values) ? rankNote : '');
const byLevelNote = ' (según el nivel: 1, 6, 11 y 16)';
const turns = (value: number): string => `${num(value)} ${value === 1 ? 'turno' : 'turnos'}`;
const turnsList = (values: number[] | undefined): string => {
  if (!values?.length) return '';
  return allSame(values) ? turns(values[0]) : `${values.map(num).join(' / ')} turnos${rankNote}`;
};
const damageTypeName = (type: string | undefined): string => {
  const key = (type ?? '').toLowerCase();
  if (key.startsWith('phys') || key.startsWith('fís') || key.startsWith('fis')) return 'físico';
  if (key.startsWith('mag') || key.startsWith('mág')) return 'mágico';
  if (key.startsWith('true') || key.startsWith('verd')) return 'verdadero';
  return type ?? '';
};
const cap = (text: string): string => (text ? text[0].toUpperCase() + text.slice(1) : text);
const joinY = (parts: string[]): string => (parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`);
const joinO = (parts: string[]): string => (parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} o ${parts[parts.length - 1]}`);

/** «+30 / 35 / 40 % de velocidad de ataque según el rango». */
function statBonus(stat: string, values: number[] | undefined, opts: { pctOfCurrent?: boolean; lol?: boolean } = {}): string {
  if (!values?.length) return '';
  const pct = PCT_STATS.has(stat) || opts.pctOfCurrent;
  const sign = values.every(value => value < 0) ? '' : '+';
  if (opts.lol) {
    const notes = [varies(values) ? rankNote.trim().slice(1, -1) : '', `se suma a tu ${statName(stat)} del LoL antes de pasarlo a dados`].filter(Boolean);
    return `${sign}${nums(values, pct ? ' %' : '')} de ${statName(stat)} del LoL (${notes.join('; ')})`;
  }
  return `${sign}${nums(values, pct ? ' %' : '')} de ${statName(stat)}${byRank(values)}`;
}

/** «1,3 / 1,86 (según el nivel…) + 3 % de tu tirada de AP». lolScale: solo la parte plana ÷ 10. */
function healAmount(heal: AbilityStackHeal | undefined): string {
  if (!heal) return '';
  const div = heal.lolScale ? 10 : 1;
  const parts: string[] = [];
  if (heal.flat?.length) parts.push(`${nums(heal.flat.map(value => value / div))}${heal.flatByLevel ? byLevelNote : byRank(heal.flat)}`);
  for (const ratio of heal.selfRatios ?? []) parts.push(`${nums(ratio.values, ' %')} de tu ${ratioName(ratio.stat)}${byRank(ratio.values)}`);
  return parts.join(' + ');
}

function ratiosText(ratios: { stat: string; values: number[] }[] | undefined, owner = 'tu'): string[] {
  return (ratios ?? []).map(ratio => `${nums(ratio.values, ' %')} de ${owner} ${ratioName(ratio.stat)}${byRank(ratio.values)}`);
}

/** «Daño físico: 15 / 27,5 / 40 + 120 % del AD bonus». */
export function damageSentence(damage: AbilityDamage | undefined, label = 'Daño'): string {
  if (!damage) return '';
  const parts: string[] = [];
  if (damage.flat?.length) parts.push(nums(damage.flat));
  if (damage.ad?.length) parts.push(`${nums(damage.ad.map(value => value * 100), ' %')} de tu tirada de AD${damage.adSource === 'bonus' ? ' bonus' : ''}`);
  if (damage.ap?.length) parts.push(`${nums(damage.ap.map(value => value * 100), ' %')} de tu tirada de AP${damage.apSource === 'bonus' ? ' bonus' : ''}`);
  if (damage.hp?.length) {
    const src = damage.hpSource === 'current' ? 'actual' : damage.hpSource === 'missing' ? 'que le falta' : damage.hpSource === 'bonus' ? 'bonus' : 'máxima';
    const per = damage.hpAdPer && damage.hpAdPer > 0 ? damage.hpAdPer : 100;
    const ofRoll = damage.hpAdPer100 ? damage.hpAdPer100 * 100 / per : 0;
    const adSrc = damage.hpAdSource === 'hitRoll' ? 'la tirada de AD del golpe que lo activa'
      : damage.hpAdSource === 'itemDiceAvg' ? 'la media de los dados de AD de tus ítems'
        : damage.hpAdSource === 'total' ? 'tu tirada de AD' : 'tu tirada de AD bonus';
    const adPart = ofRoll ? ` + ${num(ofRoll)} % de ${adSrc} (se suma al %: con una tirada de 60, +${num(ofRoll * 0.6)} %)` : '';
    const cap = damage.hpCapNonChampion ? `; como máximo ${num(damage.hpCapNonChampion)} contra no campeones` : '';
    parts.push(`${nums(damage.hp.map(value => value * 100), ' %')} de la vida ${src} ${damage.hpFrom === 'self' ? 'tuya' : 'del objetivo'}${adPart}${cap}`);
  }
  if (!parts.length) return '';
  const type = damageTypeName(damage.type);
  const rank = [damage.flat, damage.ad, damage.ap, damage.hp].some(varies) ? rankNote : '';
  return `${label}${type ? ` ${type}` : ''}${rank}: ${parts.join(' + ')}.`;
}

/** Lo que da un estado propio: «Fantasmal», «+20 % de velocidad de movimiento»… */
function statusGains(status: AbilitySelfStatus): string[] {
  const gains: string[] = [];
  if (status.stat) {
    if (status.pctValues?.length) gains.push(statBonus(status.stat, status.pctValues, { pctOfCurrent: true, lol: status.lol }));
    else if (status.pct) gains.push(statBonus(status.stat, [status.pct], { pctOfCurrent: true, lol: status.lol }));
    if (status.amountValues?.length) gains.push(statBonus(status.stat, status.amountValues, { lol: status.lol }));
    else if (status.amount) gains.push(statBonus(status.stat, [status.amount], { lol: status.lol }));
  }
  for (const entry of status.stats ?? []) {
    if (entry.pctValues?.length) gains.push(statBonus(entry.stat, entry.pctValues, { pctOfCurrent: true }));
    else if (entry.pct) gains.push(statBonus(entry.stat, [entry.pct], { pctOfCurrent: true }));
    if (entry.amountValues?.length) gains.push(statBonus(entry.stat, entry.amountValues, { lol: entry.lol }));
    else if (entry.amount) gains.push(statBonus(entry.stat, [entry.amount], { lol: entry.lol }));
    for (const ratio of entry.ratios ?? []) gains.push(`+${nums(ratio.values, ' %')} de tu ${statName(ratio.stat)} como ${statName(entry.stat)}${byRank(ratio.values)}`);
  }
  if (status.damageReductionValues?.length) gains.push(`un ${nums(status.damageReductionValues, ' %')} menos de daño recibido${byRank(status.damageReductionValues)}`);
  if (status.fixedAttacks) gains.push(`exactamente ${status.fixedAttacks} ataques por turno`);
  // Sin bonus de stat: el propio estado («Fantasmal»). Con bonus, el nombre solo si no es el de la stat.
  if (!gains.length) return [`«${status.name}»${status.value ? ` ${status.value}` : ''}`];
  return gains;
}

function statusTail(status: AbilitySelfStatus, lockExplained = false): string {
  const bits = [
    status.requiresChampionHit ? 'solo si golpea a un campeón' : '',
    status.cancelable ? 'puedes terminarlo antes con «Terminar»' : '',
    status.blocksAbility === false || lockExplained ? '' : 'mientras dura no se puede volver a usar la habilidad',
    status.blocksRecast ? 'tampoco se puede recastear mientras dura' : '',
    status.durationByStacks ? `la duración depende de las cargas de «${status.durationByStacks.from}»` : '',
  ].filter(Boolean);
  return bits.length ? ` (${bits.join('; ')})` : '';
}

export function mechanicsSummary(mechanics: AbilityMechanics | undefined, ability?: Ability | null, opts?: { byLevel?: boolean }): string[] {
  const prev = rankNote;
  rankNote = opts?.byLevel ? ' (según el nivel)' : ' (según el rango)';
  try {
    const lines = mechanicsSummaryInner(mechanics, ability);
    const kit = reducedKitSummaryLine(mechanics, ability, !!opts?.byLevel);
    return kit && (lines.length || ability?.kitReduced || mechanics?.reducedKit) ? [...lines, kit] : lines;
  } finally {
    rankNote = prev;
  }
}

const RULE_STAT_TEXT: Record<string, string> = {
  targetCurrentHp: 'la vida actual del objetivo',
  targetMaxHp: 'la vida m\u00e1xima del objetivo',
  targetMissingHp: 'la vida que le falta al objetivo',
  ad: 'tu AD total',
  bonusAd: 'tu AD adicional',
  baseAd: 'tu AD base',
  ap: 'tu AP',
  hp: 'tu vida m\u00e1xima',
  bonusHp: 'tu vida adicional',
};
const RULE_DAMAGE_WORD: Record<string, string> = { physical: 'f\u00edsico', magic: 'm\u00e1gico', true: 'verdadero' };
/** Texto claro de las reglas de efecto sencillas de una habilidad (da\u00f1o al auto-atacar); el resto, con la l\u00ednea gen\u00e9rica. */
function effectRuleLines(config: NonNullable<AbilityMechanics['effectRules']>, name?: string): string[] {
  const lines: string[] = [];
  for (const rule of config.rules) {
    if (rule.kind !== 'damage' || (rule.trigger !== 'on-attack' && rule.trigger !== 'on-hit')) return [];
    const scale = rule.lolScale ? 10 : 1;
    const parts = [
      ...(rule.flat ? [num(rule.flat / scale)] : []),
      ...(rule.ratios ?? []).map(ratio => `${num(ratio.pct)} % de ${RULE_STAT_TEXT[ratio.stat] ?? ratio.stat}`),
    ];
    if (!parts.length || rule.dice || rule.perLevel?.length) return [];
    const extra = [
      ...(rule.minValue != null ? [`m\u00ednimo ${num(rule.minValue / scale)}`] : []),
      ...(rule.nonChampionMax != null ? [`como mucho ${num(rule.nonChampionMax / scale)} contra no campeones`] : []),
    ];
    lines.push(`Tus AA hacen da\u00f1o ${RULE_DAMAGE_WORD[rule.damageType ?? 'physical'] ?? ''} adicional igual al ${parts.join(' + ')}${extra.length ? ` (${extra.join('; ')})` : ''}.`);
  }
  const byLevel = config.cooldownByLevel?.length ? config.cooldownByLevel : undefined;
  const cd = byLevel ? `${nums(byLevel)} turnos (seg\u00fan el nivel: 1-5 / 6-10 / 11-15 / 16+)` : config.cooldown ? turns(config.cooldown) : '';
  if (cd) lines.push(config.perTargetCooldown
    ? `No puede repetirse en el mismo objetivo durante ${cd}: ese objetivo queda inmune a este efecto (marca \u00ab${name ?? 'efecto'} (inmune)\u00bb en \u00e9l; no es un control). Contra otros objetivos s\u00ed se aplica.`
    : `Despu\u00e9s no se repite durante ${cd}.`);
  return lines;
}

function mechanicsSummaryInner(mechanics: AbilityMechanics | undefined, ability?: Ability | null): string[] {
  const out: string[] = [];
  const m = mechanics;
  // El AA potenciado sin «aplicar daño de la habilidad» ya explica su daño en su línea.
  if (ability && !(m?.empoweredAa && !m.empoweredAa.applyAbilityDamage)) {
    const dmg = damageSentence(ability.damage);
    if (dmg) out.push(dmg);
  }
  if (!m) {
    if (ability) out.push(...abilityLines(ability, undefined));
    return out;
  }

  // Pasivas (siempre activas con la habilidad aprendida).
  for (const entry of m.learnedStats ?? []) out.push(`Pasiva (siempre, con la habilidad aprendida): ${statBonus(entry.stat, entry.values)}.`);
  if (m.conditionalStats) {
    const cond = m.conditionalStats;
    const gains = cond.stats.map(entry => statBonus(entry.stat, entry.values, { pctOfCurrent: entry.pct }));
    out.push(`Pasiva: mientras se cumpla «${cond.label}», ganas ${joinY(gains)}. Pulsa el botón «${cond.label}» cuando se cumpla y «Quitar: ${cond.label}» cuando deje de cumplirse${cond.hintStatus ? ` (pasando el ratón por el botón ves qué enemigos tienen «${cond.hintStatus}» ahora)` : ''}${cond.stats.some(entry => entry.pct) ? '; el % se calcula al activarlo' : ''}.`);
  }
  if (m.aaOnHit) {
    const hit = m.aaOnHit;
    const parts = [
      hit.hp?.length ? `${nums(hit.hp, ' %')} de la vida ${hit.hpSource === 'current' ? 'actual' : hit.hpSource === 'missing' ? 'que le falta' : hit.hpSource === 'bonus' ? 'bonus' : 'máxima'} del objetivo${byRank(hit.hp)}` : '',
      hit.apPer100 ? `+${num(hit.apPer100)} % más por cada 100 de AP` : '',
      hit.ad?.length ? `${nums(hit.ad.map(value => value * 100), ' %')} de tu tirada de AD${hit.adSource === 'bonus' ? ' bonus' : ''}${byRank(hit.ad)}` : '',
    ].filter(Boolean);
    const stack = hit.perTargetStacks ? ` Se acumula en cada objetivo durante ${turns(hit.perTargetStacks.turns)}${hit.perTargetStacks.max ? ` (máximo ${hit.perTargetStacks.max})` : ''}.` : '';
    out.push(`${hit.always ? 'Pasiva: tus AA' : 'Mientras está activa, tus AA'} hacen daño extra${hit.type ? ` ${damageTypeName(hit.type)}` : ''}: ${parts.join(' ')}.${stack}`);
  }
  if (m.aaCritBonus) out.push(`Tus AA hacen un ${num(m.aaCritBonus.pctPerFace || 0)} % más de daño por cada cara de probabilidad de crítico.`);
  if (m.critNoDamage) out.push('Tus críticos no hacen daño extra.');
  if (m.critDoublesPassive) out.push('Con un crítico, el estado de la pasiva vale el doble.');
  for (const entry of m.levelThresholds ?? []) {
    const bits = [
      entry.rangeBonus ? `+${num(entry.rangeBonus)} de alcance` : '',
      entry.aaWave ? `tus AA lanzan una oleada${entry.aaWave.type ? ` de daño ${damageTypeName(entry.aaWave.type)}` : ''}${entry.aaWave.requiresMaxStacks ? ' (con las cargas al máximo)' : ''}` : '',
      entry.permanentMaxStacks ? 'las cargas permanentes pasan al máximo' : '',
    ].filter(Boolean);
    out.push(`Desde el nivel ${entry.level}${entry.name ? ` («${entry.name}»)` : ''}: ${joinY(bits) || 'sin cambios'}.`);
  }
  if (m.innateShield) {
    const shield = m.innateShield;
    const parts = [...(shield.flat?.length ? [`${nums(shield.flat)}${byRank(shield.flat)}`] : []), ...ratiosText(shield.ratios)];
    out.push(`Escudo automático de ${parts.join(' + ')}: empiezas el combate con él. Cuando se rompe, vuelve a los ${turnsList(shield.cooldown)}${shield.reducePerHit ? ` (${turns(shield.reducePerHit)} menos por cada enemigo golpeado)` : ''}.`);
  }

  // AA potenciado.
  if (m.empoweredAa) {
    const emp = m.empoweredAa;
    const does = [
      emp.aaDamagePct?.length ? `hace el ${nums(emp.aaDamagePct, ' %')} de tu tirada de AD${byRank(emp.aaDamagePct)}` : '',
      emp.applyAbilityDamage ? 'añade el daño de esta habilidad' : '',
      emp.nearbyTargets ? `también golpea a los enemigos que elijas a ${emp.nearbyRadius ? `${emp.nearbyRadius} casillas` : 'poca distancia'} o menos` : '',
    ].filter(Boolean);
    const more = [
      emp.critPct ? `Si es crítico: el ${num(emp.critPct)} % de esa tirada × tu DAÑO CRÍT.` : '',
      emp.healHpPct?.length ? `Te cura el ${nums(emp.healHpPct, ' %')} de tu vida ${emp.hpSource === 'current' ? 'actual' : emp.hpSource === 'missing' ? 'que te falta' : emp.hpSource === 'bonus' ? 'bonus' : 'máxima'}${emp.byLevel ? byLevelNote : byRank(emp.healHpPct)}${emp.healPerTarget ? ' por cada enemigo golpeado' : ''}.` : '',
      emp.heal ? `Te cura ${healAmount(emp.heal)}${emp.healPerTarget ? ' por cada enemigo golpeado' : ''}.` : '',
    ].filter(Boolean).join(' ');
    const cd = emp.cooldown?.length ? `Vuelve a estar listo ${turnsList(emp.cooldown).replace(rankNote, emp.byLevel ? byLevelNote : rankNote)} después` : '';
    const reduce = [
      emp.reduceOnAuto ? `${turns(emp.reduceOnAuto)} menos por cada AA${emp.reduceOnAutoChampionsMonsters ? ' a un campeón o monstruo' : ''}` : '',
      emp.reduceOnAbility ? `${turns(emp.reduceOnAbility)} menos al usar una habilidad` : '',
      emp.reduceOnStruck ? `${turns(emp.reduceOnStruck)} menos cuando te alcanza una habilidad` : '',
    ].filter(Boolean);
    out.push(`AA potenciado: tu siguiente AA ${joinY(does) || 'se potencia'}.${more ? ` ${more}` : ''}${cd ? ` ${cd}${reduce.length ? ` (${joinY(reduce)})` : ''}.` : ''}${emp.skipAboveHpPct ? ` No se activa si tienes más del ${num(emp.skipAboveHpPct)} % de vida.` : ''}`);
  }
  if (m.reduceEmpoweredAaOnHit) out.push(`Si golpea a un campeón, el AA potenciado vuelve ${turns(m.reduceEmpoweredAaOnHit)} antes.`);
  if (m.armedAa) {
    const armed = m.armedAa;
    const charges = armed.charges && armed.charges > 1 ? armed.charges : 1;
    const dmg = [
      armed.flat?.length ? nums(armed.flat) : '',
      armed.ad?.length ? `${nums(armed.ad.map(value => value * 100), ' %')} de tu tirada de AD${armed.adSource === 'bonus' ? ' bonus' : ''}` : '',
      armed.ap?.length ? `${nums(armed.ap.map(value => value * 100), ' %')} de tu tirada de AP${armed.apSource === 'bonus' ? ' bonus' : ''}` : '',
    ].filter(Boolean);
    const how = m.stacks?.armArmedAaAtMax ? 'Al completar las cargas' : 'Al usarla';
    const window = armed.turns ? ` durante ${turns(armed.turns)}${armed.refreshOnHit ? ' (cada AA potenciado renueva la duración)' : ''}` : '';
    const rank = [armed.flat, armed.ad, armed.ap].some(varies) ? rankNote : '';
    const type = armed.type ? damageTypeName(armed.type) : '';
    const dmgText = dmg.length ? `: ${charges > 1 ? 'cada uno hace' : 'hace'} ${dmg.join(' + ')} de daño${type ? ` ${type}` : ''} extra${rank}` : ' (daño extra)';
    const fxDur = armed.effectDuration ? ` durante ${turns(armed.effectDuration)}` : '';
    const fx = armed.effectName ? (charges > 1 && armed.effectOnLastCharge !== false ? ` El ${charges}.º aplica «${armed.effectName}»${fxDur}.` : ` ${charges > 1 ? 'Cada uno aplica' : 'Aplica'} «${armed.effectName}»${fxDur}.`) : '';
    const lock = armed.lockWhileArmed ? ` No se puede volver a usar mientras queden AA potenciados: queda libre al gastar ${charges > 1 ? `los ${charges}` : 'el AA'} o al acabar la duración.` : '';
    out.push(`${how} potencia ${charges > 1 ? `tus ${charges} siguientes AA` : 'tu siguiente AA'}${window}${dmgText}.${armed.critScales ? ' Si el AA es crítico, ese daño extra también se multiplica por el crítico.' : ''}${fx}${armed.endsSelfStatus ? ' Ese AA termina el estado propio de esta habilidad.' : ''}${lock}`);
  }
  if (m.markOnHit) {
    const mk = m.markOnHit;
    const who = [mk.onAa ? 'tus AA' : '', ...(mk.fromAbilities ?? []).map(name => `«${name}»`)].filter(Boolean);
    const extra = mk.whenLearned ? [mk.whenLearned.onAa ? 'tus AA' : '', ...(mk.whenLearned.fromAbilities ?? []).map(name => `«${name}»`)].filter(Boolean) : [];
    out.push(`Marca «${mk.name}» (${turns(mk.turns)}): la ${who.length ? `ponen ${joinY(who)}` : 'pone esta habilidad'} al golpear${extra.length ? `; si tienes aprendida «${mk.whenLearned!.ability}», también ${joinY(extra)}` : ''}.${mk.exclusive ? ' Solo un objetivo a la vez: al marcar a otro, se le quita al anterior.' : ''} Es una marca, no un control (la tenacidad no la reduce).`);
  }
  if (m.armArmedAa) out.push('Al usarla, arma tu AA armado.');
  if (m.onAbilityUse) out.push(`Cada vez que usas una habilidad: ${statBonus('atkSpePct', m.onAbilityUse.attackSpeed)} durante ${turns(m.onAbilityUse.turns)}.`);

  // Al usarla.
  if (m.allEnemies) out.push(`Su efecto va a todos los ${m.allEnemiesChampions ? 'campeones y jugadores' : ''} enemigos del combate a la vez, sin elegir objetivos.`.replace('los  enemigos', 'los enemigos'));
  if (m.buff) {
    const parts = [
      m.buff.attackSpeed?.length ? statBonus('atkSpePct', m.buff.attackSpeed) : '',
      m.buff.aaAd?.length ? `tus AA hacen el ${nums(m.buff.aaAd, ' %')} de tu AD${byRank(m.buff.aaAd)}` : '',
      m.buff.aaAppliesPassive ? 'tus AA aplican el estado de la pasiva' : '',
    ].filter(Boolean);
    out.push(`Al usarla, durante ${turns(m.buff.turns)}: ${joinY(parts) || 'se activa'}.`);
  }
  if (m.appliesPassive) out.push('Aplica el estado de la pasiva a los objetivos que golpea.');
  if (m.cleanse) out.push('Al usarla te quita los controles que tengas (aturdimiento, enraizamiento, silencio, ralentización…).');
  if (m.spellShield) {
    const shield = m.spellShield;
    const doubled = (m.learnedStats ?? []).map(entry => statBonus(entry.stat, entry.values.map(value => value * shield.learnedMultiplier)).replace(rankNote, ''));
    out.push(`Al usarla ganas «${shield.status}» durante ${turns(shield.turns)}: bloquea la siguiente habilidad enemiga que te alcance y se rompe solo (no hay que pulsar nada). Si bloquea algo, la pasiva de esta habilidad se multiplica por ${num(shield.learnedMultiplier)} durante ${turns(shield.breakTurns)}${doubled.length ? `: ${joinY(doubled)}` : ''}.`);
  }
  if (m.protect) {
    const who = m.protect.target === 'ally' ? 'el aliado que elijas recibe' : m.protect.target === 'allyOrSelf' ? 'tú o el aliado que elijas recibís' : 'recibes';
    out.push(`Al usarla, ${who} un ${nums(m.protect.damageReductionPct, ' %')} menos de daño${byRank(m.protect.damageReductionPct)} durante ${turns(m.protect.turns)}.`);
  }
  if (m.castPool) {
    const pool = m.castPool;
    const parts = [...(pool.flat?.length ? [`${nums(pool.flat)}${pool.flatByLevel ? byLevelNote : byRank(pool.flat)}`] : []), ...ratiosText(pool.ratios)];
    if (pool.perChampionHit) parts.push(`${num(pool.perChampionHit.pct)} % de tu ${ratioName(pool.perChampionHit.stat)} por cada campeón enemigo golpeado`);
    const who = pool.target === 'ally' ? 'al aliado que elijas' : pool.allAllies ? 'a ti y a todos tus aliados' : pool.alliesToo ? 'a ti y a los aliados que elijas' : 'a ti';
    const conds = [
      pool.turns ? `dura ${turns(pool.turns)}` : '',
      pool.requiresChampionHit ? 'solo si golpea a un campeón' : pool.requiresHit ? 'solo si golpea a algún enemigo' : '',
      pool.lowHpBonus ? `×${num(pool.lowHpBonus.multiplier)} si estás por debajo del ${num(pool.lowHpBonus.belowHpPct)} % de vida` : '',
      pool.delayTurns ? `llega tras ${turns(pool.delayTurns)} (o antes con «Curar ahora»)` : '',
      pool.requiresSelfStatus ? 'solo si ya tienes activo el estado propio' : '',
      pool.requiresSelfInArea ? 'solo si estás en el área' : '',
    ].filter(Boolean);
    out.push(`Al usarla da ${pool.kind === 'shield' ? 'un escudo' : 'una curación'} de ${parts.join(' + ') || '—'} ${who}${conds.length ? ` (${conds.join('; ')})` : ''}.`);
  }
  if (m.selfStatus) {
    const status = m.selfStatus;
    out.push(`Al usarla${status.requiresSelfInArea ? `, si marcas «${m.selfInAreaLabel ?? 'Estoy en el área'}»,` : ''} ganas ${joinY(statusGains(status))} durante ${turns(status.turns)}${statusTail(status)}.`);
  }
  // Estados propios: los que dependen de estar en el área / rastro van juntos en una frase.
  const statuses = m.selfStatuses ?? [];
  const inArea = statuses.filter(status => status.requiresSelfInArea);
  const always = statuses.filter(status => !status.requiresSelfInArea);
  const groupLine = (list: AbilitySelfStatus[], lead: string) => {
    const sameTurns = list.every(status => status.turns === list[0].turns);
    const gains = list.flatMap(status => statusGains(status).map(text => (sameTurns ? text : `${text} durante ${turns(status.turns)}`)));
    // Con la ficha completa, el bloqueo por su efecto va en su propia línea.
    const lockExplained = !!ability && typeof ability.effectDuration === 'number' && ability.effectDuration > 0;
    const tails = [...new Set(list.map(status => statusTail(status, lockExplained)).filter(Boolean))].join('');
    return `${lead} ganas ${joinY(gains)}${sameTurns ? ` durante ${turns(list[0].turns)}` : ''}${tails}.`;
  };
  if (always.length) out.push(groupLine(always, 'Al usarla'));
  const areaLabel = m.selfInAreaLabel ?? 'Estoy en el área';
  const areaCond = /^estoy /i.test(areaLabel) ? `Si estás ${areaLabel.replace(/^estoy /i, '')}` : `Si marcas «${areaLabel}»`;
  if (inArea.length) out.push(groupLine(inArea, `${areaCond},`));
  if (m.selfInArea || inArea.length || m.selfStatus?.requiresSelfInArea) {
    out.push(m.trailTurns
      ? `Al usarla, marca «${areaLabel}» si ya estás dentro. La estela dura ${turns(m.trailTurns)}: si entras después, pulsa el botón «${areaLabel}» (en la habilidad) para ganar esos bonus.`
      : `Al usarla, marca «${areaLabel}» si estás dentro del área.`);
  } else if (m.trailTurns) out.push(`Deja una estela durante ${turns(m.trailTurns)}.`);
  if (m.hitStatus) out.push(`Al golpear: los ${m.hitStatus.championsLargeMonstersOnly ? 'campeones y monstruos grandes' : 'enemigos'} golpeados quedan con «${m.hitStatus.name}» durante ${turns(m.hitStatus.turns)}.`);
  if (m.centerEffect) out.push(`Centro del área: tras usarla eliges cuáles de los alcanzados estaban en el centro; esos también quedan con «${m.centerEffect.name}»${m.centerEffect.values?.length ? ` ${nums(m.centerEffect.values.map(value => (Math.abs(value) <= 1 ? value * 100 : value)), ' %')}${byRank(m.centerEffect.values)}` : ''} durante ${turns(m.centerEffect.duration)} (se deshace junto con la habilidad).`);
  if (m.resistShred) {
    const what = m.resistShred.armor === false ? 'RM' : m.resistShred.mr === false ? 'armadura' : 'armadura y RM';
    const when = m.stacks ? (m.noAction ? 'Al completar las cargas' : 'Al golpear y al completar las cargas') : 'Al golpear';
    out.push(`${when}: el objetivo pierde un ${nums(m.resistShred.pct, ' %')} de ${what}${byRank(m.resistShred.pct)} durante ${turns(m.resistShred.turns)} (no es un control: la tenacidad no lo reduce).`);
  }
  if (m.mark) {
    const mark = m.mark;
    const when = mark.detonateOn === 'aa' ? 'tu siguiente AA' : mark.detonateOn === 'ability' ? `tu siguiente habilidad${mark.detonateNeedsDamage ? ' de daño' : ''}` : `tu siguiente AA o habilidad${mark.detonateNeedsDamage ? ' de daño' : ''}`;
    const refund = mark.refundMana ? ` Si la detona una habilidad, recuperas ${mark.refundMana.flat?.length ? `${nums(mark.refundMana.flat)} de maná${byRank(mark.refundMana.flat)}` : 'maná'}${mark.refundMana.refundCost ? ' más el coste de esa habilidad' : ''}.` : '';
    const area = mark.areaPick && ability?.area ? ' La explosión sale bajo el marcado y cubre el área dibujada: tras detonarla eliges a qué otros enemigos alcanza (mismo daño, se deshace con la habilidad).' : '';
    const head = mark.applyOnAbilityHit && m.noAction
      ? `Tus habilidades de daño marcan a los alcanzados durante ${turns(mark.turns)} (no es un control: la tenacidad no la reduce). ${when.charAt(0).toUpperCase()}${when.slice(1)} contra un marcado gasta la marca${mark.damageOnDetonate !== false ? ' y provoca una explosión con el daño de arriba (al instante)' : ''}; esa misma habilidad no vuelve a marcarlo.`
      : `Marca al objetivo durante ${turns(mark.turns)}: ${when} contra él la detona${mark.damageOnDetonate !== false ? ' y entonces hace el daño' : ''}.${mark.applyOnAbilityHit ? ' Tus habilidades de daño también ponen la marca.' : ''}`;
    out.push(`${head}${area}${refund}`);
  }
  if (m.trap) {
    const trap = m.trap;
    const name = trap.name ?? 'el efecto';
    const list = trap.eruptEffect?.length ? trap.eruptEffect : trap.eruptEffectName ? [{ name: trap.eruptEffectName, duration: trap.eruptEffectDuration ? [trap.eruptEffectDuration] : undefined }] : [];
    const sameDur = list.length > 1 && list.every(effect => JSON.stringify(effect.duration ?? []) === JSON.stringify(list[0].duration ?? []));
    const effects = sameDur
      ? [`${joinY(list.map(effect => `«${effect.name}»`))}${list[0].duration?.length ? ` durante ${turnsList(list[0].duration)}` : ''}`]
      : list.map(effect => `«${effect.name}»${effect.duration?.length ? ` durante ${turnsList(effect.duration)}` : ''}`);
    const start = trap.applyOnPlace
      ? `Al usarla ya hace su daño y deja «${name}» durante ${turns(trap.turns)}.`
      : `Al usarla coloca «${name}» (dura ${turns(trap.turns)}) sin golpear todavía.`;
    const detonate = `Cuando termine «${name}», pulsa «Detonar» y elige a quién afecta para ${trap.damageOnDetonate === false ? '' : 'hacer el daño de la habilidad y '}aplicar ${joinY(effects) || 'sus efectos'}. Si se rompió y no queda nadie, pulsa «Detonar» sin elegir a nadie.`;
    out.push(`${start} ${detonate}`);
  }
  if (m.returnStrike) out.push(`Al volver, hace otra vez el mismo daño, esta vez ${damageTypeName(m.returnStrike.type)}.`);
  if (m.strikes) out.push(`Golpea ${nums(m.strikes.count)} veces${byRank(m.strikes.count)}${m.strikes.perBonusAtkSpe ? `, +1 por cada ${num(m.strikes.perBonusAtkSpe)} % de velocidad de ataque bonus` : ''}.`);
  if (m.execute) {
    const exe = m.execute;
    out.push(`Ejecuta: si el objetivo tiene el ${num(exe.hpPct)} % de su vida máxima o menos, muere.${exe.fear ? ` Si lo consigue, los enemigos cercanos quedan con «${exe.fear.name}»${exe.fear.value ? ` ${exe.fear.value}` : ''} durante ${turns(exe.fear.turns)}.` : ''}`);
  }
  if (m.damageLowHp) {
    const low = m.damageLowHp;
    out.push(`Hace ×${num(low.multiplier)} de daño si el objetivo está por debajo del ${num(low.belowHpPct)} % de su vida máxima${low.missingMaxBonusPct ? ` (y hasta un ${num(low.missingMaxBonusPct)} % más según la vida que le falte)` : ''}.`);
  }
  if (m.isolated?.singleTarget) {
    if (m.isolated.multiplier) out.push(`Si alcanza a un solo objetivo, hace ×${num(m.isolated.multiplier)} de daño (base y escalado). Se aplica solo cuando eliges exactamente 1 objetivo; con 2 o más, daño normal a cada uno.`);
    if (m.isolated.slowPct) out.push(`Si alcanza a un solo objetivo, lo ralentiza un ${num(m.isolated.slowPct)} %.`);
  } else {
    if (m.isolated?.multiplier) out.push(`Si el objetivo está aislado (sin aliados cerca), hace ×${num(m.isolated.multiplier)} de daño: marca «Objetivo aislado» al elegir objetivos.`);
    if (m.isolated?.slowPct) out.push(`Si el objetivo está aislado, lo ralentiza un ${num(m.isolated.slowPct)} %.`);
  }
  if (m.lifeSteal) out.push(m.lifeSteal.efficacy >= 100 ? 'Su daño te cura con tu robo de vida.' : `Su daño te cura con tu robo de vida al ${num(m.lifeSteal.efficacy)} %.`);
  if (m.stackDamage) {
    const dmg = m.stackDamage;
    out.push(`Daño extra ${damageTypeName(dmg.type ?? 'magic')}: el ${nums(dmg.pct, ' %')} de las cargas permanentes de «${dmg.from}»${dmg.byLevel ? byLevelNote : byRank(dmg.pct)}.`);
  }
  if (m.resetSectorShots) out.push(`Al usarla recuperas ${m.resetSectorShots.count} ${m.resetSectorShots.count === 1 ? 'disparo' : 'disparos'} de «${m.resetSectorShots.from}»${m.resetSectorShots.requiresChampionHit ? ' si golpea a un campeón' : ''}.`);

  // Usos, cargas y recast.
  if (m.recast) {
    const rec = m.recast;
    const phased = !!ability?.variants?.length && ability.phaseMode !== 'choose';
    const recastPhase = phased && ability ? ` (es la fase «${phaseLabel(ability, 1)}»)` : '';
    const window = rec.turns ? `durante ${turns(rec.turns)}` : 'hasta que lo uses';
    out.push(`Después de usarla puedes volver a lanzarla ${rec.times === 1 ? 'una vez' : `${rec.times} veces`} con el botón «Recast»${recastPhase}, ${window}${rec.whileEffect ? ' y solo mientras su efecto siga en algún objetivo (si se quita de todos, se acaba el recast)' : ''}. El recast no cuesta maná${m.noAction ? '' : ', pero gasta 1 habilidad del turno'}.`);
  }
  if (m.recastOnTakedown) {
    const rec = m.recastOnTakedown;
    const who = rec.champion ? 'un campeón enemigo' : 'un enemigo';
    const window = rec.turns ? ` durante ${turns(rec.turns)}` : ' (se guarda hasta que la uses)';
    out.push(rec.manaOnly
      ? `Si derribas a ${who} (golpe final, o asistencia: le dañaste en los últimos 2 turnos), puedes volver a usarla ${rec.times === 1 ? 'una vez' : `${rec.times} veces`} pagando solo el maná: no gasta habilidad del turno y se puede aunque siga su efecto${window}${rec.max ? `; máximo ${rec.max} guardado${rec.max === 1 ? '' : 's'}` : ''}. El botón pasa a «Reusar».`
      : `Si derribas a ${who} (golpe final, o asistencia: le dañaste en los últimos 2 turnos), puedes volver a lanzarla gratis (sin maná) ${rec.times === 1 ? 'una vez' : `${rec.times} veces`}${window}${rec.max ? `; máximo ${rec.max}` : ''}. Gasta 1 habilidad del turno.`);
  }
  if (m.charges) out.push(`Se usa con cargas: empiezas con ${m.charges.start} (máximo ${m.charges.max}) y recuperas 1 cada ${turnsList(m.charges.recharge) || '—'}.${m.charges.reducePerChampionHit ? ` Cada campeón enemigo golpeado (con AA o habilidad) adelanta la recarga ${turns(m.charges.reducePerChampionHit)}.` : ''}`);
  if (m.sectorShots) {
    const shots = m.sectorShots;
    const when = shots.trigger === 'cast' ? 'al usar la habilidad' : shots.trigger === 'both' ? 'al golpear con un AA o al usar la habilidad' : 'al golpear con un AA';
    out.push(`Tiene ${shots.count} disparos (uno por dirección${shots.labels?.length ? `: ${shots.labels.join(', ')}` : ''}) que se lanzan ${when}. Cada disparo vuelve a los ${turnsList(shots.cooldown)}${shots.byLevel ? byLevelNote : ''}${shots.gap?.length ? `; entre un disparo y otro hay que esperar ${turnsList(shots.gap)}` : ''}.`);
  }
  if (m.toggle) {
    const tt = m.toggle.turns ?? [];
    const dur = !tt.length || tt.every(value => value === 0) ? 'hasta que la apagues' : `durante ${turnsList(tt)}${tt.some(value => value === 0) ? ' (0 = hasta que la apagues)' : ''}`;
    out.push(`Interruptor: al usarla se enciende ${dur}; pulsa «Desactivar» para apagarla sin coste.${m.toggle.fixedAttacks ? ` Mientras está encendida tienes exactamente ${m.toggle.fixedAttacks} ataques por turno.` : ''}`);
  }
  if (m.costHpMaxPct) out.push(`Además cuesta el ${num(m.costHpMaxPct)} % de tu vida máxima${m.costHpMinCurrentPct ? ` (no se puede usar por debajo del ${num(m.costHpMinCurrentPct)} % de vida)` : ''}.`);
  if (m.costStacks) out.push(`Cada vez que la usas, cuesta ${num(m.costStacks.amount)} de maná más durante ${turns(m.costStacks.turns)} (hasta ${m.costStacks.max} veces).`);
  if (m.noAction) out.push('No gasta la habilidad del turno.');

  // Cargas temporales y permanentes.
  if (m.stacks) {
    const st = m.stacks;
    const triggers = [
      stacksOnAa(st) ? 'al golpear con un AA' : '',
      stacksOnAbilityHit(st) ? (st.requiresDamage === false ? 'al acertar una habilidad' : 'al acertar una habilidad que haga daño') : '',
      st.fromAbilities?.length ? `al acertar con ${st.fromAbilities.map(name => `«${name}»`).join(' o ')}${st.fromAbilitiesStacks && st.fromAbilitiesStacks > 1 ? ` (${st.fromAbilitiesStacks} cargas por uso)` : ''}` : '',
      st.onChampionTakedown ? 'al derribar a un campeón' : '',
      st.onNonChampionKill ? 'al matar a un súbdito o monstruo' : '',
      st.onChampionCc ? 'al aplicar un control a un campeón' : '',
    ].filter(Boolean);
    const extra = [
      st.stat && st.perStack?.length ? `Cada carga da ${statBonus(st.stat, st.perStack)}.` : '',
      st.onMaxHeal ? `Al llegar al máximo te curas ${healAmount(st.onMaxHeal) || ''}`.trim() + '.' : '',
      st.onMaxStatus ? `Con las cargas al máximo ganas «${st.onMaxStatus.name ?? 'el estado'}».` : '',
      st.armArmedAaAtMax ? `Al llegar al máximo se arma el AA${st.armArmedAaTurns ? ` (dura ${turns(st.armArmedAaTurns)})` : ''}.` : '',
      st.consumeAtMax ? 'Al llegar al máximo se gastan.' : '',
      st.onMaxDamage !== false && (ability?.damage?.hp?.length || ability?.damage?.ad?.length || ability?.damage?.ap?.length || ability?.damage?.flat?.length) ? `Al completar las cargas, ese objetivo recibe el daño de arriba (se aplica solo${st.onMaxAdFromHit ? '; el % de AD sale de la tirada de AD del golpe que completa las cargas' : ''}).` : '',
      ...(st.onMaxSelfStats ?? []).map(entry => `Al completar las cargas ganas ${statBonus(entry.stat, entry.values)} durante ${turns(entry.turns)} (se renueva si vuelves a completarlas).`),
      st.onMaxCooldown ? `Después, el efecto del máximo no se repite hasta pasados ${turns(st.onMaxCooldown)} (sigues ganando cargas).` : '',
      st.required ? `La habilidad solo se puede usar con ${st.required} cargas (las gasta).` : '',
      st.countersPerTarget ? 'Las cargas se cuentan por separado en cada objetivo.' : '',
    ].filter(Boolean);
    out.push(`Cargas: ganas 1${st.perTarget ? ' por cada enemigo golpeado' : ''} ${joinO(triggers) || '(sin disparador)'}; duran ${turns(st.turns)} (se renuevan al ganar otra), máximo ${st.max}.${extra.length ? ` ${extra.join(' ')}` : ''}`);
  }
  if (m.requireStacks) out.push(`Solo se puede usar con ${m.requireStacks.count} cargas de «${m.requireStacks.from}» (${m.requireStacks.consume === false ? 'no las gasta' : 'las gasta'}).`);
  if (m.permanentStacks) {
    const perm = m.permanentStacks;
    const bits = [
      perm.onAbilityChampionHit === false ? '' : '+1 por cada campeón enemigo distinto golpeado con una habilidad que haga daño',
      perm.onTakedown ? `+${perm.takedownChampion ?? 1} al derribar a un campeón${perm.takedownOther ? ` (+${perm.takedownOther} si no es campeón)` : ''}` : '',
    ].filter(Boolean);
    const per = perm.stat && perm.perStack?.length ? ` Cada carga da ${statBonus(perm.stat, perm.perStack).replace(rankNote, perm.byLevel ? byLevelNote : rankNote)}.` : '';
    out.push(`Cargas permanentes (se guardan en la ficha entre combates)${bits.length ? `: ${bits.join('; ')}` : ''}.${per}`);
  }
  if (m.grantPermanent) {
    const grant = m.grantPermanent;
    const how = grant.perConsumedStack ? '1 por cada carga gastada' : grant.maxPerCast ? `1 por cada campeón golpeado, como máximo ${grant.maxPerCast} por uso` : '1 por cada campeón distinto golpeado';
    out.push(`Da cargas permanentes a «${grant.from}»: ${how}${grant.onKill ? '; también al matar súbditos o monstruos' : ''}.`);
  }

  // Muerte, derribos y evolución.
  if (m.takedownHeal) {
    const heal = m.takedownHeal;
    const parts = [...(heal.flat?.length ? [`${nums(heal.flat)}${heal.flatByLevel ? byLevelNote : byRank(heal.flat)}`] : []), ...ratiosText(heal.ratios)];
    out.push(`Al derribar a ${heal.champion ? 'un campeón' : 'un enemigo'}, te curas${parts.length ? ` ${parts.join(' + ')}` : ''}.`);
  }
  if (m.deathBurst) out.push(`Al morir: «${m.deathBurst.name ?? 'Explosión'}» durante ${turns(m.deathBurst.turns)}${m.deathBurst.pct ? ` (+${num(m.deathBurst.pct)} % de ${statName(m.deathBurst.stat ?? 'spe')})` : ''} y después explota.`);
  if (m.evolutions?.slots.length) out.push(`Da evoluciones permanentes según el rango: ${m.evolutions.slots.join(' / ')}.`);
  if (m.evolve) out.push(`Se puede evolucionar a «${m.evolve.name}» (es una elección permanente).`);
  if (m.allyAura) {
    const aura = m.allyAura;
    const what = aura.stats.map(entry => `+${nums(entry.values, ' %').replace(/ % \/ /g, ' / ')} de ${statName(entry.stat)}${byRank(entry.values)}`).join(' y ');
    out.push(`Al usarla deja \u00ab${aura.name}\u00bb durante ${turns(aura.turns)}: quien elijas de ${aura.selfToo === false ? 'los campeones aliados' : 'ti y los campeones aliados'}${aura.range ? ` (a ${aura.range} casillas o menos de ella)` : ''} gana ${what}${aura.selfToo === false ? '' : ', sumado a lo que ya des por la pasiva'}. No se acumula: usarla otra vez la renueva.`);
  }
  if (m.noEffectLock) out.push('Se puede volver a usar aunque su efecto siga activo.');
  const ruleLines = m.effectRules?.rules.length ? effectRuleLines(m.effectRules, ability?.name) : [];
  if (ruleLines.length) out.push(...ruleLines);
  else if (m.effectRules?.rules.length) out.push(`Tiene ${m.effectRules.rules.length === 1 ? '1 regla de efecto' : `${m.effectRules.rules.length} reglas de efecto`} (como las de los objetos)${m.effectRules.cooldown ? `; no se repite hasta pasados ${turns(m.effectRules.cooldown)}${m.effectRules.perTargetCooldown ? ' en cada objetivo' : ''}` : ''}.`);
  out.push(...describeCombatTraits(m.combatTraits));
  if (ability) out.push(...abilityLines(ability, m));
  return out;
}

/** Bloqueo por su efecto y fases (coste propio, daño, sin efecto). */
function abilityLines(ability: Ability, m: AbilityMechanics | undefined): string[] {
  const out: string[] = [];
  const dur = typeof ability.effectDuration === 'number' && ability.effectDuration > 0 ? ability.effectDuration : 0;
  const effectName = (ability.effectName ?? '').trim() || ability.effect?.[0]?.name || 'su efecto';
  if (dur && ability.effectTarget === 'enemy' && !m?.trap) {
    out.push(`Pone «${effectName}» durante ${turns(dur)}. Mientras siga en algún objetivo, la habilidad no se puede volver a usar${m?.recast ? ' (salvo el recast)' : ''}; queda libre en cuanto se le quite a todos (por duración, limpieza, tenacidad…).`);
  } else if (dur && ability.effectTarget !== 'enemy' && m?.selfStatus?.blocksAbility !== false) {
    out.push(`Mientras dure su efecto en ti (${turns(dur)}), no se puede volver a usar${m?.recastOnTakedown?.manaOnly ? ' (salvo con el reuso por derribo)' : m?.recastOnTakedown || m?.recast ? ' (salvo con el recast)' : ''}.`);
  }
  const variants = ability.variants ?? [];
  variants.forEach((variant, index) => {
    const label = phaseLabel(ability, index + 1);
    const bits: string[] = [];
    const isRecast = !!m?.recast && ability.phaseMode !== 'choose' && index === 0;
    if (isRecast) { /* el coste ya está en la línea del recast */ } else if (variant.cost && variant.cost !== ability.cost) bits.push(`cuesta ${variant.cost}`);
    const dmg = damageSentence(variant.damage, 'daño');
    if (dmg) bits.push(`hace ${dmg.replace(/\.$/, '').replace(': ', ' de ')}`);
    if (variant.noEffect) bits.push('no pone ningún efecto');
    else if (variant.effectName || variant.effect?.length) bits.push(`pone «${variant.effectName || variant.effect?.[0]?.name}»${variant.effectDuration ? ` durante ${turns(variant.effectDuration)}` : ''}`);
    if (bits.length) out.push(`${cap(`fase «${label}»`)}${isRecast ? ' (el recast)' : ''}: ${bits.join('; ')}.`);
  });
  if (variants.length && ability.phaseMode === 'choose') out.push('Las fases se eligen al usarla.');
  else if (variants.length && !m?.recast) out.push('Las fases van en orden: cada uso pasa a la siguiente.');
  return out;
}
