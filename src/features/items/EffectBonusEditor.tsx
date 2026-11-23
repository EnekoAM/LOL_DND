import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CD_START_MODES,
  DAMAGE_TYPES,
  EFFECT_RULE_KINDS,
  EFFECT_TRIGGERS,
  MAX_EFFECT_RULES,
  SCALING_STATS,
  appliesToOptions,
  configSummary,
  configTimingText,
  durationText,
  LOL_SCALE,
  LOL_SCALE_KINDS,
  lolScaled,
  ruleAppliesTo,
  ruleSummary,
  type RuleAppliesTo,
  type EffectBonusConfig,
  type EffectRule,
  expandLevelTiers,
} from '../../data/effectBonus';
import {
  FORMULA_KINDS,
  RANGE_MODES,
  STACK_KINDS,
  cdStartChoiceOf,
  configWarnings,
  dropUnusedFields,
  hasValue,
  linearLevels,
  lolDiceStatOfRule,
  rangeModeOf,
  ruleFieldVisible,
  ruleWarnings,
  serializeConfig,
  valueModeOf,
  withCdStartChoice,
  withRangeMode,
  withValueMode,
  type CdStartChoice,
  type RangeMode,
  type ValueMode,
} from '../../data/effectEditorModel';
import { STAT_COLUMNS } from '../calculos/statLine';
import { lolDiceNote, lolToDice } from '../../data/lolDiceTable';

type Props = {
  id: string;
  /** Config propia del id (undefined = no tiene). */
  own: EffectBonusConfig | undefined;
  /** Config del efecto base (solo variantes): se usa si la variante no tiene propia. */
  inherited?: EffectBonusConfig;
  canEdit: boolean;
  onSave: (config: EffectBonusConfig | null) => Promise<void>;
};

const numberOrUndefined = (text: string): number | undefined => {
  const value = Number(text.replace(',', '.'));
  return text.trim() === '' || !Number.isFinite(value) ? undefined : value;
};

const kindLabel = (kind: string): string => EFFECT_RULE_KINDS.find(entry => entry.id === kind)?.label ?? kind;

/** \u00ab?\u00bb con la explicaci\u00f3n (tooltip). */
const Help = ({ text }: { text: string }) => (
  <span className="bx-help" title={text} aria-label={text} role="img">?</span>
);

const Field = ({ label, help, children, wide }: { label: string; help?: string; children: ReactNode; wide?: boolean }) => (
  <label className={wide ? 'bx-field bx-field--wide' : 'bx-field'}>
    <span className="bx-field__label">{label}{help && <Help text={help} />}</span>
    {children}
  </label>
);

const NumberField = ({ label, help, value, onChange, step = 'any', placeholder }: {
  label: string; help?: string; value: number | undefined; onChange: (value: number | undefined) => void; step?: string; placeholder?: string;
}) => (
  <Field label={label} help={help}>
    <input type="number" step={step} value={value ?? ''} placeholder={placeholder} onChange={e => onChange(numberOrUndefined(e.target.value))} />
  </Field>
);

const Check = ({ label, help, checked, onChange, disabled }: { label: string; help?: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) => (
  <label className="bx-check">
    <input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
    <span>{label}</span>
    {help && <Help text={help} />}
  </label>
);

const shortNum = (value: number): string => String(Math.round(value * 100) / 100).replace('.', ',');

/** \u00abDe X a Y (lineal)\u00bb: rellena los 20 niveles. */
const LinearFill = ({ lol, onFill }: { lol: boolean; onFill: (values: number[]) => void }) => {
  const [from, setFrom] = useState<number | undefined>(undefined);
  const [to, setTo] = useState<number | undefined>(undefined);
  return (
    <div className="bx-linear">
      <NumberField label={lol ? 'De (nivel 1, LoL)' : 'De (nivel 1)'} value={from} onChange={setFrom} />
      <NumberField label={lol ? 'A (nivel 20, LoL)' : 'A (nivel 20)'} value={to} onChange={setTo} />
      <button type="button" className="bx-btn" disabled={from == null || to == null} onClick={() => { if (from != null && to != null) onFill(linearLevels(from, to, lol ? 0 : 2)); }}>
        {'Rellenar los 20 niveles (lineal)'}
      </button>
    </div>
  );
};

const Warnings = ({ list }: { list: string[] }) => list.length ? (
  <ul className="bx-warn">{list.map((text, i) => <li key={i}>{text}</li>)}</ul>
) : null;

/** Bloque plegable; se abre solo si ya tiene algo puesto. */
const Fold = ({ title, used, children }: { title: string; used: number; children: ReactNode }) => (
  <details className="bx-fold" open={used > 0 ? true : undefined}>
    <summary>{title}{used > 0 ? ` (${used} en uso)` : ''}</summary>
    <div className="bx-grid">{children}</div>
  </details>
);

const H = {
  trigger: 'Qu\u00e9 tiene que pasar en combate para que la regla se aplique.',
  range: 'Cuerpo a cuerpo = rango de ataque total 1 o menos (el 0 cuenta); a distancia = m\u00e1s de 1.',
  rangedPct: 'A distancia, el valor de la regla es este % del de cuerpo a cuerpo (p. ej. 75).',
  hpBelow: 'La regla se activa cuando la vida del portador baja de este %. En \u00abSiempre\u00bb: solo vale mientras su vida est\u00e9 por debajo (justo en el % no).',
  takenTypes: 'Al recibir da\u00f1o / un AA: solo salta si el da\u00f1o recibido es de estos tipos (ninguno = cualquiera). Si el golpe no dice su tipo (da\u00f1o a mano), se pregunta. Si no vale, ni salta ni gasta el CD.',
  takenChampions: 'Al recibir da\u00f1o / un AA: solo salta si quien hace el da\u00f1o es un campe\u00f3n (player o campe\u00f3n). Si no se sabe quien (da\u00f1o a mano), se pregunta.',
  hpAbove: 'Solo en \u00abSiempre\u00bb: la regla vale mientras la vida del portador est\u00e9 por encima de este % (justo en el % no). Se mira con la vida del momento.',
  kind: 'Qu\u00e9 hace la regla cuando se aplica.',
  appliesTo: 'A qui\u00e9n le llega el efecto de la regla.',
  critDamagePct: 'El siguiente AA del portador (b\u00e1sico f\u00edsico) critea solo, aunque no saque cr\u00edtico, con este % del da\u00f1o cr\u00edtico total: da\u00f1o \u00d7 (1 + X% \u00d7 (DA\u00d1O CR\u00cdT \u2212 1)). Con DA\u00d1O CR\u00cdT 1,5 y 80% \u2192 \u00d7 1,4; con Filo infinito (1,9) \u2192 \u00d7 1,72. Si el jugador marca cr\u00edtico, cuenta el cr\u00edtico normal (m\u00e1s alto). Con CD por objetivo, solo si ese objetivo no tiene la marca. Pon el disparo en \u00abAl aplicar efecto de impacto\u00bb y, si es solo contra campeones, \u00abSolo si el objetivo es un campe\u00f3n\u00bb.',
  critCharges: 'Con un disparador que no es el AA (p. ej. Al usar la R): los siguientes N AA critean (cargas). Duran los turnos de la regla / del efecto; cada AA f\u00edsico gasta una. Bombardeo inicial: 3 AA en 4 t.',
  critIfCritPct: 'Si el AA ya era cr\u00edtico (cr\u00edtico marcado a mano), critea con este % del da\u00f1o cr\u00edtico total en vez del normal. Bombardeo inicial: 100.',
  critIfCritTruePct: 'Si el AA ya era cr\u00edtico: adem\u00e1s, este % del da\u00f1o del AA (antes de mitigar) como da\u00f1o verdadero. Bombardeo inicial: 15.',
  overheal: 'Si la cura pasa de la vida m\u00e1xima, lo que sobra se da como vida temporal (caduca sola) durante estos turnos. Del LoL: segundos \u00f7 2 (Golpe de escudo de luz: 8 s \u2192 4). Vac\u00edo = se pierde.',
  pickTargets: 'Curaci\u00f3n / escudo en \u00e1rea: cuando salta, en combate se abre una ventana con los de su bando vivos (casillas) y se eligen los que alcanza. El portador sale en la lista pero NO va marcado: puede quedar fuera. \u00abNinguno\u00bb, Escape o cerrar = no se aplica a nadie (el CD se gasta igual). Con esto, \u00abRecibe el efecto\u00bb no se usa.',
  valueMode: 'Fijo: un n\u00famero. Por nivel: un valor para cada nivel del 1 al 20. Dados: se tiran al aplicar.',
  perLevel: 'Hasta 20 valores separados por \u00ab/\u00bb, del nivel 1 al 20.',
  levelFrom: 'El valor por nivel sale del nivel de cada objetivo, no del portador (Medall\u00f3n, Redenci\u00f3n).',
  dice: 'Ejemplo: 4d10+13 o 2d8.',
  diceFlat: 'N\u00famero que se suma a la tirada (opcional).',
  ratio: 'Suma un % de una estad\u00edstica (del portador o del objetivo).',
  missingHp: 'El da\u00f1o sube hasta este % seg\u00fan la vida que le falta al objetivo (75 = hasta +75 %).',
  ownDuration: 'Si esta regla dura distinto que el efecto. Vac\u00edo = usa la duraci\u00f3n del efecto.',
  maxStacks: 'Cu\u00e1ntas veces se acumula como mucho (bonus por acumulaci\u00f3n).',
  stacksPerTrigger: 'Cu\u00e1ntas cargas permanentes suma cada vez que se cumple el \u00abCu\u00e1ndo\u00bb (1 por defecto). No pasa del m\u00e1ximo de acumulaciones.',
  permanent: 'Cada vez suma las cargas por activaci\u00f3n (1 por defecto) en la ficha del personaje y se conserva entre combates; el bonus solo cuenta con el \u00edtem equipado.',
  stackValue: 'Cada activación calcula el valor de la regla con las stats de ese momento (p. ej. 0,7 + 0,06% de la vida máx. antes de ganar) y lo SUMA a lo guardado en la ficha: 10 de vida acumulada = +10 de vida. Sin marcar, la ficha guarda un contador y suma valor × cargas. En la ficha se ve redondeado hacia abajo (los % con 2 decimales).',
  triggerAtMax: 'Solo se aplica al llegar al m\u00e1ximo de acumulaciones; luego se reinicia.',
  perTargetCounter: 'El contador (cada N / acumulaciones) va por separado para cada objetivo.',
  everyN: 'Solo se aplica una de cada N veces que se cumple el \u00abCu\u00e1ndo\u00bb.',
  requiresMax: 'Solo se aplica si otra regla de este efecto est\u00e1 al m\u00e1ximo de acumulaciones (3.er AA de Guinsoo).',
  delay: 'El efecto se aplica dentro de N turnos en vez de al momento.',
  half: 'Pasados N turnos el escudo baja a la mitad.',
  bounceStacks: 'Cargas del golpe (Eco de Luden: 6). La primera es para el objetivo principal; cada una de las dem\u00e1s golpea a un enemigo adicional con el mismo da\u00f1o. En combate se eligen los adicionales (hasta cargas - 1); las que se queden sin objetivo suman da\u00f1o al principal.',
  bounceLeftover: 'Por cada carga que no encuentra enemigo adicional, el principal recibe este % de da\u00f1o extra (Eco de Luden: 20). Ej.: 6 cargas y 2 adicionales elegidos = 3 sobrantes = +60% al principal.',
  counterOnly: 'La carga se guarda (ficha del player; campeones / NPC: solo este combate) pero no da stats por s\u00ed misma. Otra regla del efecto puede escalar con \u00abCargas permanentes de este efecto\u00bb (Eminencia: +3 AD del LoL por carga). Pon esta regla ANTES que la que escala, para que cuente la carga nueva.',
  championTakedownOnly: 'Solo cuenta si el derrotado es un campe\u00f3n (player o campe\u00f3n); no NPC, monstruos ni personalizados. Asistencia = haberle da\u00f1ado desde tu turno anterior (marca de 2 turnos en el objetivo) sin darle el golpe final.',
  ccSlowIfMelee: 'Con \u00abSolo inmovilizaciones\u00bb: una ralentizaci\u00f3n tambi\u00e9n cuenta si el portador es cuerpo a cuerpo (rango \u2264 1). A distancia solo cuentan las inmovilizaciones.',
  championTargetsOnly: 'Solo salta si el objetivo es un campe\u00f3n (player o campe\u00f3n); contra NPC, monstruos o personalizados no hace nada ni gasta el CD.',
  multiEnemyChampionPct: 'Al aplicarse, el combate pregunta \u00ab\u00bfHay m\u00e1s de un campe\u00f3n enemigo cerca?\u00bb (S\u00ed / No). Solo con S\u00ed se suma este %. Escape o cerrar = No. Se sugiere S\u00ed si hay m\u00e1s de un campe\u00f3n enemigo vivo en el combate, pero decides t\u00fa.',
  ccImmobilizeOnly: 'Solo cuenta si el control inmoviliza (como en el LoL): aturdir, enraizar, lanzar por los aires / empujar, suprimir, dormir, encantar, asustar, provocar, estasis. Sin marcar vale cualquier control (tambi\u00e9n ralentizar, silenciar, cegar...). Se dispara cuando el portador aplica el estado a un enemigo (habilidades, activas y reglas de \u00edtems); los objetivos de la regla son los controlados.',
  extendDuration: 'Si el objetivo ya tiene este estado activo, volver a aplicarlo SUMA los turnos (quedan + duraci\u00f3n). Sin marcar se renueva a la duraci\u00f3n completa (lo normal en el LoL: \u00abreaplicar alarga\u00bb suele ser renovar).',
  decays: 'El bonus empieza entero y baja a partes iguales al empezar cada turno de quien lo tiene, hasta 0 al acabar la duración (valor × turnos que quedan / turnos totales). Los % guardan decimales; los planos se redondean al más cercano.',
  hot: 'La cura total se calcula al dispararse (valor + escalados \u00d7 poder de curaci\u00f3n) y se reparte en N tramos iguales: el 1.\u00ba al momento y uno al empezar cada turno de quien la recibe. Si vuelve a saltar, sustituye lo que quedaba.',
  unseen: 'Turnos sin ser visto para armar el siguiente AA.',
  armed: 'Despu\u00e9s de ser visto, el AA armado dura estos turnos.',
  amp: 'Quien tenga este estado recibe este % m\u00e1s de da\u00f1o.',
  ampBonusHp: 'Amplifica el da\u00f1o seg\u00fan la vida adicional del OBJETIVO (vida m\u00e1x. menos la base de su rol / nivel, como est\u00e1 en la app): +1% por cada X, hacia abajo. Recuerdos de lord Dominik: X = 2 (100 de vida del LoL = 2), m\u00e1x. 15%. Con esto no hace falta el valor fijo.',
  outOfCombat: 'Condici\u00f3n: la regla solo vale si el portador lleva al menos X turnos suyos sin combatir con campeones enemigos (campeones / players del otro bando; NPC, monstruos y personalizados no cuentan). Cuenta como combate: hacerle o recibir de \u00e9l da\u00f1o, o aplicarle o recibir de \u00e9l un control. Los turnos se cuentan al empezar cada turno del portador, como las duraciones: con X = 2, si combate en su turno vuelve a valer al empezar su segundo turno despu\u00e9s. Al empezar el combate cuenta como fuera de combate. Del LoL: segundos \u00f7 2 hacia arriba (Haunt: 3 s \u2192 2). Vac\u00edo = sin condici\u00f3n.',
  alternate: 'Alterna (Yuxtaposici\u00f3n): las reglas de este efecto con grupo A y B se turnan. Cada disparo que cuenta (p. ej. AA contra un campe\u00f3n con \u00abSolo si el objetivo es un campe\u00f3n\u00bb) aplica solo las del grupo que toca y pasa al otro: A, B, A... Las reglas sin grupo se aplican siempre. Lo que toca se guarda en el combate (chip \u00abSiguiente: ...\u00bb en la ficha) y vuelve a A al empezar un combate.',
  ampSource: 'Amplifica el da\u00f1o: qu\u00e9 da\u00f1o del portador cuenta. \u00abHabilidades\u00bb = solo el da\u00f1o de sus habilidades (no AA ni da\u00f1o de objetos); \u00abAtaques b\u00e1sicos\u00bb = solo AA. Con un \u00abCu\u00e1ndo\u00bb que no sea \u00abSiempre\u00bb, cada disparo suma una carga (hasta \u00abM\u00e1ximo de acumulaciones\u00bb, dura \u00abDura\u00bb y se renueva con cada carga) y el % es por carga; el golpe que gana la carga no la usa.',
  damageTypes: 'Amplifica el daño: solo el daño de estos tipos que haga el portador (ninguno marcado = todos). El valor fijo es el % extra (20 = × 1,2). Con «Solo si el objetivo tiene menos de (% vida)» se mira su vida antes del golpe.',
  crit: 'Si marcas cr\u00edtico, el da\u00f1o extra del cr\u00edtico va a este % de potencia.',
  note: 'Texto libre que sale en el registro de combate. No cambia ning\u00fan c\u00e1lculo.',
  targetHp: 'Solo se aplica si el objetivo tiene menos de este % de vida.',
  cd: 'Turnos que tarda en poder volver a aplicarse (por portador).',
  cdLevel: 'Un CD distinto para cada tramo de nivel del portador: 1-5, 6-10, 11-15 y 16-20.',
  cdStart: 'Cu\u00e1ndo empieza a contar el enfriamiento.',
  perTarget: 'El CD se pone en el objetivo golpeado: cada objetivo tiene el suyo.',
  cdOnCrit: 'Si el AA es cr\u00edtico, el CD baja estos turnos EN LUGAR de los de \u00abCada AA reduce el CD\u00bb (no se suman). R\u00e1faga: 0.5 normal, 1 con cr\u00edtico. Admite decimales.',
  cdOnAttack: 'Cada auto-ataque (AA) del portador baja el CD que le queda a este efecto en estos turnos (admite decimales: 0.5 = medio turno). Al llegar a 0 vuelve a estar disponible. En pantalla se redondea hacia arriba.',
  duration: 'Turnos que dura el efecto. Las reglas usan esta duraci\u00f3n salvo que tengan una propia.',
  once: 'Tras aplicarse no vuelve a dispararse en este combate (Medall\u00f3n, Sterak, Zhonya...).',
  maxTargets: 'Al usar la activa, a cu\u00e1ntos enemigos como mucho afecta.',
  charges: 'Usos que se gastan y se recargan solos (Flujo de man\u00e1): empieza con \u00abinicio\u00bb, como mucho \u00abm\u00e1ximo\u00bb, recarga 1 cada N turnos.',
  discharge: 'Con el Vigor al m\u00e1ximo, usar una habilidad que golpea tambi\u00e9n lo descarga (Espada ciclovoltaica).',
  forever: 'Guarda -1: dura hasta que termine el combate (o hasta que se gaste, p. ej. un escudo de hechizos que bloquea una habilidad). 0 no es infinito.',
  lol: 'Escribe el n\u00famero del LoL (100, 150...). Fuera del editor y en combate se usa / 10 (la vida aqu\u00ed es la del LoL / 10). Solo el fijo y el por nivel: los escalados (% de armadura, % de vida...) y los dados no cambian. Sin redondeo intermedio: el total se redondea como siempre (curas y escudos, al m\u00e1s cercano).',
  hits: 'Las reglas del efecto solo se aplican cuando el portador llega a N aplicaciones sobre el MISMO objetivo dentro de la ventana (Eclipse: 2). Cada disparo del efecto (p. ej. \u00abAl infligir da\u00f1o o aplicar control\u00bb) suma 1 en cada objetivo, como mucho 1 por acci\u00f3n (lo que llega a menos de 2,5 s del anterior en ese objetivo es la misma acci\u00f3n). Al completarse: se aplican las reglas a ese objetivo (y las de \u00abportador\u00bb, una vez) y empieza el CD; en CD no cuenta.',
  hitsWindow: 'Turnos que dura el contador en el objetivo (baja al empezar el turno del objetivo). 1 = las aplicaciones tienen que llegar antes de que el objetivo vuelva a actuar (en la pr\u00e1ctica, en el mismo turno del portador: 2 s del LoL).',
  hitsChampions: 'Solo cuentan objetivos campeones (player o campe\u00f3n), no NPC, monstruos ni personalizados.',
  chain: 'El golpe del Vigor al m\u00e1ximo salta a N objetivos.',
  chainLevel: 'Objetivos del Vigor al m\u00e1ximo seg\u00fan el nivel del portador (incluye al principal; manda sobre el n\u00famero fijo). Hasta 20 valores separados por \u00ab/\u00bb; con menos (p. ej. 4/5/6/7/8 del LoL) se reparten en tramos iguales del nivel 1 al 20.',
  chainOnHit: 'Los objetivos secundarios del encadenado reciben tambi\u00e9n los efectos de impacto (on-hit) de los \u00edtems del portador, como si les hubiera golpeado (no el da\u00f1o del AA, ni el Vigor, ni los efectos \u00abal auto-atacar\u00bb).',
  nonChampionFlat: 'Sustituye al fijo cuando el objetivo no es un campe\u00f3n (NPC, monstruo o personalizado). Usa el mismo escalado: con \u00abEscala LoL\u00bb, 90 = 9.',
  lolDice: 'Escribe el AD / AP que da el LoL (4, 40, 75...). En un bonus de stat se guarda ese valor (aunque no llegue a 1d6) y se suma al AD/AP total antes de convertir. En da\u00f1o se rellenan los dados: 1d6 cada 15 de AD o cada 20 de AP; lo que sobra suma +1d2 o +1d4 (AD: 5-9 / 10-14; AP: 7-13 / 14-19). Si luego cambias los dados a mano, se olvida el valor del LoL.',
};

const RuleCard = ({ rule, index, config, onChange, onRemove, onMoveUp, onMoveDown }: {
  rule: EffectRule; index: number; config: EffectBonusConfig; onChange: (rule: EffectRule) => void; onRemove: () => void;
  /** Subir / bajar la regla en la lista (undefined = ya est\u00e1 en el extremo). */
  onMoveUp?: () => void; onMoveDown?: () => void;
}) => {
  const set = (patch: Partial<EffectRule>) => {
    const next: EffectRule = { ...rule, ...patch };
    for (const key of Object.keys(patch) as (keyof EffectRule)[]) if (patch[key] === undefined) delete (next as Record<string, unknown>)[key];
    onChange(next);
  };
  const show = (field: keyof EffectRule) => ruleFieldVisible(field, rule);
  const [valueMode, setValueMode] = useState<ValueMode>(() => valueModeOf(rule));
  const [ownDuration, setOwnDuration] = useState(rule.duration != null);
  const [perLevelText, setPerLevelText] = useState(() => rule.perLevel?.join('/') ?? '');
  const ratios = rule.ratios ?? [];
  const range = rangeModeOf(rule);
  const options = appliesToOptions(rule.kind);
  const formula = FORMULA_KINDS.includes(rule.kind) || show('flat') || show('ratios') || show('perLevel');
  const stacksUsed = [rule.maxStacks, rule.permanent, rule.counterOnly, rule.stacksPerTrigger, rule.triggerAtMax, rule.perTargetCounter, rule.everyN, rule.requiresMaxStacks].filter(hasValue).length;
  const advancedUsed = [rule.delayTurns, rule.unseenTurns, rule.armedTurnsAfterSeen, rule.damageAmpPct, rule.critPotencyPct, rule.note].filter(hasValue).length;
  const warnings = ruleWarnings(rule, config, kindLabel(rule.kind));
  // AD / AP del LoL -> dados d6 (1d6 cada 15 AD / 20 AP) (Bonus de stat AD / AP y da\u00f1o).
  const lolStat = lolDiceStatOfRule(rule);
  const lolDice = lolStat && rule.lolDice != null ? lolToDice(lolStat, rule.lolDice) : null;
  const showLolDice = !!lolStat && valueMode !== 'level' && (valueMode === 'dice' || rule.kind === 'stat' || rule.lolDice != null);
  const applyLolDice = (value: number | undefined) => {
    if (value === undefined || !lolStat) { set({ lolDice: undefined }); return; }
    const result = lolToDice(lolStat, value);
    if (!result) return;
    // Bonus de stat AD/AP: se guarda el valor LoL aunque la conversion a dados sea 0.
    // No se persisten los dados derivados (el preview sale de lolToDice); asi no choca el validador de dados.
    setValueMode(rule.kind === 'stat' ? 'flat' : (result.dice > 0 ? 'dice' : 'flat'));
    set({
      lolDice: value,
      dice: rule.kind === 'stat' ? undefined : (result.dice > 0 ? result.text : undefined),
      flat: rule.kind === 'stat' ? undefined : (result.dice > 0 ? undefined : rule.flat),
      perLevel: undefined,
      lolScale: undefined,
    });
  };

  const changeTriggerOrKind = (patch: Partial<EffectRule>) => {
    const merged = { ...rule, ...patch };
    const next = dropUnusedFields(merged);
    // Regla de da\u00f1o / curaci\u00f3n / escudo / vida temporal sin valor todav\u00eda: empieza en escala LoL.
    if (patch.kind && LOL_SCALE_KINDS.includes(patch.kind) && !LOL_SCALE_KINDS.includes(rule.kind) && rule.flat == null && !rule.perLevel?.length && !rule.dice) next.lolScale = true;
    // Si \u00abA qui\u00e9n\u00bb no vale para el nuevo tipo, vuelve al de por defecto.
    if (patch.kind) {
      const list = appliesToOptions(patch.kind);
      if (!(rule.appliesTo && list.some(option => option.id === rule.appliesTo) && rule.appliesTo !== list[0].id)) delete next.appliesTo;
      if (patch.kind === 'damage' && !next.damageType) next.damageType = 'physical';
    }
    setValueMode(valueModeOf(next));
    onChange(next);
  };

  return (
    <div className="bx-rule">
      <div className="bx-rule__head">
        <strong>{`Regla ${index + 1}`}</strong>
        <span className="bx-rule__summary">{ruleSummary(rule)}</span>
        <span className="bx-rule__move">
          <button type="button" className="bx-btn bx-move" disabled={!onMoveUp} onClick={onMoveUp} title="Subir regla" aria-label="Subir regla">{'\u25b2'}</button>
          <button type="button" className="bx-btn bx-move" disabled={!onMoveDown} onClick={onMoveDown} title="Bajar regla" aria-label="Bajar regla">{'\u25bc'}</button>
        </span>
        <button type="button" className="bx-remove" onClick={onRemove} title="Quitar esta regla">Quitar</button>
      </div>

      <div className="bx-steps">
        <fieldset className="bx-step">
          <legend>{'1. Cu\u00e1ndo'}</legend>
          <div className="bx-grid">
            <Field label={'Cu\u00e1ndo se aplica'} help={H.trigger} wide>
              <select value={rule.trigger} onChange={e => changeTriggerOrKind({ trigger: e.target.value as EffectRule['trigger'] })}>
                {EFFECT_TRIGGERS.map(trigger => <option key={trigger.id} value={trigger.id}>{trigger.label}</option>)}
              </select>
            </Field>
            {show('championTakedownOnly') && <Check label={'Solo derribos de campeones'} help={H.championTakedownOnly} checked={!!rule.championTakedownOnly} onChange={checked => set({ championTakedownOnly: checked || undefined })} />}
            {show('ccImmobilizeOnly') && <Check label={'Solo inmovilizaciones (no ralentizar / silenciar)'} help={H.ccImmobilizeOnly} checked={!!rule.ccImmobilizeOnly} onChange={checked => set({ ccImmobilizeOnly: checked || undefined })} />}
            {show('ccSlowIfMelee') && (rule.ccImmobilizeOnly || rule.ccSlowIfMelee) && <Check label={'...o ralentizar si el portador es cuerpo a cuerpo'} help={H.ccSlowIfMelee} checked={!!rule.ccSlowIfMelee} onChange={checked => set({ ccSlowIfMelee: checked || undefined })} />}
            {show('takenDamageTypes') && (
              <Field label={'Solo da\u00f1o recibido de (ninguno = cualquiera)'} help={H.takenTypes} wide>
                <span className="bx-checks">
                  {DAMAGE_TYPES.map(type => (
                    <label key={type.id}>
                      <input type="checkbox" checked={!!rule.takenDamageTypes?.includes(type.id)} onChange={e => { const list = (rule.takenDamageTypes ?? []).filter(entry => entry !== type.id); const next = e.target.checked ? [...list, type.id] : list; set({ takenDamageTypes: next.length ? next : undefined }); }} />
                      {` ${type.label}`}
                    </label>
                  ))}
                </span>
              </Field>
            )}
            {show('takenFromChampionsOnly') && <Check label={'Solo da\u00f1o recibido de campeones'} help={H.takenChampions} checked={!!rule.takenFromChampionsOnly} onChange={checked => set({ takenFromChampionsOnly: checked || undefined })} />}
            {show('championTargetsOnly') && <Check label={'Solo si el objetivo es un campe\u00f3n'} help={H.championTargetsOnly} checked={!!rule.championTargetsOnly} onChange={checked => set({ championTargetsOnly: checked || undefined })} />}
            {show('alternate') && (
              <Field label={'Alterna (golpe A / B)'} help={H.alternate}>
                <select value={rule.alternate ?? ''} onChange={e => set({ alternate: (e.target.value || undefined) as EffectRule['alternate'], ...(e.target.value ? {} : { alternateName: undefined }) })}>
                  <option value="">{'No alterna'}</option>
                  <option value="a">{'Grupo A (primer golpe)'}</option>
                  <option value="b">{'Grupo B (segundo golpe)'}</option>
                </select>
              </Field>
            )}
            {show('alternateName') && rule.alternate && (
              <Field label={'Nombre del golpe'} help={H.alternate}>
                <input type="text" maxLength={20} placeholder={rule.alternate === 'a' ? 'Luz' : 'Oscuridad'} value={rule.alternateName ?? ''} onChange={e => set({ alternateName: e.target.value || undefined })} />
              </Field>
            )}
            {show('hpBelowPct') && <NumberField label={'Vida del portador por debajo de (%)'} help={H.hpBelow} value={rule.hpBelowPct} onChange={hpBelowPct => set({ hpBelowPct })} placeholder="30" />}
            {show('hpAbovePct') && <NumberField label={'Vida del portador por encima de (%)'} help={H.hpAbove} value={rule.hpAbovePct} onChange={hpAbovePct => set({ hpAbovePct })} placeholder="50" />}
            {show('outOfCombatTurns') && <NumberField label={'Fuera de combate con campeones enemigos durante X turnos'} help={H.outOfCombat} step="1" placeholder="2" value={rule.outOfCombatTurns} onChange={outOfCombatTurns => set({ outOfCombatTurns: outOfCombatTurns && outOfCombatTurns >= 1 ? Math.min(99, Math.round(outOfCombatTurns)) : undefined })} />}
            <Field label={'Cuerpo a cuerpo / distancia'} help={H.range}>
              <select value={range} onChange={e => onChange(withRangeMode(rule, e.target.value as RangeMode))}>
                {RANGE_MODES.map(mode => <option key={mode.id} value={mode.id}>{mode.label}</option>)}
              </select>
            </Field>
            {(range === 'ranged-pct' || rule.rangedPct != null) && <NumberField label={'A distancia: % del valor'} help={H.rangedPct} value={rule.rangedPct} onChange={rangedPct => set({ rangedPct: rangedPct ?? 75 })} />}
          </div>
        </fieldset>

        <fieldset className="bx-step">
          <legend>{'2. Qu\u00e9 hace'}</legend>
          <div className="bx-grid">
            <Field label={'Tipo de efecto'} help={H.kind} wide>
              <select value={rule.kind} onChange={e => changeTriggerOrKind({ kind: e.target.value as EffectRule['kind'] })}>
                {EFFECT_RULE_KINDS.map(kind => <option key={kind.id} value={kind.id}>{kind.label}</option>)}
              </select>
            </Field>
            {show('stat') && (
              <Field label={'Estad\u00edstica que cambia'}>
                <select value={rule.stat ?? ''} onChange={e => set({ stat: e.target.value || undefined })}>
                  <option value="">{'Elige\u2026'}</option>
                  {STAT_COLUMNS.map(column => <option key={column.key} value={column.key}>{column.title}</option>)}
                  <option value="adaptiveForce">{'Fuerza adaptativa (LoL: 0,6 AD o 1 AP por punto; solo \u00abSiempre\u00bb)'}</option>
                </select>
              </Field>
            )}
            {show('damageType') && (
              <Field label={'Tipo de da\u00f1o'}>
                <select value={rule.damageType ?? (rule.kind === 'burn' ? 'magic' : 'physical')} onChange={e => set({ damageType: (e.target.value || undefined) as EffectRule['damageType'] })}>
                  {rule.kind !== 'damage' && rule.kind !== 'burn' && <option value="">{'(quitar: no se usa con este tipo)'}</option>}
                  {DAMAGE_TYPES.map(type => <option key={type.id} value={type.id}>{type.label}</option>)}
                </select>
              </Field>
            )}
            {show('slowPct') && <NumberField label={'Ralentizaci\u00f3n (%)'} value={rule.slowPct} onChange={slowPct => set({ slowPct })} />}
            {show('statusName') && (
              <Field label={'Nombre del estado'}>
                <input type="text" maxLength={40} value={rule.statusName ?? ''} onChange={e => set({ statusName: e.target.value || undefined })} />
              </Field>
            )}
            {show('count') && <NumberField label={'Veces extra'} step="1" value={rule.count} onChange={count => set({ count })} />}
            {show('vs') && (
              <Field label={'Reduce el da\u00f1o de'}>
                <select value={rule.vs ?? 'all'} onChange={e => set({ vs: e.target.value === 'aa' ? 'aa' : e.target.value === 'crit' ? 'crit' : 'all' })}>
                  <option value="all">{'Todo'}</option>
                  <option value="aa">{'Solo auto-ataques'}</option>
                  <option value="crit">{'Solo golpes cr\u00edticos recibidos (el golpe entero)'}</option>
                </select>
              </Field>
            )}
            {show('action') && (
              <Field label={'Acci\u00f3n extra'}>
                <input type="text" maxLength={40} placeholder="ability" value={rule.action ?? ''} onChange={e => set({ action: e.target.value || undefined })} />
              </Field>
            )}
            {show('fromDamagePct') && <NumberField label={rule.trigger.startsWith('on-deal-') ? '% del da\u00f1o infligido' : '% del da\u00f1o recibido'} value={rule.fromDamagePct} onChange={fromDamagePct => set({ fromDamagePct })} />}
            {show('fromManaSpentPct') && <NumberField label={'% del coste de la habilidad'} value={rule.fromManaSpentPct} onChange={fromManaSpentPct => set({ fromManaSpentPct })} />}
            {show('healFromDealtPct') && <NumberField label={'Cura al portador el % del da\u00f1o hecho'} value={rule.healFromDealtPct} onChange={healFromDealtPct => set({ healFromDealtPct })} />}
            {show('nonChampionFlat') && <NumberField label={'Fijo contra no campeones'} help={H.nonChampionFlat} placeholder="90" value={rule.nonChampionFlat} onChange={nonChampionFlat => set({ nonChampionFlat })} />}
            {show('nonChampionFlat') && rule.nonChampionFlat != null && lolScaled(rule) && <span className="bx-lol">{`= ${rule.nonChampionFlat / 10}`}</span>}
            {show('multiEnemyChampionPct') && <NumberField label={'+% si hay m\u00e1s de un campe\u00f3n enemigo cerca (pregunta al aplicar)'} help={H.multiEnemyChampionPct} placeholder="80" value={rule.multiEnemyChampionPct} onChange={multiEnemyChampionPct => set({ multiEnemyChampionPct: multiEnemyChampionPct && multiEnemyChampionPct > 0 ? multiEnemyChampionPct : undefined })} />}
            {show('bounceStacks') && <NumberField label={'Rebota a enemigos adicionales (cargas)'} help={H.bounceStacks} step="1" placeholder="6" value={rule.bounceStacks} onChange={value => set(value && value >= 2 ? { bounceStacks: Math.min(20, Math.floor(value)) } : { bounceStacks: undefined, bounceLeftoverPct: undefined })} />}
            {(rule.bounceStacks || rule.bounceLeftoverPct != null) && <NumberField label={'+% al principal por carga sobrante'} help={H.bounceLeftover} value={rule.bounceLeftoverPct ?? 20} onChange={value => set({ bounceLeftoverPct: value == null ? undefined : Math.max(0, Math.min(500, value)) })} />}
            {show('healOverTurns') && (
              <Check
                label={'Repartir en N turnos'}
                help={H.hot}
                checked={rule.healOverTurns != null}
                onChange={checked => {
                  const base = rule.duration ?? config.duration;
                  set({ healOverTurns: checked ? (base && base >= 2 ? Math.min(20, base) : 3) : undefined });
                }}
              />
            )}
            {show('healOverTurns') && rule.healOverTurns != null && (
              <NumberField label={'Tramos (1 ahora + 1 al empezar cada turno)'} help={H.hot} step="1" value={rule.healOverTurns} onChange={healOverTurns => set({ healOverTurns })} />
            )}
            {show('critDamagePct') && <NumberField label={'Da\u00f1o cr\u00edtico total (%)'} help={H.critDamagePct} step="1" placeholder="80" value={rule.critDamagePct} onChange={critDamagePct => set({ critDamagePct: critDamagePct && critDamagePct > 0 ? Math.min(500, critDamagePct) : undefined })} />}
            {show('critCharges') && <NumberField label={'AA cr\u00edticos (cargas)'} help={H.critCharges} step="1" placeholder="3" value={rule.critCharges} onChange={critCharges => set({ critCharges: critCharges && critCharges >= 1 ? Math.min(20, Math.floor(critCharges)) : undefined })} />}
            {show('critIfCritPct') && <NumberField label={'Si ya era cr\u00edtico: da\u00f1o cr\u00edtico total (%)'} help={H.critIfCritPct} step="1" placeholder="100" value={rule.critIfCritPct} onChange={critIfCritPct => set({ critIfCritPct: critIfCritPct && critIfCritPct > 0 ? Math.min(500, critIfCritPct) : undefined })} />}
            {show('critIfCritTruePct') && <NumberField label={'Si ya era cr\u00edtico: % del da\u00f1o como verdadero'} help={H.critIfCritTruePct} placeholder="15" value={rule.critIfCritTruePct} onChange={critIfCritTruePct => set({ critIfCritTruePct: critIfCritTruePct && critIfCritTruePct > 0 ? Math.min(1000, critIfCritTruePct) : undefined })} />}
            {show('overhealTempHpTurns') && <NumberField label={'Lo que sobra de la cura \u2192 vida temporal (turnos)'} help={H.overheal} step="1" placeholder="4" value={rule.overhealTempHpTurns} onChange={overhealTempHpTurns => set({ overhealTempHpTurns: overhealTempHpTurns && overhealTempHpTurns >= 1 ? Math.min(99, Math.round(overhealTempHpTurns)) : undefined })} />}
            {show('halfAfterTurns') && <NumberField label={'El escudo baja a la mitad tras (turnos)'} help={H.half} step="1" value={rule.halfAfterTurns} onChange={halfAfterTurns => set({ halfAfterTurns })} />}
            {show('targetHpBelowPct') && <NumberField label={'Solo si el objetivo tiene menos de (% vida)'} help={H.targetHp} value={rule.targetHpBelowPct} onChange={targetHpBelowPct => set({ targetHpBelowPct })} />}
        {show('damageTypes') && (
          <Field label={'Tipos de daño (ninguno = todos)'} help={H.damageTypes} wide>
            <span className="bx-checks">
              {DAMAGE_TYPES.map(type => (
                <label key={type.id}>
                  <input type="checkbox" checked={!!rule.damageTypes?.includes(type.id)} onChange={e => { const list = (rule.damageTypes ?? []).filter(entry => entry !== type.id); const next = e.target.checked ? [...list, type.id] : list; set({ damageTypes: next.length ? next : undefined }); }} />
                  {` ${type.label}`}
                </label>
              ))}
            </span>
          </Field>
        )}
        {show('ampSource') && (
          <Field label={'Solo da\u00f1o de'} help={H.ampSource}>
            <select value={rule.ampSource ?? ''} onChange={e => set({ ampSource: e.target.value === 'ability' || e.target.value === 'attack' ? e.target.value : undefined })}>
              <option value="">{'Todo'}</option>
              <option value="ability">{'Habilidades'}</option>
              <option value="attack">{'Ataques b\u00e1sicos'}</option>
            </select>
          </Field>
        )}
        {show('ampPerTargetBonusHp') && <NumberField label={'+1% cada X de vida adicional del objetivo'} help={H.ampBonusHp} placeholder="2" value={rule.ampPerTargetBonusHp} onChange={ampPerTargetBonusHp => set({ ampPerTargetBonusHp: ampPerTargetBonusHp && ampPerTargetBonusHp > 0 ? ampPerTargetBonusHp : undefined })} />}
        {show('ampMaxPct') && (rule.ampPerTargetBonusHp != null || rule.ampMaxPct != null) && <NumberField label={'M\u00e1ximo (%)'} help={H.ampBonusHp} placeholder="15" value={rule.ampMaxPct} onChange={ampMaxPct => set({ ampMaxPct: ampMaxPct && ampMaxPct > 0 ? ampMaxPct : undefined })} />}
            {show('lifeSteal') && <Check label={'Aplica robo de vida'} help={'Cura al portador el da\u00f1o hecho por su robo de vida % (Hidra voraz).'} checked={!!rule.lifeSteal} onChange={checked => set({ lifeSteal: checked || undefined })} />}
            {show('pulseEachTurn') && <Check label={'Se repite cada turno (zona)'} help={'El da\u00f1o se repite cada turno del portador mientras duren las marcas.'} checked={!!rule.pulseEachTurn} onChange={checked => set({ pulseEachTurn: checked || undefined })} />}
            {show('spellShield') && <Check label={'Es un escudo de hechizos'} help={'Bloquea la siguiente habilidad enemiga y se rompe.'} checked={!!rule.spellShield} onChange={checked => set({ spellShield: checked || undefined })} />}
          </div>
        </fieldset>

        <fieldset className="bx-step">
          <legend>{'3. A qui\u00e9n'}</legend>
          <div className="bx-grid">
            {options.length > 1 ? (
              <Field label={'Recibe el efecto'} help={H.appliesTo} wide>
                <select
                  value={ruleAppliesTo(rule)}
                  onChange={e => {
                    const value = e.target.value as RuleAppliesTo;
                    set({ appliesTo: value === options[0].id ? undefined : value });
                  }}
                >
                  {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              </Field>
            ) : <span className="bx-fixed">{options[0]?.label ?? 'Portador'}</span>}
            {show('pickTargets') && <Check label={'Elegir objetivos al aplicar (\u00e1rea)'} help={H.pickTargets} checked={!!rule.pickTargets} onChange={checked => set({ pickTargets: checked || undefined })} />}
          </div>
        </fieldset>

        {formula && (
          <fieldset className="bx-step">
            <legend>{'4. Valor'}</legend>
            <div className="bx-grid">
              <Field label={'C\u00f3mo se calcula'} help={H.valueMode}>
                <select value={valueMode} onChange={e => { const mode = e.target.value as ValueMode; setValueMode(mode); onChange(withValueMode(rule, mode)); }}>
                  <option value="flat">{'Valor fijo'}</option>
                  <option value="level">{'Por nivel (1-20)'}</option>
                  {(rule.kind === 'damage' || !!lolStat || valueMode === 'dice') && <option value="dice">{'Dados'}</option>}
                </select>
              </Field>
              {((LOL_SCALE_KINDS.includes(rule.kind) && valueMode !== 'dice') || rule.lolScale) && (
                <Check label={`Valor del LoL (\u00f7${LOL_SCALE})`} help={H.lol} checked={rule.lolScale === true} onChange={checked => set({ lolScale: checked ? true : undefined })} />
              )}
              {showLolDice && lolStat && (
                <NumberField label={`${lolStat.toUpperCase()} del LoL (dados d6)`} help={H.lolDice} placeholder={'p. ej. 40'} value={rule.lolDice} onChange={applyLolDice} />
              )}
              {showLolDice && (lolDice || (rule.permanent && rule.lolDice != null)) && (
                <span className="bx-lol">{`${lolDice ? `= ${lolDiceNote(lolDice)}` : ''}${rule.permanent && lolStat ? `${lolDice ? ' \u00b7 ' : ''}por carga: se suma al ${lolStat.toUpperCase()} total antes de convertir` : ''}`}</span>
              )}
              {valueMode === 'flat' && rule.lolDice == null && <NumberField label={lolScaled(rule) ? 'Valor fijo (del LoL)' : 'Valor fijo'} value={rule.flat} onChange={flat => set({ flat, lolDice: undefined })} />}
              {valueMode === 'flat' && lolScaled(rule) && rule.flat != null && <span className="bx-lol">{`= ${shortNum(rule.flat / LOL_SCALE)}`}</span>}
              {valueMode === 'level' && (
                <Field label={'Valor por nivel (1-20, separados por /)'} help={H.perLevel} wide>
                  <input
                    type="text"
                    placeholder="10/12/14/..."
                    value={perLevelText}
                    onChange={e => setPerLevelText(e.target.value)}
                    onBlur={e => {
                      const values = e.target.value.split('/').map(part => numberOrUndefined(part)).filter((n): n is number => n !== undefined).slice(0, 20);
                      set({ perLevel: values.length ? values : undefined });
                    }}
                  />
                </Field>
              )}
              {valueMode === 'level' && <LinearFill lol={lolScaled(rule)} onFill={values => { setPerLevelText(values.join('/')); set({ perLevel: values }); }} />}
              {valueMode === 'level' && lolScaled(rule) && !!rule.perLevel?.length && (
                <span className="bx-lol">{`= ${rule.perLevel.map(value => shortNum(value / LOL_SCALE)).join('/')}`}</span>
              )}
              {valueMode === 'level' && <Check label={'Usa el nivel del objetivo'} help={H.levelFrom} checked={rule.levelFrom === 'target'} onChange={checked => set({ levelFrom: checked ? 'target' : undefined })} />}
              {valueMode === 'dice' && (
                <Field label={'Dados'} help={H.dice}>
                  <input type="text" maxLength={40} placeholder="4d10+13" value={rule.dice ?? ''} onChange={e => set({ dice: e.target.value || undefined, lolDice: undefined })} />
                </Field>
              )}
              {valueMode === 'dice' && <NumberField label={'Suma fija (opcional)'} help={H.diceFlat} value={rule.flat} onChange={flat => set({ flat })} />}
              {show('selfMissingHpScale') && <Check label={'Escala con tu vida faltante (0 \u2192 valor entero)'} help={'El valor de la regla \u00d7 la vida que le falta al portador, lineal: vida llena = 0, a mitad = la mitad, a 0 de vida = el valor entero. Retribuci\u00f3n: 10% del AD total (LoL) as\u00ed llega de 0% a 10%.'} checked={!!rule.selfMissingHpScale} onChange={checked => set({ selfMissingHpScale: checked || undefined })} />}
              {show('missingHpScalePct') && <NumberField label={'Hasta +% seg\u00fan la vida que le falta al objetivo'} help={H.missingHp} value={rule.missingHpScalePct} onChange={missingHpScalePct => set({ missingHpScalePct })} />}
            </div>
            <div className="bx-ratios">
              {ratios.map((ratio, i) => (
                <span key={i} className="bx-ratio">
                  <span className="bx-ratio__plus">+</span>
                  <input type="number" step="any" value={ratio.pct} aria-label={'Porcentaje'} onChange={e => set({ ratios: ratios.map((r, j) => (j === i ? { ...r, pct: numberOrUndefined(e.target.value) ?? 0 } : r)) })} />
                  <span>{'% de'}</span>
                  <select value={ratio.stat} onChange={e => set({ ratios: ratios.map((r, j) => (j === i ? { ...r, stat: e.target.value as typeof r.stat } : r)) })}>
                    {SCALING_STATS.map(stat => <option key={stat.id} value={stat.id} title={stat.id === 'moveSpeedLol' ? '335 con SPE 6, +25 por punto (SPE 8 = 385)' : stat.id === 'adLol' ? 'AD total en n\u00fameros del LoL (antes de pasar a dados), sin las reglas \u00abSiempre\u00bb' : stat.id === 'bonusAtkSpePct' ? 'ATK spe % de \u00edtems y bonus del combate (50 = 50%)' : stat.id === 'atkSpePct' ? 'ATK spe % total de la ficha (50 = 50%); no son los ataques por turno' : undefined}>{stat.label}</option>)}
                  </select>
                  <button type="button" className="bx-remove" title="Quitar escalado" onClick={() => set({ ratios: ratios.filter((_, j) => j !== i) })}>Quitar</button>
                </span>
              ))}
              {ratios.some(r => r.stat === 'moveSpeedLol') && <small className="bx-hint">{'Velocidad de movimiento total (LoL): no es la SPE de la app sino la del LoL = 335 con SPE 6, +25 por cada punto de SPE total (rol + nivel + \u00edtems; SPE 8 = 385). Ej.: 5% con SPE 8 = 19,25.'}</small>}
              {ratios.some(r => r.stat === 'dealtDamage') && <small className="bx-hint">{'Da\u00f1o infligido: solo con disparadores que hacen da\u00f1o ("Al infligir da\u00f1o" o "Al infligir da\u00f1o f\u00edsico / m\u00e1gico / verdadero"); en el resto suma 0. Es el da\u00f1o final, tras armadura / RM y escudos del objetivo.'}</small>}
              {ratios.some(r => r.stat === 'enemiesHit') && <small className="bx-hint">{'Enemigos golpeados: multiplica el resto del valor (fijo + otros escalados) por los enemigos distintos golpeados en esa activación × este % (100% = × N). Si no hay más valor, el número es lo que da cada enemigo (35 = +35 por enemigo). Sin objetivos marcados = 0.'}</small>}
{ratios.length < 6 && <button type="button" className="bx-btn" title={H.ratio} onClick={() => set({ ratios: [...ratios, { stat: 'ap', pct: 0 }] })}>+ escalado</button>}
            </div>
          </fieldset>
        )}
      </div>

      {(!rule.permanent || rule.duration != null) && (
        <div className="bx-grid bx-duration">
          <Check
            label={config.duration ? `Duraci\u00f3n distinta de la del efecto (${durationText(config.duration)})` : 'Duraci\u00f3n propia de esta regla'}
            help={H.ownDuration}
            checked={ownDuration || rule.duration != null}
            onChange={checked => { setOwnDuration(checked); if (!checked) set({ duration: undefined }); }}
          />
          {(ownDuration || rule.duration != null) && <NumberField label={'Dura (turnos; -1 = resto del combate)'} help={H.forever} step="1" value={rule.duration} onChange={duration => set({ duration })} />}
          {(ownDuration || rule.duration != null) && <Check label={'Hasta el final del combate'} help={H.forever} checked={rule.duration === -1} onChange={checked => set({ duration: checked ? -1 : undefined })} />}
          {show('extendDuration') && <Check label={'Reaplicar suma la duraci\u00f3n (si no, la renueva)'} help={H.extendDuration} checked={!!rule.extendDuration} onChange={checked => set({ extendDuration: checked || undefined })} />}
          {((STACK_KINDS.includes(rule.kind) && !rule.permanent) || rule.decays) && <Check label={'Decae durante la duración'} help={H.decays} checked={!!rule.decays} onChange={checked => set({ decays: checked || undefined })} />}
        </div>
      )}

      <Fold title={'Acumulaci\u00f3n'} used={stacksUsed}>
        <NumberField label={'M\u00e1ximo de acumulaciones'} help={H.maxStacks} step="1" value={rule.maxStacks} onChange={maxStacks => set({ maxStacks })} />
        {(STACK_KINDS.includes(rule.kind) || rule.permanent) && <Check label={'Cargas permanentes (se guardan en la ficha)'} help={H.permanent} checked={!!rule.permanent} onChange={checked => set({ permanent: checked || undefined, ...(checked ? {} : { stacksPerTrigger: undefined }) })} />}
        {(rule.permanent || rule.counterOnly) && <Check label={'Solo contador (no suma stats)'} help={H.counterOnly} checked={!!rule.counterOnly} onChange={checked => set({ counterOnly: checked || undefined })} />}
        {(rule.permanent || rule.stackValue) && <Check label={'La carga guarda el valor calculado (se suma)'} help={H.stackValue} checked={!!rule.stackValue} onChange={checked => set({ stackValue: checked || undefined })} />}
        {(rule.permanent || rule.stacksPerTrigger != null) && <NumberField label={'Cargas por activación'} help={H.stacksPerTrigger} step="1" value={rule.stacksPerTrigger ?? 1} onChange={value => set({ stacksPerTrigger: value && value >= 2 ? Math.min(999, Math.floor(value)) : undefined })} />}
        <Check label={'Solo al llegar al m\u00e1ximo'} help={H.triggerAtMax} checked={!!rule.triggerAtMax} onChange={checked => set({ triggerAtMax: checked || undefined })} />
        <NumberField label={'Solo 1 de cada N veces'} help={H.everyN} step="1" value={rule.everyN} onChange={everyN => set({ everyN })} />
        <Check label={'Cuenta por objetivo'} help={H.perTargetCounter} checked={!!rule.perTargetCounter} onChange={checked => set({ perTargetCounter: checked || undefined })} />
        {(config.rules.some(other => other !== rule && other.maxStacks) || rule.requiresMaxStacks) && (
          <Check label={'Requiere el m\u00e1ximo de otra regla'} help={H.requiresMax} checked={!!rule.requiresMaxStacks} onChange={checked => set({ requiresMaxStacks: checked || undefined })} />
        )}
      </Fold>

      <Fold title={'Avanzado'} used={advancedUsed}>
        <NumberField label={'Se aplica dentro de (turnos)'} help={H.delay} step="1" value={rule.delayTurns} onChange={delayTurns => set({ delayTurns })} />
        {show('critPotencyPct') && <NumberField label={'Cr\u00edtico al % de potencia'} help={H.crit} value={rule.critPotencyPct} onChange={critPotencyPct => set({ critPotencyPct })} />}
        <NumberField label={'+% de da\u00f1o a quien tenga el estado'} help={H.amp} value={rule.damageAmpPct} onChange={damageAmpPct => set({ damageAmpPct })} />
        <NumberField label={'Turnos sin ser visto para armar el AA'} help={H.unseen} step="1" value={rule.unseenTurns} onChange={unseenTurns => set({ unseenTurns })} />
        <NumberField label={'AA armado tras ser visto (turnos)'} help={H.armed} step="1" value={rule.armedTurnsAfterSeen} onChange={armedTurnsAfterSeen => set({ armedTurnsAfterSeen })} />
        <Field label={'Nota (no afecta al c\u00e1lculo)'} help={H.note} wide>
          <input type="text" maxLength={120} value={rule.note ?? ''} onChange={e => set({ note: e.target.value || undefined })} />
        </Field>
      </Fold>

      <Warnings list={warnings} />
    </div>
  );
};

/** Configurador de bonus de un efecto o variante (reglas en combate, enfriamiento, duraci\u00f3n). */
const EffectBonusEditor = ({ id, own, inherited, canEdit, onSave }: Props) => {
  const effective = own ?? inherited;
  const [draft, setDraft] = useState<EffectBonusConfig>(() => effective ?? { rules: [] });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [levelOn, setLevelOn] = useState(() => !!effective?.cooldownByLevel?.length);
  const [version, setVersion] = useState(0);
  // Clave estable por regla: al subir / bajar, el estado de su tarjeta (secciones abiertas, modo de valor...) se mueve con ella.
  const ruleKeys = useRef<number[]>([]);
  const nextRuleKey = useRef(0);

  useEffect(() => {
    if (!dirty) {
      setDraft(effective ?? { rules: [] });
      setLevelOn(!!effective?.cooldownByLevel?.length);
      setVersion(v => v + 1);
    }
  }, [effective, dirty]);

  const summary = configSummary(effective);
  if (!canEdit) {
    return summary.length ? (
      <ul className="bonus-summary">{summary.map((line, i) => <li key={i}>{line}</li>)}{!own && inherited && <li className="bonus-summary__note">(del efecto base)</li>}</ul>
    ) : <span className="effects-table__empty">Sin bonus configurados.</span>;
  }

  const update = (next: EffectBonusConfig) => { setDraft(next); setDirty(true); setError(null); };
  const setConfig = (patch: Partial<EffectBonusConfig>) => {
    const next: EffectBonusConfig = { ...draft, ...patch };
    for (const key of Object.keys(patch) as (keyof EffectBonusConfig)[]) if (patch[key] === undefined) delete (next as Record<string, unknown>)[key];
    update(next);
  };
  const save = async (config: EffectBonusConfig | null) => {
    setSaving(true);
    setError(null);
    try {
      await onSave(config);
      setDirty(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo guardar');
    } finally {
      setSaving(false);
    }
  };
  const discard = () => { setDirty(false); setDraft(effective ?? { rules: [] }); setLevelOn(!!effective?.cooldownByLevel?.length); setVersion(v => v + 1); };

  const levels = draft.cooldownByLevel ?? [];
  const setLevel = (index: number, value: number | undefined) => {
    const list = [0, 1, 2, 3].map(i => (i === index ? value : levels[i]));
    const firstGap = list.findIndex(entry => entry === undefined || entry < 1);
    const clean = (firstGap < 0 ? list : list.slice(0, firstGap)).map(entry => Math.min(99, Math.floor(entry as number)));
    setConfig({ cooldownByLevel: clean.length ? clean : undefined });
  };
  const choice = cdStartChoiceOf(draft);
  const charges = draft.charges;
  const setCharges = (patch: Partial<NonNullable<EffectBonusConfig['charges']>>) => {
    const next = { ...(charges ?? {}), ...patch } as Partial<NonNullable<EffectBonusConfig['charges']>>;
    if (!next.perTurn) delete next.perTurn;
    setConfig({ charges: next.start === undefined && next.max === undefined && next.every === undefined ? undefined : next as NonNullable<EffectBonusConfig['charges']> });
  };
  const allRules = [...draft.rules, ...(!own && inherited ? [] : inherited?.rules ?? [])];
  while (ruleKeys.current.length < draft.rules.length) ruleKeys.current.push(nextRuleKey.current++);
  if (ruleKeys.current.length > draft.rules.length) ruleKeys.current.length = draft.rules.length;
  // Las reglas se disparan en el orden de la lista: subir / bajar cambia ese orden (y su n\u00famero).
  const moveRule = (from: number, to: number) => {
    if (to < 0 || to >= draft.rules.length || from === to) return;
    const rules = [...draft.rules];
    [rules[from], rules[to]] = [rules[to], rules[from]];
    const keys = ruleKeys.current;
    [keys[from], keys[to]] = [keys[to], keys[from]];
    update({ ...draft, rules });
  };
  const showMaxTargets = allRules.some(rule => rule.trigger === 'on-use') || draft.maxTargets != null;
  const advancedUsed = [draft.charges, draft.abilityDischarge, draft.chainTargets, draft.chainTargetsByLevel?.length ? draft.chainTargetsByLevel : undefined, draft.chainOnHit].filter(hasValue).length;
  const timing = configTimingText(draft);

  return (
    <div className="bx" data-effect={id} key={version}>
      {!own && inherited && <p className="bx-note">{'Usa la del efecto base; al guardar, esta variante tendr\u00e1 la suya.'}</p>}

      <section className="bx-live">
        <strong>{'Resumen'}</strong>
        {draft.rules.length || timing ? (
          <ul>
            {draft.rules.map((rule, i) => <li key={i}>{`Regla ${i + 1}: ${ruleSummary(rule)}`}</li>)}
            {timing && <li>{timing}</li>}
          </ul>
        ) : <p className="bx-note">{'Sin reglas todav\u00eda: a\u00f1ade una con \u00ab+ Regla\u00bb.'}</p>}
      </section>

      <section className="bx-sec">
        <h4>{'Ajustes del efecto'}</h4>
        <div className="bx-group">
          <h5>{'Enfriamiento'}<Help text={H.cd} /></h5>
          <div className="bx-grid">
            {!levelOn && <NumberField label={'Turnos de enfriamiento (CD)'} help={H.cd} step="1" value={draft.cooldown} onChange={cooldown => setConfig({ cooldown })} />}
            <Check label={'Var\u00eda por nivel'} help={H.cdLevel} checked={levelOn} onChange={checked => { setLevelOn(checked); setConfig(checked ? { cooldown: undefined } : { cooldownByLevel: undefined }); }} />
            {levelOn && ['Niveles 1-5', 'Niveles 6-10', 'Niveles 11-15', 'Niveles 16-20'].map((label, i) => (
              <NumberField key={label} label={`CD ${label}`} step="1" value={levels[i]} onChange={value => setLevel(i, value)} />
            ))}
            <Field label={'Empieza'} help={H.cdStart} wide>
              <select value={choice} onChange={e => update(withCdStartChoice(draft, e.target.value as CdStartChoice))}>
                {CD_START_MODES.map(mode => <option key={mode.id} value={mode.id}>{mode.label}</option>)}
                {draft.rules.map((_, i) => <option key={i} value={`proc:${i + 1}`}>{`cuando se aplica la regla ${i + 1}`}</option>)}
              </select>
            </Field>
            <Check label={'Por objetivo'} help={H.perTarget} checked={!!draft.perTargetCooldown} onChange={checked => setConfig({ perTargetCooldown: checked || undefined })} />
            <NumberField label={'Cada AA reduce el CD (turnos)'} help={H.cdOnAttack} step="0.1" value={draft.cooldownReducedOnAttack} onChange={value => setConfig({ cooldownReducedOnAttack: value && value > 0 ? value : undefined })} />
            <NumberField label={'Si es cr\u00edtico, reduce (turnos)'} help={H.cdOnCrit} step="0.1" value={draft.cooldownReducedOnCrit} onChange={value => setConfig({ cooldownReducedOnCrit: value && value > 0 ? value : undefined })} />
          </div>
        </div>
        <div className="bx-group">
          <h5>{'Duraci\u00f3n por defecto'}</h5>
          <div className="bx-grid">
            <NumberField label={'Duraci\u00f3n del efecto (turnos; -1 = resto del combate)'} help={H.duration} step="1" value={draft.duration} onChange={duration => setConfig({ duration })} />
            <Check label={'Hasta el final del combate'} help={H.forever} checked={draft.duration === -1} onChange={checked => setConfig({ duration: checked ? -1 : undefined })} />
          </div>
        </div>
        <div className="bx-group">
          <h5>{'L\u00edmites'}</h5>
          <div className="bx-grid">
            <Check label={'Solo 1 vez por combate'} help={H.once} checked={!!draft.oncePerCombat} onChange={checked => setConfig({ oncePerCombat: checked || undefined })} />
            {showMaxTargets && (
              <NumberField label={'M\u00e1ximo de objetivos al usar'} help={H.maxTargets} step="1" value={draft.maxTargets} onChange={value => setConfig({ maxTargets: value && value >= 1 ? Math.min(20, Math.floor(value)) : undefined })} />
            )}
          </div>
        </div>
        <div className="bx-group">
          <h5>{'Varias aplicaciones al mismo objetivo'}<Help text={H.hits} /></h5>
          <div className="bx-grid">
            <NumberField label={'Requiere N aplicaciones al mismo objetivo'} help={H.hits} step="1" placeholder="2" value={draft.hitsRequired} onChange={value => setConfig(value && value >= 2 ? { hitsRequired: Math.min(10, Math.floor(value)) } : { hitsRequired: undefined, hitsWindow: undefined, hitsChampionsOnly: undefined })} />
            {!!draft.hitsRequired && <NumberField label={'En X turnos (ventana)'} help={H.hitsWindow} step="1" value={draft.hitsWindow ?? 1} onChange={value => setConfig({ hitsWindow: value && value >= 1 ? Math.min(20, Math.floor(value)) : undefined })} />}
            {!!draft.hitsRequired && <Check label={'Solo campeones enemigos'} help={H.hitsChampions} checked={!!draft.hitsChampionsOnly} onChange={checked => setConfig({ hitsChampionsOnly: checked || undefined })} />}
          </div>
        </div>
        <Fold title={'Avanzado'} used={advancedUsed}>
          <NumberField label={'Usos recargables: inicio'} help={H.charges} step="1" value={charges?.start} onChange={start => setCharges({ start })} />
          <NumberField label={'Usos recargables: m\u00e1ximo'} step="1" value={charges?.max} onChange={max => setCharges({ max })} />
          <NumberField label={'Recarga 1 cada (turnos)'} step="1" value={charges?.every} onChange={every => setCharges({ every })} />
          <Check label={'Gasta como mucho 1 por turno'} checked={!!charges?.perTurn} disabled={!charges} onChange={checked => setCharges({ perTurn: checked || undefined })} />
          <Check label={'Las habilidades tambi\u00e9n descargan el Vigor'} help={H.discharge} checked={!!draft.abilityDischarge} onChange={checked => setConfig({ abilityDischarge: checked || undefined })} />
          <NumberField label={'Vigor al m\u00e1ximo: encadena a N objetivos'} help={H.chain} step="1" value={draft.chainTargets ?? 1} onChange={value => setConfig({ chainTargets: value && value > 1 ? Math.min(10, Math.floor(value)) : undefined })} />
          <Field label={'Vigor al m\u00e1ximo: objetivos seg\u00fan nivel (1-20, separados por /)'} help={H.chainLevel} wide>
            <input
              type="text"
              placeholder="4/5/6/7/8"
              defaultValue={draft.chainTargetsByLevel?.join('/') ?? ''}
              onBlur={e => {
                const values = e.target.value.split('/').map(part => Number(part.trim())).filter(n => Number.isFinite(n) && n >= 1).map(n => Math.min(10, Math.floor(n)));
                const full = values.length ? expandLevelTiers(values) : undefined;
                e.target.value = full?.join('/') ?? '';
                setConfig({ chainTargetsByLevel: full });
              }}
            />
          </Field>
          <Check label={'Aplica efectos on-hit a los secundarios'} help={H.chainOnHit} checked={!!draft.chainOnHit} onChange={checked => setConfig({ chainOnHit: checked || undefined })} />
        </Fold>
        <Warnings list={configWarnings(draft)} />
      </section>

      {draft.rules.map((rule, index) => (
        <RuleCard
          key={ruleKeys.current[index] ?? `r${index}`}
          rule={rule}
          index={index}
          onMoveUp={index > 0 ? () => moveRule(index, index - 1) : undefined}
          onMoveDown={index < draft.rules.length - 1 ? () => moveRule(index, index + 1) : undefined}
          config={draft}
          onChange={next => update({ ...draft, rules: draft.rules.map((r, i) => (i === index ? next : r)) })}
          onRemove={() => { ruleKeys.current.splice(index, 1); update({ ...draft, rules: draft.rules.filter((_, i) => i !== index) }); setVersion(v => v + 1); }}
        />
      ))}

      <div className="bx-actions">
        {draft.rules.length < MAX_EFFECT_RULES && (
          <button type="button" className="bx-btn" onClick={() => update({ ...draft, rules: [...draft.rules, { trigger: 'on-hit', kind: 'damage', damageType: 'physical' }] })}>+ Regla</button>
        )}
        <button type="button" className="bx-btn bx-btn--save" disabled={saving || !dirty} onClick={() => void save(serializeConfig(draft))}>{saving ? 'Guardando\u2026' : 'Guardar'}</button>
        {dirty && <button type="button" className="bx-btn" disabled={saving} onClick={discard}>Descartar</button>}
        {own && (
          <button type="button" className="bx-btn bx-btn--danger" disabled={saving} onClick={() => void save(null)}>{inherited ? 'Usar la del base' : 'Borrar todo'}</button>
        )}
        {error && <span className="bx-error">{error}</span>}
      </div>
    </div>
  );
};

export default EffectBonusEditor;
