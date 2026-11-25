import { rollDamageStat } from '../players/abilityDamage';
import { ampRoll, type RollAmp } from '../../data/rollAmps';
import { fmt, rollText } from './combatResult';

/**
 * Escalados de AD / AP de habilidades (curas, escudos, disparos…): siempre sobre la TIRADA de los dados de esa stat.
 * «3% AP» = 3% de lo que salga al tirar los dados de AP. apLol / adLol (antiguo) se tratan igual que AP / AD.
 * AD / AP bonus: se tiran solo los dados bonus (misma convención que el daño de habilidades).
 */
type Stats = Record<string, unknown>;
const bonusOf = (stats: Stats): Record<string, unknown> | undefined => (stats.bonus && typeof stats.bonus === 'object' ? stats.bonus as Record<string, unknown> : undefined);
type Rolled = { value: number; label: string; text: string };

const ROLLED: Record<string, { key: 'ad' | 'ap'; bonus: boolean; label: string }> = {
  ad: { key: 'ad', bonus: false, label: 'tirada de AD' },
  adLol: { key: 'ad', bonus: false, label: 'tirada de AD' },
  ap: { key: 'ap', bonus: false, label: 'tirada de AP' },
  apLol: { key: 'ap', bonus: false, label: 'tirada de AP' },
  bonusAd: { key: 'ad', bonus: true, label: 'tirada de AD bonus' },
  bonusAp: { key: 'ap', bonus: true, label: 'tirada de AP bonus' },
};

function rollOne(value: unknown, random: () => number): { value: number; text: string } {
  if (typeof value === 'number' && Number.isFinite(value)) return { value, text: fmt(value) };
  if (typeof value === 'string' && value.trim() && value.trim() !== '-') {
    try {
      const roll = rollDamageStat(value, random);
      return { value: roll.total, text: rollText(roll) };
    } catch {
      const parsed = Number(value.replace(',', '.'));
      if (Number.isFinite(parsed)) return { value: parsed, text: fmt(parsed) };
    }
  }
  return { value: 0, text: '0' };
}

export const isRolledScalingStat = (stat: string): boolean => stat in ROLLED || stat === 'baseAd';

/** Tira la stat (null si no es AD / AP). Con amps, suma los «% a la tirada» de ítems como en el daño. */
export function rollScalingStat(stat: string, stats: Stats | undefined, random: () => number = Math.random, amps: readonly RollAmp[] = []): Rolled | null {
  if (!stats) return null;
  if (stat === 'baseAd') {
    const total = rollOne(stats.ad, random);
    const bonus = rollOne(bonusOf(stats)?.ad, random);
    return { value: Math.max(0, total.value - bonus.value), label: 'tirada de AD base', text: `${total.text} − AD bonus ${bonus.text}` };
  }
  const cfg = ROLLED[stat];
  if (!cfg) return null;
  const one = rollOne(cfg.bonus ? bonusOf(stats)?.[cfg.key] : stats[cfg.key], random);
  const amp = ampRoll(cfg.key, Math.max(0, one.value), amps);
  return { value: amp.total, label: cfg.label, text: `${one.text}${amp.bonus ? ` + ${fmt(amp.bonus)} (ítems) = ${fmt(amp.total)}` : ''}` };
}
