import { STAT_COLUMNS, formatStat } from '../features/calculos/statLine';
import { milestoneRank } from './abilityRanks';

/**
 * Configurador de bonus de los efectos con nombre de los ítems (pasivas/activas): reglas que da cada
 * efecto o variante en combate. Se guarda en namedEffectDescriptions.bonus (lo escribe el admin).
 * Una variante sin config propia usa la del efecto base. La exclusividad es por efecto base.
 *
 * Tiempos: la wiki va en segundos; aquí en turnos con 1 turno ≈ 2 s, redondeando hacia arriba y
 * mínimo 1 (Hoja encantada: 10 s de ventana → 5 turnos; CD 1,5 s → 1 turno).
 */

export const EFFECT_TRIGGERS = [
  { id: 'always', label: 'Siempre (mientras lo lleve)' },
  { id: 'on-attack', label: 'Al auto-atacar (AA)' },
  { id: 'on-hit', label: 'Al aplicar efecto de impacto' },
  { id: 'after-ability', label: 'Tras habilidad: siguiente AA' },
  { id: 'after-use', label: 'Tras usar (activa): siguiente AA' },
  { id: 'on-ability-hit', label: 'Al acertar una habilidad' },
  { id: 'on-ability-damage', label: 'Al infligir da\u00f1o con una habilidad' },
  { id: 'on-ability-use', label: 'Al usar una habilidad' },
  { id: 'on-cc', label: 'Al aplicar control (CC)' },
  { id: 'on-cc-taken', label: 'Al recibir control (CC) de un enemigo' },
  { id: 'on-champion-combat', label: 'Al combatir con campeones enemigos (infligir o recibir da\u00f1o / control)' },
  { id: 'on-deal-any', label: 'Al infligir daño' },
  { id: 'on-deal-or-cc', label: 'Al infligir da\u00f1o o aplicar control (a un enemigo)' },
  { id: 'on-use', label: 'Al usar (activa)' },
  { id: 'on-takedown', label: 'Al matar / asistir' },
  { id: 'hp-below', label: 'Vida por debajo de X%' },
  { id: 'on-damage-taken', label: 'Al recibir daño' },
  { id: 'on-attacked', label: 'Al recibir un AA' },
  { id: 'each-turn', label: 'Cada turno' },
  { id: 'energized-max', label: 'Vigor al máximo (100 cargas)' },
  { id: 'on-ultimate-use', label: 'Al usar la R' },
  { id: 'on-enemy-ultimate-use', label: 'Cuando un enemigo usa su R' },
  { id: 'combat-start', label: 'Al empezar el combate' },
  { id: 'combat-entry', label: 'Al entrar en combate' },
  { id: 'when-ready', label: 'Cuando est\u00e9 disponible (sin CD): al empezar el combate y en cuanto acaba el CD' },
  { id: 'on-survived-hit', label: 'Al sobrevivir un golpe' },
  { id: 'on-death', label: 'Al morir' },
  { id: 'on-ally-heal-shield', label: 'Al curar o escudar a un aliado (campe\u00f3n, no a ti)' },
  { id: 'on-move', label: 'Al moverse (casillas restadas en el panel de movimiento)' },
] as const;
export type EffectTrigger = (typeof EFFECT_TRIGGERS)[number]['id'];

export const EFFECT_RULE_KINDS = [
  { id: 'stat', label: 'Bonus de stat' },
  { id: 'damage', label: 'Daño extra' },
  { id: 'heal', label: 'Curación' },
  { id: 'shield', label: 'Escudo' },
  { id: 'shield-magic', label: 'Escudo mágico' },
  { id: 'shield-physical', label: 'Escudo físico' },
  { id: 'temp-hp', label: 'Vida temporal' },
  { id: 'mana', label: 'Recupera maná' },
  { id: 'slow', label: 'Ralentización' },
  { id: 'status', label: 'Estado al objetivo' },
  { id: 'extra-on-hit', label: 'Efectos de impacto extra' },
  { id: 'attack-speed', label: 'Velocidad de ataque' },
  { id: 'move-speed', label: 'Velocidad de movimiento' },
  { id: 'vigor', label: 'Vigor extra (cargas)' },
  { id: 'damage-reduction', label: 'Reducción de daño' },
  { id: 'damage-amp', label: 'Amplifica el daño' },
  { id: 'vulnerable', label: 'Vulnerable (el objetivo recibe +% de da\u00f1o)' },
  { id: 'burn', label: 'Quemadura (da\u00f1o al empezar cada turno del objetivo)' },
  { id: 'poison', label: 'Veneno (da\u00f1o al empezar cada turno del objetivo)' },
  { id: 'execute', label: 'Ejecutar (vida por debajo de X%)' },
  { id: 'extra-action', label: 'Acción extra' },
  { id: 'cost-amp', label: 'Coste de habilidades +% (recurso de la barra)' },
  { id: 'crit-strike', label: 'Siguiente AA cr\u00edtico (% del da\u00f1o cr\u00edtico total)' },
  { id: 'arm-aa', label: 'Armar el siguiente AA (p. ej. tras no ser visto)' },
  { id: 'on-hit-buff', label: 'Da\u00f1o extra en los AA (buff con turnos)' },
  { id: 'effect-counter', label: 'Contador del efecto (suma N, p. ej. Impulso)' },
  { id: 'ability-points', label: 'Puntos de habilidad extra (ficha; con \u00abSiempre\u00bb)' },
  { id: 'shield-cut', label: 'Reducci\u00f3n de escudos recibidos (%)' },
  { id: 'defer-damage', label: 'Diferir da\u00f1o recibido (%, luego como da\u00f1o verdadero en turnos)' },
  { id: 'clear-effect', label: 'Quita un efecto propio (p. ej. el da\u00f1o diferido)' },
  { id: 'link-ally', label: 'V\u00ednculo con un aliado (estado en un campe\u00f3n aliado, uno a la vez)' },
  { id: 'link-redirect', label: 'Redirige al portador % del da\u00f1o que recibe su aliado vinculado' },
  { id: 'link-heal', label: 'Cura al portador % del da\u00f1o que hace su aliado vinculado' },
] as const;
export type EffectRuleKind = (typeof EFFECT_RULE_KINDS)[number]['id'];

/** Stats de las que puede escalar una fórmula (las «target*» son del objetivo). */
/**
 * \u00abRegen. de man\u00e1 base adicional (cada 100%)\u00bb: los \u00edtems guardan la regen. de man\u00e1 en puntos de la app
 * (N\u00facleo albar / Redenci\u00f3n / Bendici\u00f3n de Mikael: 100% del LoL = 3; Amuleto de las hadas 50% = 1; Incensario 125% = 4).
 * 3 puntos = 100% de regen. base adicional; con decimales (en el LoL es lineal, no por tramos).
 */
export const MANA_REGEN_POINTS_PER_100 = 3;

export const SCALING_STATS = [
  { id: 'baseAd', label: 'AD base' },
  { id: 'ad', label: 'AD total' },
  { id: 'bonusAd', label: 'AD extra' },
  { id: 'ap', label: 'AP' },
  { id: 'hp', label: 'Vida máx.' },
  { id: 'bonusHp', label: 'Vida extra' },
  { id: 'itemBonusHp', label: 'Vida extra de \u00edtems' },
  { id: 'missingHp', label: 'Vida faltante' },
  { id: 'mana', label: 'Maná máx.' },
  { id: 'bonusMana', label: 'Maná extra' },
  { id: 'armor', label: 'Armadura (CA)' },
  { id: 'bonusArmor', label: 'Armadura extra' },
  { id: 'mr', label: 'MR' },
  { id: 'bonusMr', label: 'MR extra' },
  { id: 'critChance', label: 'Prob. crítico' },
  { id: 'manaRegen', label: 'Regen. maná' },
  { id: 'level', label: 'Nivel' },
  { id: 'spe', label: 'Velocidad' },
  { id: 'targetMaxHp', label: 'Vida máx. del objetivo' },
  { id: 'targetCurrentHp', label: 'Vida actual del objetivo' },
  { id: 'targetMissingHp', label: 'Vida faltante del objetivo' },
  { id: 'targetArmor', label: 'Armadura (CA) del objetivo' },
  { id: 'targetMr', label: 'MR del objetivo' },
  { id: 'targetSpe', label: 'Velocidad del objetivo' },
  { id: 'targetAtkSpePct', label: 'Velocidad de ataque del objetivo (%)' },
  { id: 'lethality', label: 'Letalidad' },
  { id: 'dealtDamage', label: 'Da\u00f1o infligido' },
  { id: 'enemiesHit', label: 'Enemigos golpeados' },
  { id: 'effectStacks', label: 'Cargas permanentes de este efecto' },
  { id: 'currentMana', label: 'Man\u00e1 actual' },
  { id: 'bonusManaRegen100', label: 'Regen. de man\u00e1 base adicional (cada 100%)' },
  { id: 'bonusManaLol', label: 'Man\u00e1 extra (LoL)' },
  { id: 'moveSpeedLol', label: 'Velocidad de movimiento total (LoL)' },
  { id: 'bonusAtkSpePct', label: 'Velocidad de ataque extra (%)' },
  { id: 'atkSpePct', label: 'Velocidad de ataque total (%)' },
  { id: 'adLol', label: 'AD total (LoL)' },
  { id: 'apLol', label: 'AP total (LoL)' },
  { id: 'dealtPreMitigation', label: 'Da\u00f1o antes de mitigaci\u00f3n (al infligir da\u00f1o)' },
  { id: 'effectCounter', label: 'Contador de este efecto' },
  { id: 'healDone', label: 'Curaci\u00f3n realizada (la que dispara \u00abAl curar o escudar a un aliado\u00bb)' },
  { id: 'shieldDone', label: 'Escudo realizado (el que dispara \u00abAl curar o escudar a un aliado\u00bb)' },
  { id: 'movedSpeedPct', label: 'Velocidad recorrida (casillas / Velocidad \u00d7 100, al moverse)' },
] as const;
export type ScalingStat = (typeof SCALING_STATS)[number]['id'];

export const DAMAGE_TYPES = [
  { id: 'physical', label: 'físico' },
  { id: 'magic', label: 'mágico' },
  { id: 'true', label: 'verdadero' },
] as const;
export type EffectDamageType = (typeof DAMAGE_TYPES)[number]['id'];

export const CD_START_MODES = [
  { id: 'on-activate', label: 'al activarse' },
  { id: 'on-end', label: 'al terminar' },
  // Escudo de hechizos de un efecto (Anulacion): el CD no empieza al ponerlo, sino cuando bloquea una habilidad y se rompe.
  { id: 'on-break', label: 'al romperse el escudo de hechizos' },
] as const;
export type CdStartMode = (typeof CD_START_MODES)[number]['id'];

/** Ratio: pct % de una stat (40 = 40%). */
export type EffectRatio = { stat: ScalingStat; pct: number };

export type EffectRule = {
  trigger: EffectTrigger;
  kind: EffectRuleKind;
  /**
   * A quién. Stats / curación / escudo: portador por defecto. Daño / ralentización / estado: objetivo por defecto.
   * area = objetivo + cercanos; nearby = solo los cercanos (no el objetivo principal);
   * allies = aliados elegidos (el portador puede ir incluido); self en un estado = al portador.
   */
  appliesTo?: RuleAppliesTo;
  /** Por nivel: con 'target', el valor sale del nivel de cada objetivo (aliado o enemigo), no del portador. */
  levelFrom?: 'target';
  /** Daño: cura al portador el daño hecho × su robo de vida % (Hidra voraz). */
  lifeSteal?: boolean;
  /** Da\u00f1o: cada objetivo puede recibir un cr\u00edtico como un AA (se pregunta; \u00d7 DA\u00d1O CR\u00cdT). Furia del viento. */
  critRoll?: boolean;
  /** Da\u00f1o: los objetivos da\u00f1ados reciben los efectos de impacto del portador (no el principal; sin \u00abal auto-atacar\u00bb). */
  applyOnHit?: boolean;
  /** \u00abObjetivo + cercanos\u00bb / \u00abSolo cercanos\u00bb: m\u00e1ximo de cercanos (Furia del viento: 2). Vac\u00edo = los que se elijan. */
  nearbyMax?: number;
  /** \u00abMultiplica por los enemigos con tu efecto\u00bb (Fuego negro): \u00d7 los que tienen ahora mismo ese efecto (id base, p. ej. baleful-blaze) puesto por el portador. */
  markedEffect?: string;
  /** Con markedEffect: solo cuentan campeones y monstruos grandes / \u00e9picos (NPC con esa marca en su ficha). */
  markedChampionsMonstersOnly?: boolean;
  /** Pregunta S\u00ed/No antes de aplicar, por objetivo (\u00ab\u00bfEstaba a 3 m o m\u00e1s?\u00bb). La misma pregunta al mismo objetivo se hace una vez por disparo (Hiperdisparo + Foco). */
  confirmPrompt?: string;
  /** Vulnerable: solo aumenta el da\u00f1o de quien lo aplic\u00f3 (Hiperdisparo), no el de todas las fuentes. */
  fromApplierOnly?: boolean;
  /** Vulnerable: pone la marca de otro efecto (id base): misma marca, se renueva en vez de sumarse (Foco \u2192 hypershot). */
  markAs?: string;
  /** \u00abQuita un efecto propio\u00bb: id base del efecto cuyos bonus del portador se quitan (Desaf\u00edo \u2192 ignore-pain: el da\u00f1o diferido que quede). */
  clearEffect?: string;
  /** Reglas de v\u00ednculo (\u00abRedirige\u00bb / \u00abCura\u00bb): id base del efecto que crea el v\u00ednculo (Sacrificio \u2192 pledge). Vac\u00edo = cualquier v\u00ednculo del portador. */
  linkEffect?: string;
  /** Stat que sube (kind stat). attack-speed / move-speed usan ATK spe % / SPE. */
  stat?: string;
  flat?: number;
  ratios?: EffectRatio[];
  /** Valor plano por nivel (1-20); si está, sustituye a flat según el nivel. */
  perLevel?: number[];
  damageType?: EffectDamageType;
  /** Ralentizaci\u00f3n %, o nombre del estado (kind status). Stats / vel. ataque / velocidad al objetivo: nombre del debuff (Lisiado). */
  slowPct?: number;
  statusName?: string;
  /** Veces extra que se aplican los efectos al impactar (kind extra-on-hit). */
  count?: number;
  /** Umbral de vida (trigger hp-below, o del portador). En reglas \u00abSiempre\u00bb: solo mientras la vida del portador est\u00e9 por debajo de X% (estricto). */
  hpBelowPct?: number;
  /** Reglas \u00abSiempre\u00bb: solo mientras la vida del portador est\u00e9 por encima de X% (estricto). */
  hpAbovePct?: number;
  /** \u00abAl recibir da\u00f1o\u00bb / \u00abAl recibir un AA\u00bb: solo si el da\u00f1o recibido es de estos tipos (vac\u00edo = cualquiera). */
  takenDamageTypes?: EffectDamageType[];
  /** \u00abAl recibir da\u00f1o\u00bb / \u00abAl recibir un AA\u00bb: solo si quien hace el da\u00f1o es un campe\u00f3n (player o campe\u00f3n). */
  takenFromChampionsOnly?: boolean;
  /** \u00abAl infligir da\u00f1o\u00bb / \u00abAl infligir da\u00f1o o aplicar control\u00bb: solo si el da\u00f1o hecho es de estos tipos (vac\u00edo = cualquiera; el control no se filtra). */
  dealtDamageTypes?: EffectDamageType[];
  /** Solo si el objetivo está por debajo de este % de vida (execute, estados…). */
  targetHpBelowPct?: number;
  /** Tras hacer daño: cura al portador ese % del daño infligido. */
  healFromDealtPct?: number;
  /** Al recibir daño: recupera (kind mana/heal) este % del daño recibido. */
  fromDamagePct?: number;
  /** Reducción de daño: contra AA o contra todo. */
  /** \u00abReducci\u00f3n de da\u00f1o\u00bb: de todo, solo de AA o solo de golpes cr\u00edticos recibidos (Resiliencia: el golpe entero). */
  vs?: 'aa' | 'all' | 'crit';
  /** Acción extra (kind extra-action): p. ej. «ability». */
  action?: string;
  /** Dados de daño (p. ej. «4d10+13», «2d2»). Se tiran al aplicar. */
  dice?: string;
  /** Solo se aplica cada N disparos (contador; si perTargetCounter, uno por objetivo). */
  everyN?: number;
  /** El contador (everyN / cargas hasta el máximo) va por objetivo. */
  perTargetCounter?: boolean;
  /** El daño aumenta hasta este % según la vida faltante del objetivo (75 = hasta +75 %). */
  missingHpScalePct?: number;
  /** \u00abEscala con tu vida faltante\u00bb: el valor \u00d7 vida faltante del PORTADOR (vida llena = 0, a 0 de vida = el valor entero). Retribuci\u00f3n. */
  selfMissingHpScale?: boolean;
  /** Solo se aplica al llegar a máx. stacks (luego se reinician y puede empezar el CD). */
  triggerAtMax?: boolean;
  /** Solo si otra regla del mismo efecto está al máximo de stacks (p. ej. 3er AA de Guinsoo). */
  requiresMaxStacks?: boolean;
  /** Contador (everyN / al llegar al máximo) que caduca: sus cargas duran N turnos y se renuevan al sumar una (cargas fantasma de Guinsoo). */
  counterTurns?: number;
  /**
   * \u00abDesborde a acci\u00f3n\u00bb (Trascendencia): Bonus de stat al portador que se va sumando (sin m\u00e1x.); cada vez que el TOTAL
   * del stat del portador pasa un m\u00faltiplo de N (100), +1 acci\u00f3n (overflowAction) ese turno y se restan N del bonus
   * (puede quedar negativo: 95 + 15 = 110 \u2192 +1 habilidad y queda en 10).
   */
  overflowAt?: number;
  overflowAction?: 'abilities' | 'attacks';
  /** \u00abContador del efecto\u00bb: nombre que se ve en combate (Impulso). El m\u00e1ximo es maxStacks (por defecto 100). */
  counterName?: string;
  /** Valor \u00d7 contador del efecto / su m\u00e1ximo (lineal); con el contador a 0 la regla no se aplica (Naufragador). */
  counterScale?: boolean;
  /** Al aplicarse, vac\u00eda el contador del efecto (una vez: Golpe fantasma ya no lo encuentra). */
  consumeCounter?: boolean;
  /** \u00abAl infligir da\u00f1o con una habilidad\u00bb: a cada objetivo da\u00f1ado por ese uso (una vez cada uno), no solo al primero (Choque de Muramana). */
  eachDamagedTarget?: boolean;
  /** \u00abContador del efecto\u00bb: m\u00e1ximo por nivel del portador (1-20, enteros); manda sobre maxStacks (Ecos de Helia: 8-25). */
  counterMaxPerLevel?: number[];
  /** Reglas a \u00abAliados\u00bb: sin el portador (solo los aliados; Sif\u00f3n de almas cura solo al aliado curado / escudado). */
  excludeBearer?: boolean;
  /** \u00abAl curar o escudar a un aliado\u00bb + \u00abAliados\u00bb: al aliado campe\u00f3n m\u00e1s herido (% de vida), sin el portador ni el curado; si no hay, al mismo curado (Gracia estelar). */
  chainWoundedAlly?: boolean;
  /** \u00abAl curar o escudar a un aliado\u00bb + escudo: del mismo tipo que el escudo que dispara (gen\u00e9rico / m\u00e1gico / f\u00edsico). */
  matchTriggerShield?: boolean;
  /** \u00abAl aplicar efecto de impacto\u00bb: solo con ataques b\u00e1sicos (no con habilidades que aplican efectos de impacto). */
  basicAttackOnly?: boolean;
  /** Valor fijo / por nivel escritos con n\u00fameros del LoL (se guardan tal cual): fuera del editor y en combate se usan / 10 (da\u00f1o, curaci\u00f3n, escudo, vida temporal; no dados ni escalados). */
  lolScale?: boolean;
  /** AD / AP del LoL de la regla (tabla de dados). En un bonus de stat AD/AP es el valor que se suma al total antes de convertir; el editor puede usarlo para rellenar dados. */
  lolDice?: number;
  /** Se aplica dentro de N turnos (cura/escudo/daño pendientes). */
  delayTurns?: number;
  /** Da\u00f1o retrasado: si el objetivo muere antes del golpe, el mismo da\u00f1o a los campeones enemigos de alrededor (elegidos a mano). Turbonada. */
  delayDeathArea?: boolean;
  /** Curaci\u00f3n repartida en N tramos (2-20): uno al dispararse y uno al empezar cada turno de quien la recibe. */
  healOverTurns?: number;
  /** Tras N turnos, el escudo baja a la mitad de lo concedido. */
  halfAfterTurns?: number;
  /** Cura este % del maná gastado (al usar habilidad). */
  fromManaSpentPct?: number;
  /** Diferencia por rango: a distancia el valor de la regla es este % del de cuerpo a cuerpo (75 = 75 %). Vacío = igual. */
  rangedPct?: number;
  /** Crítico a esta % de potencia (20 = 20 % del daño crít. extra) si se marca crít. */
  critPotencyPct?: number;
  /** Daño de zona: se repite cada turno del portador mientras duren las marcas. */
  pulseEachTurn?: boolean;
  /** Este estado es un escudo de hechizos rompible. */
  spellShield?: boolean;
  /** El CD del efecto solo empieza cuando esta regla llega a aplicarse (proc). */
  cooldownOnProc?: boolean;
  /** Turnos sin ser visto para armar el siguiente AA. */
  unseenTurns?: number;
  /** Tras ser visto, el AA armado dura estos turnos. */
  armedTurnsAfterSeen?: number;
  /** Alcance de aura en casillas (si no hay posiciones, se aplica al golpear). */
  auraRange?: number;
  /** Los enemigos inmovilizados / con este estado reciben este % más de daño. */
  damageAmpPct?: number;
  /** Amplifica el daño: solo estos tipos de daño del portador (vacío = todos). El % es el valor fijo; la vida, «targetHpBelowPct». */
  damageTypes?: EffectDamageType[];
  /** Amplifica el da\u00f1o: solo el da\u00f1o de habilidades (ability) o de ataques b\u00e1sicos (attack); ausente = todo. */
  ampSource?: 'ability' | 'attack';
  /** Amplifica el da\u00f1o seg\u00fan la vida adicional del objetivo: +1% cada X de vida adicional (hacia abajo; Recuerdos de lord Dominik: 2). */
  ampPerTargetBonusHp?: number;
  /** Tope del % de ampPerTargetBonusHp (Recuerdos de lord Dominik: 15). */
  ampMaxPct?: number;
  /** Condici\u00f3n: solo si el portador lleva X turnos suyos sin combatir con campeones enemigos (Haunt: 2). */
  outOfCombatTurns?: number;
  /** Condici\u00f3n: sin recibir da\u00f1o de campeones (o sin atacante) en N turnos suyos (Coraz\u00f3n de Warmog: 4)... */
  noDamageTurns?: number;
  /** ...y de no campeones (NPC / monstruos) en M turnos (Warmog: 2). Vac\u00edo = N. */
  noDamageTurnsNonChampion?: number;
  /** Condici\u00f3n: el escalado del portador tiene que ser \u2265 value (Coraz\u00f3n de Warmog: Vida extra \u2265 40). */
  minScaling?: { stat: ScalingStat; value: number };
  /** \u00abSiguiente AA cr\u00edtico\u00bb: el AA critea con este % del da\u00f1o cr\u00edtico total: \u00d7 (1 + X% \u00d7 (DA\u00d1O CR\u00cdT \u2212 1)). Golpe de escudo de luz: 80. */
  critDamagePct?: number;
  /** \u00abSiguiente AA cr\u00edtico\u00bb con otro disparador (p. ej. Al usar la R): cu\u00e1ntos AA siguientes (cargas; duran lo de la regla / efecto). */
  critCharges?: number;
  /** \u00abSiguiente AA cr\u00edtico\u00bb: si el AA ya era cr\u00edtico (cr\u00edtico marcado), critea con este % del da\u00f1o cr\u00edtico total (Bombardeo inicial: 100). */
  critIfCritPct?: number;
  /** \u00abSiguiente AA cr\u00edtico\u00bb: si ya era cr\u00edtico, + este % del da\u00f1o del AA (antes de mitigar) como da\u00f1o verdadero (Bombardeo inicial: 15). */
  critIfCritTruePct?: number;
  /** Cura al portador: lo que sobre por encima de la vida m\u00e1xima pasa a vida temporal durante N turnos. */
  overhealTempHpTurns?: number;
  /** Alterna (Yuxtaposici\u00f3n): grupo de la regla; cada disparo aplica solo las del grupo que toca (A, B, A...). */
  alternate?: 'a' | 'b';
  /** Nombre del golpe del grupo (Luz / Oscuridad). */
  alternateName?: string;
  /** Turnos que dura (bonus de stat, estado, ralentización…); vacío = lo del efecto. */
  duration?: number;
  /** Acumulaciones máximas (bonus de stat). */
  maxStacks?: number;
  /**
   * «Cargas permanentes» (bonus de stat al portador): cada disparo suma 1 carga en la ficha del personaje
   * (players.stacks effect:<efecto base>, hasta maxStacks); siguen entre combates y sin el ítem. El bonus
   * (valor × cargas) solo suma con el ítem equipado. Ignora «Dura». Campeones / NPCs: bonus sin turnos en ese combate.
   */
  permanent?: boolean;
  /** Cargas permanentes que guardan el VALOR calculado en cada activación (se suma; Corazón de acero), no un contador × valor por carga. */
  stackValue?: boolean;
  /** Cargas permanentes \u00absolo contador\u00bb: guarda la carga (ficha / combate) pero NO suma stats; la usan otras reglas con el escalado \u00abCargas permanentes de este efecto\u00bb (Eminencia). */
  counterOnly?: boolean;
  /** \u00abAl matar / asistir\u00bb: solo si el derrotado es un campe\u00f3n (player / campe\u00f3n; no NPC, monstruo ni personalizado). */
  championTakedownOnly?: boolean;
  /** \u00abReducci\u00f3n de escudos recibidos\u00bb: al aplicarlo a quien no lo ten\u00eda, tambi\u00e9n reduce sus escudos activos (Colmillo de serpiente). */
  cutActiveShields?: boolean;
  /** \u00abAl infligir da\u00f1o\u00bb: tambi\u00e9n con el da\u00f1o de reglas de \u00edtems (por defecto solo AA y habilidades). */
  dealItemDamage?: boolean;
  /** Cura / escudo en \u00e1rea: al aplicarse se eligen en combate los de su bando que alcanza (el portador no va marcado por defecto; nadie = no se aplica). */
  pickTargets?: boolean;
  /** «Al aplicar control»: solo con inmovilizaciones (aturdir, enraizar, lanzar por los aires, suprimir, dormir, encantar, asustar, provocar...), no ralentizar / silenciar. */
  ccImmobilizeOnly?: boolean;
  /** Con \u00abSolo inmovilizaciones\u00bb: las ralentizaciones tambi\u00e9n cuentan si el portador es cuerpo a cuerpo (Invierno eterno). */
  ccSlowIfMelee?: boolean;
  /** Solo si el objetivo del disparo es un campe\u00f3n (player / campe\u00f3n); con NPC / monstruos / personalizados no salta (ni gasta CD). */
  championTargetsOnly?: boolean;
  /** Solo contra monstruos grandes / \u00e9picos (NPC monstruo marcado): con otro objetivo ni salta ni gasta el AA armado (Sabotaje). */
  largeMonstersOnly?: boolean;
  /** Solo contra monstruos \u00e9picos (NPC monstruo marcado \u00abMonstruo \u00e9pico\u00bb): con otro objetivo ni salta ni gasta el AA armado (Sabotaje). */
  epicMonstersOnly?: boolean;
  /** Solo contra campeones o monstruos \u00e9picos; con \u00abAl infligir da\u00f1o con una habilidad\u00bb, una instancia al primero de ellos que la habilidad da\u00f1e (Carga moldeada). */
  championOrEpicOnly?: boolean;
  /** +% al valor si hay m\u00e1s de un campe\u00f3n enemigo vivo en el combate (adaptaci\u00f3n de \u00abcampeones enemigos cerca\u00bb; no hay posiciones). */
  multiEnemyChampionPct?: number;
  /** Estado / ralentizaci\u00f3n / Vulnerable: reaplicarlo con el efecto activo SUMA la duraci\u00f3n (si no, la renueva a la completa). */
  extendDuration?: boolean;
  /** Da\u00f1o con cargas que rebotan (Eco de Luden): N cargas = el principal + hasta N-1 enemigos adicionales; las cargas sin objetivo suman da\u00f1o al principal. */
  bounceStacks?: number;
  /** % de da\u00f1o extra al principal por cada carga sobrante (por defecto 20). */
  bounceLeftoverPct?: number;
  /** Da\u00f1o: fijo que sustituye al fijo contra no campeones (NPC / monstruos / personalizados). Mismo escalado (LoL / 10 si lolScale). */
  nonChampionFlat?: number;
  /** Da\u00f1o: m\u00ednimo por golpe (mismo escalado: con lolScale, 20 = 2). Cadencia marcial: 2. */
  minValue?: number;
  /** Da\u00f1o: tope por golpe contra no campeones (NPC / monstruos / personalizados; con lolScale, 400 = 40). Cadencia marcial: 40. */
  nonChampionMax?: number;
  /** Decae durante la duración (stat / velocidades con turnos): empieza entero y baja a partes iguales al empezar cada turno de quien lo tiene, hasta 0. */
  decays?: boolean;
  /** Cargas permanentes que suma cada disparo (por defecto 1; no pasa de maxStacks). */
  stacksPerTrigger?: number;
  /** Solo si el portador es cuerpo a cuerpo (rango total ≤ 1, el 0 cuenta) o a distancia (rango > 1); vacío = siempre. */
  onlyIf?: RuleRangeCondition;
  /** Solo contra campeones, una vez por turno… (texto libre). */
  note?: string;
};

export type RuleAppliesTo = 'self' | 'target' | 'area' | 'nearby' | 'allies';
/** Tipos de regla que por defecto van al objetivo (el resto, al portador). */
export const TARGET_DEFAULT_KINDS: readonly string[] = ['damage', 'slow', 'status', 'execute', 'vulnerable', 'burn', 'poison', 'shield-cut'];
/** A quién puede ir cada tipo de regla (el primero es el de por defecto). */
export function appliesToOptions(kind: string): { id: RuleAppliesTo; label: string }[] {
  const debuff = [{ id: 'target', label: 'Objetivo' }, { id: 'area', label: 'Objetivo + cercanos' }, { id: 'nearby', label: 'Solo cercanos (no el principal)' }] as const;
  switch (kind) {
    case 'stat': case 'attack-speed': case 'move-speed':
      return [{ id: 'self', label: 'Portador' }, { id: 'allies', label: 'Aliados' }, { id: 'target', label: 'Objetivo (debuff)' }, { id: 'area', label: 'Objetivo + cercanos (debuff)' }, { id: 'nearby', label: 'Solo cercanos (debuff)' }];
    case 'heal': case 'shield': case 'shield-magic': case 'shield-physical': case 'temp-hp': case 'on-hit-buff':
      return [{ id: 'self', label: 'Portador' }, { id: 'allies', label: 'Aliados' }];
    case 'damage': case 'slow': case 'burn': case 'poison': case 'shield-cut':
      return [...debuff];
    case 'status':
      return [...debuff, { id: 'self', label: 'Portador' }, { id: 'allies', label: 'Aliados' }];
    case 'execute': case 'vulnerable':
      return [...debuff];
    default:
      return [{ id: 'self', label: 'Portador' }];
  }
}
/** A quién va la regla (con el valor por defecto de su tipo). */
export const ruleAppliesTo = (rule: Pick<EffectRule, 'appliesTo' | 'kind'>): RuleAppliesTo =>
  rule.appliesTo ?? (TARGET_DEFAULT_KINDS.includes(rule.kind) ? 'target' : 'self');

/** Condición «Solo si» de una regla: cuerpo a cuerpo = rango de ataque total ≤ 1 (el 0 cuenta); a distancia = rango > 1. */
export type RuleRangeCondition = 'melee' | 'ranged';
export const RULE_RANGE_CONDITIONS = [
  { id: 'melee', label: 'Solo cuerpo a cuerpo', short: 'cuerpo a cuerpo' },
  { id: 'ranged', label: 'Solo a distancia', short: 'a distancia' },
] as const;
/** Rango de ataque total ≤ 1 (0 o 1) = cuerpo a cuerpo; rango > 1 = a distancia. */
export const isMeleeRange = (range: number): boolean => range <= 1;
export const rangeTypeLabel = (melee: boolean): string => (melee ? 'Cuerpo a cuerpo' : 'A distancia');
/** ¿La regla vale para un portador cuerpo a cuerpo / a distancia? */
export const ruleMatchesRange = (rule: Pick<EffectRule, 'onlyIf'>, melee: boolean): boolean =>
  !rule.onlyIf || (rule.onlyIf === 'melee') === melee;
export const rangeConditionShort = (condition: RuleRangeCondition | undefined): string =>
  RULE_RANGE_CONDITIONS.find(entry => entry.id === condition)?.short ?? '';

export type EffectBonusConfig = {
  /** Enfriamiento en turnos (por efecto base y participante). */
  cooldown?: number;
  /** CD por tramo de nivel del portador (1–5 / 6–10 / 11–15 / 16–20); si está, manda sobre cooldown. */
  cooldownByLevel?: number[];
  /** Duración del efecto en turnos (p. ej. ventana de Hoja encantada). */
  duration?: number;
  /** Cuándo empieza el CD: al activarse o al terminar el efecto (Hoja encantada: al usar el AA potenciado). */
  cdStart?: CdStartMode;
  /** Vigor: las habilidades que golpean también descargan el Vigor al máximo (Espada ciclovoltaica). */
  abilityDischarge?: boolean;
  /** Vigor al máximo: encadena a N objetivos (1-10; ausente = 1). */
  chainTargets?: number;
  /** Vigor al m\u00e1ximo: objetivos por nivel del portador (20 valores, nivel 1-20; manda sobre chainTargets). */
  chainTargetsByLevel?: number[];
  /** Vigor al m\u00e1ximo encadenado: los objetivos secundarios reciben tambi\u00e9n los efectos de impacto (on-hit) del portador. */
  chainOnHit?: boolean;
  /**
   * \u00abRequiere N aplicaciones al mismo objetivo\u00bb (Eclipse): cada disparo del efecto suma 1 aplicaci\u00f3n en cada objetivo
   * (como mucho 1 por acci\u00f3n: lo que llega a menos de 2,5 s del anterior en ese objetivo cuenta como la misma); al llegar a N
   * en un objetivo, las reglas se aplican (a ese objetivo) y empieza el CD. Contador en el objetivo, caduca en hitsWindow turnos.
   */
  hitsRequired?: number;
  /** Ventana del contador en turnos (del objetivo; 1 = antes de que empiece su siguiente turno). */
  hitsWindow?: number;
  /** Solo cuentan campeones enemigos (player / campe\u00f3n). */
  hitsChampionsOnly?: boolean;
  /**
   * \u00abRequiere da\u00f1o acumulado \u2265 X% de la vida m\u00e1xima del objetivo en N turnos\u00bb (Asaltatormentas: 25% en 2 t.): con \u00abAl infligir da\u00f1o\u00bb,
   * suma el da\u00f1o infligido en un contador del objetivo (caduca en dealtPctWindow turnos del objetivo desde el primer golpe); al llegar,
   * las reglas se aplican a ese objetivo y empieza el CD (en CD no acumula).
   */
  dealtPctRequired?: number;
  dealtPctWindow?: number;
  /** Enfriamiento por objetivo: el CD se pone en el objetivo golpeado (cada objetivo tiene su marca), no en el portador. */
  perTargetCooldown?: boolean;
  /** Cada AA del portador reduce el CD restante de este efecto en estos turnos (admite decimales: 0.5, 1). */
  cooldownReducedOnAttack?: number;
  /** Si el AA es cr\u00edtico, reduce el CD estos turnos EN LUGAR de cooldownReducedOnAttack (no se suman; R\u00e1faga: 0.5 / 1). */
  cooldownReducedOnCrit?: number;
  /** Al usar: máximo de objetivos enemigos (1-20; ausente = sin límite). */
  maxTargets?: number;
  /**
   * Cargas de combate (Flujo de maná): empieza el combate con start, máx. max; cada disparo de sus reglas de cargas
   * permanentes gasta 1 (sin cargas, no da nada) y recarga 1 cada every turnos (al empezar el turno del portador).
   */
  charges?: EffectCharges;
  /** Solo una vez por combate (marcador que no caduca en el combate). */
  oncePerCombat?: boolean;
  rules: EffectRule[];
};

/** perTurn: como mucho 1 carga gastada por turno del portador (Flujo de maná). */
export type EffectCharges = { start: number; max: number; every: number; perTurn?: boolean };

export const MAX_EFFECT_RULES = 12;

/** Escala LoL: la vida aqu\u00ed es la del LoL / 10; los valores planos del LoL se dividen entre 10 (los % y escalados no). */
export const LOL_SCALE = 10;
export const LOL_SCALE_KINDS: readonly string[] = ['damage', 'heal', 'shield', 'shield-magic', 'shield-physical', 'temp-hp'];
/** \u00bfEl fijo / por nivel de esta regla va en n\u00fameros del LoL? (no con dados). */
export const lolScaled = (rule: Partial<Pick<EffectRule, 'lolScale' | 'dice' | 'kind'>>): boolean =>
  rule.lolScale === true && !rule.dice && !!rule.kind && LOL_SCALE_KINDS.includes(rule.kind);
/** Valor ya convertido (el que se usa y se ense\u00f1a fuera del editor). */
export const lolValue = (rule: Partial<Pick<EffectRule, 'lolScale' | 'dice' | 'kind'>>, value: number): number =>
  (lolScaled(rule) ? value / LOL_SCALE : value);

/** Bonus de stat AD/AP con un valor LoL guardado (aunque su conversion a dados sea 0). */
export function ruleLolAdAp(rule: Pick<EffectRule, 'kind' | 'stat' | 'lolDice'>): { stat: 'ad' | 'ap'; value: number } | null {
  if (rule.kind !== 'stat' || (rule.stat !== 'ad' && rule.stat !== 'ap')) return null;
  if (typeof rule.lolDice !== 'number' || !Number.isFinite(rule.lolDice) || rule.lolDice < 0) return null;
  return { stat: rule.stat, value: rule.lolDice };
}

/** Duraci\u00f3n -1 = hasta el final del combate. Se guarda -1; en combate se usan 999 turnos que no bajan. */
export const UNTIL_COMBAT_END = -1;
export const COMBAT_FOREVER_TURNS = 999;
export const combatTurns = (turns: number): number => (turns < 0 ? COMBAT_FOREVER_TURNS : turns);
export const isForeverTurns = (turns: number | undefined): boolean => typeof turns === 'number' && (turns < 0 || turns >= COMBAT_FOREVER_TURNS);
export const durationText = (turns: number | undefined): string => (isForeverTurns(turns) ? '\u221e (resto del combate)' : `${turns ?? 0} t.`);

const label = <T extends { id: string; label: string }>(list: readonly T[], id: string | undefined): string =>
  list.find(entry => entry.id === id)?.label ?? id ?? '';

export const triggerLabel = (id: string | undefined) => label(EFFECT_TRIGGERS, id);
export const scalingLabel = (id: string | undefined) => label(SCALING_STATS, id);
export const damageTypeLabel = (id: string | undefined) => label(DAMAGE_TYPES, id);
export const statLabel = (key: string | undefined): string => key === 'adaptiveForce' ? 'Fuerza adaptativa (LoL)' : STAT_COLUMNS.find(column => column.key === key)?.title ?? key ?? '';

const num = (value: number): string => formatStat(Math.round(value * 1000) / 1000);

/** «100% AD base + 45% AP» (o «5»). */
export function formulaText(rule: Pick<EffectRule, 'flat' | 'ratios' | 'perLevel' | 'levelFrom' | 'dice' | 'missingHpScalePct'> & Partial<Pick<EffectRule, 'lolScale' | 'kind' | 'stat' | 'lolDice' | 'selfMissingHpScale'>>, opts: { /** \u00ab5% de Vel. de movimiento\u00bb en vez de \u00ab5% Vel. de movimiento\u00bb. */ ofWord?: boolean } = {}): string {
  const parts: string[] = [];
  // Escala LoL: aqu\u00ed solo el valor final (/ 10); el del LoL se ve en el editor.
  const shown = (value: number) => num(lolValue(rule, value));
  if (rule.dice) parts.push(rule.dice);
  if (rule.perLevel?.length) parts.push(`${rule.perLevel.map(shown).join('/')} (por nivel${rule.levelFrom === 'target' ? ' del objetivo' : ''})`);
  else if (rule.flat) parts.push(shown(rule.flat));
  else if (typeof rule.lolDice === 'number' && Number.isFinite(rule.lolDice) && !rule.dice && (rule.lolDice > 0 || !rule.ratios?.length)) {
    const tag = rule.stat === 'ad' || rule.stat === 'ap' ? ` ${rule.stat.toUpperCase()} del LoL` : ' del LoL';
    parts.push(`${num(rule.lolDice)}${tag}`);
  }
  for (const ratio of rule.ratios ?? []) if (ratio.stat !== 'enemiesHit') parts.push(ratio.stat === 'dealtDamage' ? `${num(ratio.pct)}% del da\u00f1o infligido` : `${num(ratio.pct)}% ${opts.ofWord ? 'de ' : ''}${scalingLabel(ratio.stat)}`);
  const hitPct = (rule.ratios ?? []).reduce((sum, ratio) => sum + (ratio.stat === 'enemiesHit' ? ratio.pct : 0), 0);
  if (rule.missingHpScalePct) parts.push(`hasta +${num(rule.missingHpScalePct)}% según vida faltante`);
  if (rule.selfMissingHpScale && parts.length) { const scaled = parts.length > 1 ? `(${parts.join(' + ')})` : parts[0]; parts.length = 0; parts.push(`${scaled} \u00d7 tu vida faltante`); }
  // Enemigos golpeados: multiplica el resto por los enemigos golpeados (x %); sin nada más, el % es el valor por enemigo.
  if (hitPct) { const base = parts.join(' + '); return parts.length ? `(${base}) × enemigos golpeados${hitPct !== 100 ? ` × ${num(hitPct)}%` : ''}` : `${num(hitPct)} por enemigo golpeado`; }
  return parts.join(' + ').replace(/\+ -/g, '− ') || (rule.dice ? rule.dice : '0');
}

const TRIGGER_SHORT: Record<EffectTrigger, string> = {
  always: 'Siempre',
  'on-attack': 'Al auto-atacar',
  'on-hit': 'Al aplicar efecto de impacto',
  'after-ability': 'Tras habilidad (siguiente AA)',
  'after-use': 'Tras usar (siguiente AA)',
  'on-ability-hit': 'Al acertar habilidad',
  'on-ability-damage': 'Al infligir da\u00f1o con habilidad',
  'on-ability-use': 'Al usar habilidad',
  'on-cc': 'Al aplicar control',
  'on-deal-any': 'Al infligir daño',
  'on-deal-or-cc': 'Al da\u00f1ar o controlar',
  'on-use': 'Al usar',
  'on-takedown': 'Al matar/asistir',
  'hp-below': 'Vida < X%',
  'on-damage-taken': 'Al recibir daño',
  'on-attacked': 'Al recibir AA',
  'each-turn': 'Cada turno',
  'energized-max': 'Vigor al máximo',
  'on-ultimate-use': 'Al usar la R',
  'on-enemy-ultimate-use': 'Cuando un enemigo usa su R',
  'combat-start': 'Al empezar el combate',
  'combat-entry': 'Al entrar en combate',
  'when-ready': 'Cuando est\u00e9 disponible (sin CD)',
  'on-survived-hit': 'Al sobrevivir un golpe',
  'on-death': 'Al morir',
  'on-move': 'Al moverse',
  'on-cc-taken': 'Al recibir control',
  'on-champion-combat': 'Al combatir con campeones enemigos',
  'on-ally-heal-shield': 'Al curar / escudar a un aliado',
};

/** Resumen legible de una regla: «Tras habilidad (siguiente AA): +100% AD base físico». */
export function ruleSummary(rule: EffectRule): string {
  const dealt = rule.trigger === 'on-deal-any';
  const dmgWord = dealt ? 'infligido' : 'recibido';
  const trigger = rule.trigger === 'hp-below' ? `Vida < ${num(rule.hpBelowPct ?? 30)}%` : rule.trigger === 'on-cc-taken' && rule.ccImmobilizeOnly ? `Al ser inmovilizado${rule.takenFromChampionsOnly ? ' por un campe\u00f3n' : ''}` : rule.trigger === 'on-cc-taken' && rule.takenFromChampionsOnly ? 'Al recibir control de un campe\u00f3n' : rule.trigger === 'on-cc' && rule.ccImmobilizeOnly ? (rule.ccSlowIfMelee ? 'Al inmovilizar (o ralentizar si cuerpo a cuerpo)' : 'Al inmovilizar') : rule.trigger === 'on-takedown' && rule.championTakedownOnly ? 'Al matar/asistir a un campe\u00f3n' : TRIGGER_SHORT[rule.trigger] ?? rule.trigger;
  const when = rule.onlyIf ? `${trigger} (${rangeConditionShort(rule.onlyIf)})` : trigger;
  const amount = formulaText(rule);
  let what: string;
  switch (rule.kind) {
    case 'stat': {
      // Con escalados (ratios): la stat primero y luego la f\u00f3rmula \u00ab+Fuerza adaptativa (LoL) = 5% de Velocidad de movimiento total (LoL)\u00bb.
      const scaled = (rule.ratios ?? []).some(ratio => ratio.stat !== 'enemiesHit' && ratio.pct);
      if (scaled) {
        const formula = formulaText(rule, { ofWord: true });
        const sign = formula.startsWith('-') ? '\u2212' : '+';
        what = `${rule.appliesTo === 'target' ? 'al objetivo ' : ''}${sign}${statLabel(rule.stat)} = ${formula.replace(/^-/, '')}${rule.maxStacks ? ' por stack' : ''}`;
        break;
      }
      what = rule.appliesTo === 'target'
        ? `al objetivo ${amount.startsWith('-') ? amount : `+${amount}`} ${statLabel(rule.stat)}${rule.maxStacks ? ' por stack' : ''}`
        : `+${amount} ${statLabel(rule.stat)}`;
      break;
    }
    case 'attack-speed': {
      // Con escalados: \u00abal objetivo \u2212vel. ataque % = 20% de Velocidad de ataque del objetivo (%)\u00bb (Caricia invernal).
      if ((rule.ratios ?? []).some(ratio => ratio.stat !== 'enemiesHit' && ratio.pct)) {
        const formula = formulaText(rule, { ofWord: true });
        what = `${rule.appliesTo === 'target' ? 'al objetivo ' : ''}${formula.startsWith('-') ? '\u2212' : '+'}vel. ataque % = ${formula.replace(/^-/, '')}${rule.maxStacks ? ' por stack' : ''}`;
        break;
      }
      what = `${rule.appliesTo === 'target' ? 'al objetivo ' : ''}${amount.startsWith('-') ? amount : `+${amount}`}% vel. ataque`;
      break;
    }
    case 'move-speed': what = `${rule.appliesTo === 'target' ? 'al objetivo ' : ''}${amount.startsWith('-') ? amount : `+${amount}`} velocidad`; break;
    case 'damage': what = `+${amount} ${damageTypeLabel(rule.damageType ?? 'physical')}`; break;
    case 'heal': what = rule.fromManaSpentPct ? `cura ${num(rule.fromManaSpentPct)}% del coste de la habilidad` : rule.fromDamagePct ? `cura ${num(rule.fromDamagePct)}% del daño ${dmgWord}` : `cura ${amount}`; break;
    case 'shield': what = `escudo ${amount}`; break;
    case 'shield-magic': what = `escudo mágico ${amount}`; break;
    case 'shield-physical': what = `escudo físico ${amount}`; break;
    case 'temp-hp': what = `+${amount} vida temporal (caduca sola)`; break;
    case 'mana': what = rule.fromDamagePct ? `recupera ${num(rule.fromDamagePct)}% del daño ${dmgWord} como maná` : rule.fromManaSpentPct ? `recupera ${num(rule.fromManaSpentPct)}% del coste de la habilidad como maná` : `recupera ${amount} maná`; break;
    case 'slow': what = `ralentiza ${num(rule.slowPct ?? 0)}%`; break;
    case 'status': what = `aplica ${rule.statusName || 'estado'}`; break;
    case 'vigor': what = `+${amount} Vigor`; break;
    case 'extra-on-hit': what = `aplica los efectos de impacto ${rule.count ?? 1} vez${(rule.count ?? 1) === 1 ? '' : 'es'} más`; break;
    case 'damage-amp': what = rule.ampPerTargetBonusHp ? `+1% de da\u00f1o cada ${num(rule.ampPerTargetBonusHp)} de vida adicional del objetivo${rule.ampMaxPct ? ` (m\u00e1x. ${num(rule.ampMaxPct)}%)` : ''}${rule.championTargetsOnly ? ' contra campeones' : ''}` : `+${amount}% de daño${rule.ampSource === 'ability' ? ' de habilidades' : rule.ampSource === 'attack' ? ' de ataques b\u00e1sicos' : ''}${rule.damageTypes?.length ? ` ${rule.damageTypes.map(type => damageTypeLabel(type)).join(' / ')}` : ''}${rule.trigger !== 'always' ? ` por carga (m\u00e1x. ${rule.maxStacks ?? 1})` : ''}${rule.targetHpBelowPct != null ? ` si el objetivo tiene menos del ${num(rule.targetHpBelowPct)}% de vida` : ''}`; break;
    case 'damage-reduction': what = `${amount}% menos de daño${rule.vs === 'aa' ? ' de AA' : rule.vs === 'crit' ? ' de golpes cr\u00edticos recibidos' : rule.vs === 'all' ? ' (todo)' : ''}`; break;
    case 'cost-amp': what = `las habilidades cuestan +${amount}% de recurso`; break;
    case 'ability-points': what = `+${num(Math.max(1, Math.floor(rule.flat ?? 1)))} punto${Math.max(1, Math.floor(rule.flat ?? 1)) === 1 ? '' : 's'} de habilidad para asignar (ficha${rule.requiresMaxStacks ? '; con las cargas permanentes al m\u00e1ximo' : ''})`; break;
    case 'effect-counter': what = !rule.flat && !rule.ratios?.length && !rule.perLevel?.length ? `renueva la duraci\u00f3n de \u00ab${rule.counterName || 'Contador'}\u00bb (sin sumar; solo si ya tiene)` : `+${amount} a \u00ab${rule.counterName || 'Contador'}\u00bb (m\u00e1x. ${rule.counterMaxPerLevel?.length ? `${rule.counterMaxPerLevel[0]}\u2013${rule.counterMaxPerLevel[rule.counterMaxPerLevel.length - 1]} seg\u00fan nivel` : rule.maxStacks ?? 100}${rule.duration && rule.duration > 0 ? '; cada suma renueva la duraci\u00f3n' : '; solo este combate'})`; break;
    case 'shield-cut': what = `escudos que reciba \u2212${amount}% (estado \u00ab${rule.statusName || 'Veneno (antiescudos)'}\u00bb; no se suma con otros, cuenta el mayor)${rule.cutActiveShields ? '; al aplic\u00e1rselo sin tenerlo, tambi\u00e9n sus escudos activos' : ''}`; break;
    case 'on-hit-buff': what = `+${amount} de da\u00f1o ${damageTypeLabel(rule.damageType ?? 'magic')} en cada AA (buff con turnos; reaplicar renueva)`; break;
    case 'arm-aa': what = rule.unseenTurns ? `arma el siguiente AA tras ${num(rule.unseenTurns)} t. sin ser visto (o al estar invisible)` : 'arma el siguiente AA'; break;
    case 'crit-strike': what = `${(rule.critCharges ?? 1) > 1 ? `siguientes ${num(rule.critCharges ?? 1)} AA cr\u00edticos` : 'siguiente AA cr\u00edtico'} al ${num(rule.critDamagePct ?? 100)}% del da\u00f1o cr\u00edtico total${rule.critIfCritPct ? ` (si ya era cr\u00edtico: ${num(rule.critIfCritPct)}%${rule.critIfCritTruePct ? ` y +${num(rule.critIfCritTruePct)}% del da\u00f1o como verdadero` : ''})` : ''}`; break;
    case 'link-ally': what = `elige a un campe\u00f3n aliado (no t\u00fa) y lo hace \u00ab${rule.statusName || 'Vinculado'}\u00bb${rule.duration && rule.duration > 0 ? ` ${rule.duration} t.` : ' (resto del combate)'}; solo uno a la vez: el anterior deja de serlo, un aliado solo puede serlo de un portador y quien ya ha vinculado a alguien no puede ser elegido`; break;
    case 'link-redirect': what = `${amount}% del da\u00f1o ${rule.damageTypes?.length ? rule.damageTypes.map(damageTypeLabel).join(' / ') : 'f\u00edsico / m\u00e1gico'} que recibe tu aliado vinculado${rule.linkEffect ? ` (\u00ab${rule.linkEffect}\u00bb)` : ''} (antes de mitigaciones) te llega a ti, del mismo tipo${rule.hpAbovePct != null ? `, mientras tengas m\u00e1s del ${num(rule.hpAbovePct)}% de vida` : ''}`; break;
    case 'link-heal': what = `te curas un ${amount}% del da\u00f1o (tras mitigaciones) que hace tu aliado vinculado${rule.linkEffect ? ` (\u00ab${rule.linkEffect}\u00bb)` : ''}${rule.championTargetsOnly ? ' a campeones' : ''}`; break;
    case 'defer-damage': what = `${amount}% del da\u00f1o ${rule.damageTypes?.length ? rule.damageTypes.map(damageTypeLabel).join(' / ') : 'f\u00edsico / m\u00e1gico'} recibido (tras mitigaciones) se guarda y lo recibes como da\u00f1o verdadero repartido en ${rule.duration ?? 2} t. (al empezar cada turno tuyo; cada golpe nuevo suma y vuelve a repartir)`; break;
    case 'clear-effect': what = `quita tu \u00ab${rule.clearEffect || '?'}\u00bb (lo que quede, p. ej. el da\u00f1o diferido)`; break;
    case 'burn': what = `quemadura: ${amount} de da\u00f1o ${damageTypeLabel(rule.damageType ?? 'magic')} al empezar cada turno del objetivo (reaplicar renueva)`; break;
    case 'poison': what = `veneno: ${amount} de da\u00f1o ${damageTypeLabel(rule.damageType ?? 'magic')} al empezar cada turno del objetivo (reaplicar renueva)`; break;
    case 'vulnerable': what = `${rule.statusName ?? 'Vulnerable'}: recibe +${amount}% de da\u00f1o${rule.damageTypes?.length ? ` ${rule.damageTypes.map(damageTypeLabel).join(' / ')}` : ''} (${rule.fromApplierOnly ? 'solo de quien lo aplica' : 'todas las fuentes'}, tras mitigaciones)`; break;
    case 'execute': what = `ejecuta si vida < ${num(rule.targetHpBelowPct ?? rule.hpBelowPct ?? 5)}%`; break;
    case 'extra-action': what = `acción extra${rule.action ? ` (${rule.action})` : ''}`; break;
    default: what = rule.kind;
  }
  const extras = [
    rule.rangedPct != null ? `a distancia ${num(rule.rangedPct)}%` : '',
    rule.championTargetsOnly ? 'solo contra campeones' : '',
    rule.largeMonstersOnly ? 'solo contra monstruos grandes' : '',
    rule.epicMonstersOnly ? 'solo contra monstruos \u00e9picos' : '',
    rule.championOrEpicOnly ? 'solo contra campeones o monstruos \u00e9picos' : '',
    rule.dealItemDamage && rule.trigger === 'on-deal-any' ? 'tambi\u00e9n con da\u00f1o de \u00edtems' : '',
    rule.trigger === 'always' && rule.hpAbovePct != null ? `solo con vida > ${num(rule.hpAbovePct)}%` : '',
    rule.takenDamageTypes?.length ? `solo da\u00f1o recibido ${rule.takenDamageTypes.map(type => damageTypeLabel(type)).join(' / ')}` : '',
    rule.dealtDamageTypes?.length ? `solo da\u00f1o ${rule.dealtDamageTypes.map(type => damageTypeLabel(type)).join(' / ')}${rule.trigger === 'on-deal-or-cc' ? ' (el control siempre cuenta)' : ''}` : '',
    rule.takenFromChampionsOnly ? 'solo si viene de un campe\u00f3n' : '',
    rule.trigger === 'always' && rule.hpBelowPct != null && rule.kind !== 'execute' ? `solo con vida < ${num(rule.hpBelowPct)}%` : '',
    rule.armedTurnsAfterSeen ? `al ser visto, el AA armado dura ${num(rule.armedTurnsAfterSeen)} t.` : '',
    rule.pickTargets ? 'en \u00e1rea: se elige a qui\u00e9n al aplicar' : '',
    rule.overhealTempHpTurns ? `lo que sobre \u2192 vida temporal ${durationText(rule.overhealTempHpTurns)}` : '',
    rule.alternate ? `alterna: golpe ${rule.alternateName || rule.alternate.toUpperCase()}` : '',
    rule.outOfCombatTurns ? `solo fuera de combate con campeones enemigos durante ${rule.outOfCombatTurns} t.` : '',
    rule.noDamageTurns ? `solo sin recibir da\u00f1o en ${rule.noDamageTurns} t. (${rule.noDamageTurnsNonChampion ?? rule.noDamageTurns} t. de no campeones)` : '',
    rule.minScaling ? `solo con ${SCALING_STATS.find(entry => entry.id === rule.minScaling?.stat)?.label ?? rule.minScaling.stat} \u2265 ${num(rule.minScaling.value)}` : '',
    rule.multiEnemyChampionPct ? `+${num(rule.multiEnemyChampionPct)}% si hay m\u00e1s de un campe\u00f3n enemigo cerca (se pregunta)` : '',
    rule.permanent ? (rule.counterOnly ? 'cargas permanentes: solo contador (no suma stats)' : rule.stackValue ? 'cargas permanentes: suma el valor calculado (ficha)' : 'cargas permanentes (ficha)') : rule.duration ? durationText(rule.duration) : '',
    rule.decays && !rule.permanent ? 'decae hasta 0' : '',
    rule.extendDuration ? 'reaplicar suma la duraci\u00f3n' : '',
    rule.nonChampionFlat != null ? `contra no campeones: ${num(rule.nonChampionFlat)}${rule.lolScale ? ' (LoL)' : ''}` : '',
    rule.minValue != null ? `m\u00ednimo ${num(rule.minValue)}${rule.lolScale ? ' (LoL)' : ''}` : '',
    rule.nonChampionMax != null ? `tope contra no campeones: ${num(rule.nonChampionMax)}${rule.lolScale ? ' (LoL)' : ''}` : '',
    rule.bounceStacks ? `${rule.bounceStacks} cargas: principal + hasta ${rule.bounceStacks - 1} adicionales (sobrantes +${num(rule.bounceLeftoverPct ?? 20)}% al principal)` : '',
    rule.stacksPerTrigger && rule.stacksPerTrigger > 1 ? `+${rule.stacksPerTrigger} cargas por activación` : '',
    rule.maxStacks && rule.kind !== 'effect-counter' ? `hasta ×${rule.maxStacks}` : '',
    rule.everyN ? `cada ${rule.everyN}${rule.permanent ? ' (contador guardado en la ficha)' : ''}` : '',
    rule.perTargetCounter ? 'por objetivo' : '',
    rule.triggerAtMax ? 'al máximo de cargas' : '',
    rule.requiresMaxStacks && rule.kind !== 'ability-points' ? 'con otra regla ya al máximo' : '',
    rule.counterScale ? 'escala con el contador del efecto (\u00d7 contador / m\u00e1ximo; a 0 no se aplica)' : '',
    rule.consumeCounter ? 'gasta el contador' : '',
    rule.eachDamagedTarget ? 'a cada objetivo da\u00f1ado por la habilidad (una vez por uso)' : '',
    rule.basicAttackOnly ? 'solo ataques b\u00e1sicos' : '',
    rule.excludeBearer && !rule.chainWoundedAlly ? 'sin el portador' : '',
    rule.matchTriggerShield ? 'del mismo tipo que el escudo que dispara' : '',
    rule.counterTurns && (rule.everyN || rule.triggerAtMax) ? `el contador caduca en ${rule.counterTurns} t. (se renueva al sumar)` : '',
    rule.overflowAt && rule.kind === 'stat' ? `se acumula; cada vez que el total llega a ${rule.overflowAt}: +1 ${rule.overflowAction === 'attacks' ? 'ataque' : 'habilidad'} ese turno y resta ${rule.overflowAt}` : '',
    rule.delayTurns ? `en ${rule.delayTurns} t.` : '',
    rule.delayTurns && rule.delayDeathArea ? 'si el objetivo muere antes, el mismo da\u00f1o a los campeones enemigos de alrededor (elegidos)' : '',
    rule.kind === 'heal' && rule.healOverTurns ? `repartida en ${rule.healOverTurns} t.` : '',
    rule.spellShield ? 'escudo de hechizos' : '',
    rule.pulseEachTurn ? 'pulso cada turno' : '',
    rule.cooldownOnProc ? 'inicia el CD del efecto' : '',
    rule.note ? rule.note : '',
  ].filter(Boolean);
  if (rule.lifeSteal) extras.push('aplica robo de vida');
  if (rule.confirmPrompt) extras.push(`pregunta: \u00ab${rule.confirmPrompt}\u00bb`);
  if (rule.fromApplierOnly) extras.push('solo con el da\u00f1o de quien lo aplica');
  if (rule.markAs) extras.push(`marca de \u00ab${rule.markAs}\u00bb (no se suma con ella)`);
  if (rule.markedEffect) extras.push(`\u00d7 enemigos con tu \u00ab${rule.markedEffect}\u00bb${rule.markedChampionsMonstersOnly ? ' (campeones y monstruos grandes / \u00e9picos)' : ''}`);
  if (rule.statusName && (rule.kind === 'stat' || rule.kind === 'attack-speed' || rule.kind === 'move-speed')) extras.push(`estado \u00ab${rule.statusName}\u00bb`);
  if (rule.critRoll) extras.push('puede ser cr\u00edtico (como un AA, se pregunta)');
  if (rule.applyOnHit) extras.push('aplica efectos de impacto');
  if (rule.nearbyMax) extras.push(`hasta ${rule.nearbyMax} cercano${rule.nearbyMax === 1 ? '' : 's'}`);
  const to = rule.appliesTo;
  if (to === 'area') what = `${what.replace(/^al objetivo /, '')} (objetivo + cercanos)`;
  else if (to === 'nearby') what = `${what.replace(/^al objetivo /, '')} (solo cercanos, no el principal)`;
  else if (to === 'allies') what = `${what.replace(/^al objetivo /, '')} (${rule.trigger === 'on-ally-heal-shield' && rule.chainWoundedAlly ? 'el aliado campe\u00f3n m\u00e1s herido, sin ti ni el curado / escudado; si no hay, el mismo' : rule.trigger === 'on-ally-heal-shield' ? (rule.excludeBearer ? 'el aliado curado / escudado' : 't\u00fa y el aliado curado / escudado') : rule.excludeBearer ? 'aliados, sin ti' : 'aliados'})`;
  else if (to === 'self' && TARGET_DEFAULT_KINDS.includes(rule.kind)) what = `${what} (al portador)`;
  return `${when}: ${what}${extras.length ? ` (${extras.join(', ')})` : ''}`;
}

/** «CD 1 t. (al terminar) · dura 5 t.» */
/** CD del efecto al nivel del portador: el de su tramo (1–5 / 6–10 / 11–15 / 16–20) si tiene CD por nivel; si no, cooldown. */
export function levelCooldown(config: EffectBonusConfig, level: number): number | undefined {
  const list = config.cooldownByLevel;
  if (!list?.length) return config.cooldown;
  return list[Math.min(list.length, milestoneRank(level)) - 1];
}

/** La config con el CD resuelto para ese nivel (el motor sigue leyendo cooldown). */
export const withLevelCooldown = (config: EffectBonusConfig, level: number): EffectBonusConfig =>
  (config.cooldownByLevel?.length ? { ...config, cooldown: levelCooldown(config, level) } : config);

export function configTimingText(config: EffectBonusConfig): string {
  return [
    config.cooldownByLevel?.length ? `CD por nivel ${config.cooldownByLevel.join(' / ')} t. (niveles 1–5 / 6–10 / 11–15 / 16–20)${config.cdStart === 'on-end' ? ' (al terminar)' : config.cdStart === 'on-break' ? ' (al romperse el escudo de hechizos)' : ''}`
      : config.cooldown ? `CD ${config.cooldown} t.${config.cdStart === 'on-end' ? ' (al terminar)' : config.cdStart === 'on-break' ? ' (al romperse el escudo de hechizos)' : ''}` : '',
    config.rules.some(rule => rule.cooldownOnProc) ? `el CD empieza cuando se aplica la regla ${config.rules.findIndex(rule => rule.cooldownOnProc) + 1}` : '',
    config.duration ? (isForeverTurns(config.duration) ? 'dura hasta el final del combate' : `dura ${config.duration} t.`) : '',
    config.abilityDischarge ? 'las habilidades también descargan el Vigor' : '',
    config.chainTargets && config.chainTargets > 1 && !config.chainTargetsByLevel?.length ? `Vigor al máximo encadena a ${config.chainTargets} objetivos` : '',
    config.chainTargetsByLevel?.length ? `Vigor al m\u00e1ximo encadena a ${levelTiersText(config.chainTargetsByLevel)} objetivos (seg\u00fan nivel)` : '',
    config.chainOnHit ? 'los secundarios reciben los efectos de impacto' : '',
    config.dealtPctRequired ? `requiere da\u00f1o acumulado \u2265 ${config.dealtPctRequired}% de la vida m\u00e1xima del objetivo en ${config.dealtPctWindow ?? 1} t.` : '',
    config.hitsRequired ? `requiere ${config.hitsRequired} aplicaciones al mismo objetivo en ${config.hitsWindow ?? 1} t.${config.hitsChampionsOnly ? ' (solo campeones)' : ''}` : '',
    config.perTargetCooldown ? 'CD por objetivo (marca)' : '',
    config.cooldownReducedOnAttack || config.cooldownReducedOnCrit
      ? `cada AA reduce el CD ${num(config.cooldownReducedOnAttack ?? 0)} t.${config.cooldownReducedOnCrit ? ` (${num(config.cooldownReducedOnCrit)} t. si es cr\u00edtico)` : ''}`
      : '',
    config.maxTargets ? `hasta ${config.maxTargets} objetivos` : '',
    config.charges ? `usos recargables: empieza con ${config.charges.start}, máx. ${config.charges.max}, recarga 1 cada ${config.charges.every} t.${config.charges.perTurn ? ', máx. 1 por turno' : ''}` : '',
    config.oncePerCombat ? '1 vez por combate' : '',
  ].filter(Boolean).join(' · ');
}

export function configSummary(config: EffectBonusConfig | undefined): string[] {
  if (!config) return [];
  const timing = configTimingText(config);
  if (config.rules.length === 0) return timing ? [timing] : [];
  return [...config.rules.map(ruleSummary), ...(timing ? [timing] : [])];
}

const TRIGGER_IDS = new Set<string>(EFFECT_TRIGGERS.map(entry => entry.id));
/** Disparadores antiguos por tipo de da\u00f1o (se leen como \u00abAl infligir da\u00f1o\u00bb + ese tipo). */
export const LEGACY_DEAL_TRIGGERS: Record<string, EffectDamageType | undefined> = { 'on-deal-physical': 'physical', 'on-deal-magic': 'magic', 'on-deal-true': 'true' };
const KIND_IDS = new Set<string>(EFFECT_RULE_KINDS.map(entry => entry.id));
const SCALING_IDS = new Set<string>(SCALING_STATS.map(entry => entry.id));
const DAMAGE_IDS = new Set<string>(DAMAGE_TYPES.map(entry => entry.id));

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const turns = (value: unknown): number | undefined => (finite(value) && value >= 1 ? Math.min(99, Math.floor(value)) : undefined);

/** Normaliza lo que llega de la API (descarta lo que no encaje). */
/** Cargas permanentes que suma un disparo (por defecto 1). */
export function stacksPerTriggerOf(rule: Pick<EffectRule, 'stacksPerTrigger'>): number {
  const n = rule.stacksPerTrigger;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 1) return 1;
  return Math.min(999, Math.floor(n));
}

export function normalizeBonusConfig(raw: unknown): EffectBonusConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const source = raw as Record<string, unknown>;
  const rules: EffectRule[] = [];
  for (const entry of Array.isArray(source.rules) ? source.rules : []) {
    if (!entry || typeof entry !== 'object') continue;
    const r = entry as Record<string, unknown>;
    // Disparadores antiguos \u00abAl infligir da\u00f1o f\u00edsico / m\u00e1gico / verdadero\u00bb: \u00abAl infligir da\u00f1o\u00bb + su tipo marcado.
    const legacyDealt = typeof r.trigger === 'string' && Object.prototype.hasOwnProperty.call(LEGACY_DEAL_TRIGGERS, r.trigger) ? LEGACY_DEAL_TRIGGERS[r.trigger] : undefined;
    const triggerId = legacyDealt ? 'on-deal-any' : r.trigger;
    if (typeof triggerId !== 'string' || !TRIGGER_IDS.has(triggerId) || typeof r.kind !== 'string' || !KIND_IDS.has(r.kind)) continue;
    const rule: EffectRule = { trigger: triggerId as EffectTrigger, kind: r.kind as EffectRuleKind };
    if (Array.isArray(r.dealtDamageTypes) || legacyDealt) {
      const dealtTypes = [...new Set([...(Array.isArray(r.dealtDamageTypes) ? r.dealtDamageTypes as unknown[] : []), ...(legacyDealt ? [legacyDealt] : [])].filter((type): type is EffectDamageType => type === 'physical' || type === 'magic' || type === 'true'))];
      if (dealtTypes.length && dealtTypes.length < 3 && (rule.trigger === 'on-deal-any' || rule.trigger === 'on-deal-or-cc' || rule.trigger === 'on-ability-damage')) rule.dealtDamageTypes = dealtTypes;
    }
    if (r.appliesTo === 'target' || r.appliesTo === 'area' || r.appliesTo === 'nearby' || r.appliesTo === 'allies' || (r.appliesTo === 'self' && rule.kind === 'status')) rule.appliesTo = r.appliesTo;
    if (r.levelFrom === 'target') rule.levelFrom = 'target';
    if (r.lifeSteal === true) rule.lifeSteal = true;
    if (r.critRoll === true && rule.kind === 'damage') rule.critRoll = true;
    if (r.applyOnHit === true && rule.kind === 'damage') rule.applyOnHit = true;
    if (finite(r.nearbyMax) && r.nearbyMax >= 1 && (rule.appliesTo === 'area' || rule.appliesTo === 'nearby')) rule.nearbyMax = Math.min(20, Math.floor(r.nearbyMax));
    if (typeof r.stat === 'string') rule.stat = r.stat;
    if (finite(r.flat)) rule.flat = r.flat;
    if (Array.isArray(r.ratios)) {
      const ratios = r.ratios.filter((ratio): ratio is EffectRatio =>
        !!ratio && typeof ratio === 'object' && SCALING_IDS.has((ratio as EffectRatio).stat) && finite((ratio as EffectRatio).pct));
      if (ratios.length) rule.ratios = ratios;
    }
    if (Array.isArray(r.perLevel) && r.perLevel.every(finite) && r.perLevel.length) rule.perLevel = r.perLevel as number[];
    if (typeof r.damageType === 'string' && DAMAGE_IDS.has(r.damageType)) rule.damageType = r.damageType as EffectDamageType;
    if (finite(r.slowPct)) rule.slowPct = r.slowPct;
    if (typeof r.statusName === 'string' && r.statusName.trim()) rule.statusName = r.statusName.trim();
    if (finite(r.count) && r.count >= 1) rule.count = Math.floor(r.count);
    if (finite(r.hpBelowPct)) rule.hpBelowPct = r.hpBelowPct;
    if (finite(r.hpAbovePct)) rule.hpAbovePct = r.hpAbovePct;
    if (Array.isArray(r.takenDamageTypes)) {
      const taken = [...new Set((r.takenDamageTypes as unknown[]).filter((type): type is EffectDamageType => type === 'physical' || type === 'magic' || type === 'true'))];
      if (taken.length && taken.length < 3) rule.takenDamageTypes = taken;
    }
    if (r.takenFromChampionsOnly === true) rule.takenFromChampionsOnly = true;
    if (finite(r.targetHpBelowPct)) rule.targetHpBelowPct = r.targetHpBelowPct;
    if (finite(r.healFromDealtPct)) rule.healFromDealtPct = r.healFromDealtPct;
    if (finite(r.fromDamagePct)) rule.fromDamagePct = r.fromDamagePct;
    if (r.vs === 'aa' || r.vs === 'all' || r.vs === 'crit') rule.vs = r.vs;
    if (typeof r.action === 'string' && r.action.trim()) rule.action = r.action.trim();
    if (typeof r.dice === 'string' && /^\s*\d*d\d+(?:[+-]\d+(?:\.\d+)?)?\s*$/i.test(r.dice)) rule.dice = r.dice.replace(/\s+/g, '');
    if (finite(r.everyN) && r.everyN >= 2) rule.everyN = Math.min(99, Math.floor(r.everyN));
    if (r.perTargetCounter === true) rule.perTargetCounter = true;
    if (finite(r.missingHpScalePct)) rule.missingHpScalePct = r.missingHpScalePct;
    if (r.selfMissingHpScale === true) rule.selfMissingHpScale = true;
    if (r.triggerAtMax === true) rule.triggerAtMax = true;
    if (r.requiresMaxStacks === true) rule.requiresMaxStacks = true;
    if (finite(r.counterTurns) && r.counterTurns >= 1) rule.counterTurns = Math.min(99, Math.floor(r.counterTurns));
    if (finite(r.overflowAt) && r.overflowAt >= 1) rule.overflowAt = Math.min(999, Math.floor(r.overflowAt));
    if (r.overflowAction === 'abilities' || r.overflowAction === 'attacks') rule.overflowAction = r.overflowAction;
    if (r.lolScale === true) rule.lolScale = true;
    if (finite(r.lolDice) && r.lolDice >= 0) rule.lolDice = r.lolDice;
    const delayTurns = turns(r.delayTurns);
    if (delayTurns) rule.delayTurns = delayTurns;
    if (r.delayDeathArea === true) rule.delayDeathArea = true;
    if (finite(r.healOverTurns) && r.healOverTurns >= 2) rule.healOverTurns = Math.min(20, Math.floor(r.healOverTurns));
    if (finite(r.halfAfterTurns) && r.halfAfterTurns >= 1) rule.halfAfterTurns = Math.min(99, Math.floor(r.halfAfterTurns));
    if (finite(r.fromManaSpentPct)) rule.fromManaSpentPct = r.fromManaSpentPct;
  if (finite(r.rangedPct)) rule.rangedPct = r.rangedPct;
    if (finite(r.critPotencyPct)) rule.critPotencyPct = r.critPotencyPct;
    if (r.pulseEachTurn === true) rule.pulseEachTurn = true;
    if (r.spellShield === true) rule.spellShield = true;
    if (r.cooldownOnProc === true) rule.cooldownOnProc = true;
    if (finite(r.unseenTurns) && r.unseenTurns >= 1) rule.unseenTurns = Math.min(99, Math.floor(r.unseenTurns));
    if (finite(r.armedTurnsAfterSeen) && r.armedTurnsAfterSeen >= 1) rule.armedTurnsAfterSeen = Math.min(99, Math.floor(r.armedTurnsAfterSeen));
    if (finite(r.auraRange) && r.auraRange >= 1) rule.auraRange = Math.min(20, Math.floor(r.auraRange));
    if (finite(r.damageAmpPct)) rule.damageAmpPct = r.damageAmpPct;
    if (Array.isArray(r.damageTypes)) {
      const list = [...new Set((r.damageTypes as unknown[]).filter((type): type is EffectDamageType => type === 'physical' || type === 'magic' || type === 'true'))];
      if (list.length && list.length < 3) rule.damageTypes = list;
    }
    if (rule.kind === 'damage-amp' && (r.ampSource === 'ability' || r.ampSource === 'attack')) {
      rule.ampSource = r.ampSource;
    }
    if (rule.kind === 'damage-amp' && finite(r.ampPerTargetBonusHp) && r.ampPerTargetBonusHp > 0) rule.ampPerTargetBonusHp = r.ampPerTargetBonusHp;
    if (rule.kind === 'damage-amp' && finite(r.ampMaxPct) && r.ampMaxPct > 0) rule.ampMaxPct = r.ampMaxPct;
    if (r.alternate === 'a' || r.alternate === 'b') {
      rule.alternate = r.alternate;
      if (typeof r.alternateName === 'string' && r.alternateName.trim()) rule.alternateName = r.alternateName.trim().slice(0, 20);
    }
    if (finite(r.critDamagePct) && r.critDamagePct > 0 && rule.kind === 'crit-strike') rule.critDamagePct = Math.min(500, r.critDamagePct);
    if (finite(r.critCharges) && r.critCharges >= 1 && rule.kind === 'crit-strike') rule.critCharges = Math.min(20, Math.floor(r.critCharges));
    if (finite(r.critIfCritPct) && r.critIfCritPct > 0 && rule.kind === 'crit-strike') rule.critIfCritPct = Math.min(500, r.critIfCritPct);
    if (finite(r.critIfCritTruePct) && r.critIfCritTruePct > 0 && rule.kind === 'crit-strike') rule.critIfCritTruePct = Math.min(1000, r.critIfCritTruePct);
    const overhealTempHpTurns = turns(r.overhealTempHpTurns);
    if (overhealTempHpTurns && rule.kind === 'heal') rule.overhealTempHpTurns = overhealTempHpTurns;
    const outOfCombatTurns = turns(r.outOfCombatTurns);
    if (outOfCombatTurns) rule.outOfCombatTurns = outOfCombatTurns;
    const noDamageTurns = turns(r.noDamageTurns);
    if (noDamageTurns) {
      rule.noDamageTurns = noDamageTurns;
      const nonChampion = turns(r.noDamageTurnsNonChampion);
      if (nonChampion) rule.noDamageTurnsNonChampion = nonChampion;
    }
    if (r.minScaling && typeof r.minScaling === 'object') {
      const min = r.minScaling as Record<string, unknown>;
      if (typeof min.stat === 'string' && SCALING_IDS.has(min.stat) && finite(min.value)) rule.minScaling = { stat: min.stat as ScalingStat, value: min.value };
    }
    const duration = r.duration === UNTIL_COMBAT_END ? UNTIL_COMBAT_END : turns(r.duration);
    if (duration) rule.duration = duration;
    const maxStacks = finite(r.maxStacks) && r.maxStacks >= 1 ? Math.min(999, Math.floor(r.maxStacks)) : undefined;
    if (maxStacks) rule.maxStacks = maxStacks;
    if (r.permanent === true && (rule.kind === 'stat' || rule.kind === 'attack-speed' || rule.kind === 'move-speed')) rule.permanent = true;
    if (r.stackValue === true && rule.permanent) rule.stackValue = true;
    if (r.counterOnly === true && rule.permanent) rule.counterOnly = true;
    if (r.championTakedownOnly === true && rule.trigger === 'on-takedown') rule.championTakedownOnly = true;
    if (r.pickTargets === true && (rule.kind === 'heal' || rule.kind === 'shield' || rule.kind === 'shield-magic' || rule.kind === 'shield-physical')) rule.pickTargets = true;
    if (r.ccImmobilizeOnly === true && (rule.trigger === 'on-cc' || rule.trigger === 'on-cc-taken')) rule.ccImmobilizeOnly = true;
    if (r.ccSlowIfMelee === true && rule.trigger === 'on-cc' && rule.ccImmobilizeOnly) rule.ccSlowIfMelee = true;
    if (r.championTargetsOnly === true) rule.championTargetsOnly = true;
    if (r.largeMonstersOnly === true) rule.largeMonstersOnly = true;
    if (r.epicMonstersOnly === true) rule.epicMonstersOnly = true;
    if (r.cutActiveShields === true) rule.cutActiveShields = true;
    if (typeof r.counterName === 'string' && r.counterName.trim()) rule.counterName = r.counterName.trim().slice(0, 40);
    if (typeof r.linkEffect === 'string' && /^[a-z0-9-]+$/.test(r.linkEffect.trim()) && (rule.kind === 'link-redirect' || rule.kind === 'link-heal')) rule.linkEffect = r.linkEffect.trim().slice(0, 50);
    if (typeof r.clearEffect === 'string' && /^[a-z0-9-]+$/.test(r.clearEffect.trim()) && rule.kind === 'clear-effect') rule.clearEffect = r.clearEffect.trim().slice(0, 50);
    if (typeof r.confirmPrompt === 'string' && r.confirmPrompt.trim()) rule.confirmPrompt = r.confirmPrompt.trim().slice(0, 120);
    if (r.fromApplierOnly === true && rule.kind === 'vulnerable') rule.fromApplierOnly = true;
    if (typeof r.markAs === 'string' && /^[a-z0-9-]+$/.test(r.markAs.trim()) && rule.kind === 'vulnerable') rule.markAs = r.markAs.trim().slice(0, 50);
    if (typeof r.markedEffect === 'string' && /^[a-z0-9-]+$/.test(r.markedEffect.trim())) {
      rule.markedEffect = r.markedEffect.trim().slice(0, 60);
      if (r.markedChampionsMonstersOnly === true) rule.markedChampionsMonstersOnly = true;
    }
    if (r.counterScale === true) rule.counterScale = true;
    if (r.consumeCounter === true) rule.consumeCounter = true;
    if (r.eachDamagedTarget === true) rule.eachDamagedTarget = true;
    if (r.basicAttackOnly === true) rule.basicAttackOnly = true;
    if (Array.isArray(r.counterMaxPerLevel) && r.counterMaxPerLevel.length && r.counterMaxPerLevel.length <= 20 && r.counterMaxPerLevel.every(n => finite(n) && n >= 1)) rule.counterMaxPerLevel = (r.counterMaxPerLevel as number[]).map(n => Math.min(999, Math.round(n)));
    if (r.excludeBearer === true) rule.excludeBearer = true;
    if (r.chainWoundedAlly === true) rule.chainWoundedAlly = true;
    if (r.matchTriggerShield === true) rule.matchTriggerShield = true;
    if (r.dealItemDamage === true) rule.dealItemDamage = true;
    if (r.championOrEpicOnly === true) rule.championOrEpicOnly = true;
    if (finite(r.multiEnemyChampionPct) && r.multiEnemyChampionPct > 0) rule.multiEnemyChampionPct = r.multiEnemyChampionPct;
    if (finite(r.bounceStacks) && r.bounceStacks >= 2 && rule.kind === 'damage') rule.bounceStacks = Math.min(20, Math.floor(r.bounceStacks));
    if (finite(r.nonChampionFlat) && rule.kind === 'damage') rule.nonChampionFlat = r.nonChampionFlat;
    if (finite(r.minValue) && r.minValue >= 0 && rule.kind === 'damage') rule.minValue = r.minValue;
    if (finite(r.nonChampionMax) && r.nonChampionMax >= 0 && rule.kind === 'damage') rule.nonChampionMax = r.nonChampionMax;
    if (finite(r.bounceLeftoverPct) && r.bounceLeftoverPct >= 0 && rule.bounceStacks) rule.bounceLeftoverPct = Math.min(500, r.bounceLeftoverPct);
    if (r.extendDuration === true && (rule.kind === 'status' || rule.kind === 'slow' || rule.kind === 'vulnerable')) rule.extendDuration = true;
    if (r.decays === true && (rule.kind === 'stat' || rule.kind === 'attack-speed' || rule.kind === 'move-speed') && !rule.permanent) rule.decays = true;
    if (finite(r.stacksPerTrigger) && r.stacksPerTrigger >= 2) rule.stacksPerTrigger = Math.min(999, Math.floor(r.stacksPerTrigger));
    if (r.onlyIf === 'melee' || r.onlyIf === 'ranged') rule.onlyIf = r.onlyIf;
    if (typeof r.note === 'string' && r.note.trim()) rule.note = r.note.trim();
    rules.push(rule);
  }
  const config: EffectBonusConfig = { rules };
  const cooldown = turns(source.cooldown);
  if (cooldown) config.cooldown = cooldown;
  if (Array.isArray(source.cooldownByLevel)) {
    const list = source.cooldownByLevel.map(turns).filter((n): n is number => n !== undefined).slice(0, 4);
    if (list.length) config.cooldownByLevel = list;
  }
  const duration = source.duration === UNTIL_COMBAT_END ? UNTIL_COMBAT_END : turns(source.duration);
  if (duration) config.duration = duration;
  if (source.cdStart === 'on-end' || source.cdStart === 'on-activate' || source.cdStart === 'on-break') config.cdStart = source.cdStart;
  if (source.abilityDischarge === true) config.abilityDischarge = true;
  if (source.perTargetCooldown === true) config.perTargetCooldown = true;
  if (finite(source.cooldownReducedOnAttack) && source.cooldownReducedOnAttack > 0) config.cooldownReducedOnAttack = Math.min(99, Math.round(source.cooldownReducedOnAttack * 100) / 100);
  if (finite(source.cooldownReducedOnCrit) && source.cooldownReducedOnCrit > 0) config.cooldownReducedOnCrit = Math.min(99, Math.round(source.cooldownReducedOnCrit * 100) / 100);
  if (finite(source.maxTargets) && source.maxTargets >= 1) config.maxTargets = Math.min(20, Math.floor(source.maxTargets));
  if (finite(source.chainTargets) && source.chainTargets > 1) config.chainTargets = Math.min(10, Math.floor(source.chainTargets));
  if (Array.isArray(source.chainTargetsByLevel) && source.chainTargetsByLevel.length && source.chainTargetsByLevel.every(finite)) config.chainTargetsByLevel = (source.chainTargetsByLevel as number[]).slice(0, 20).map(n => Math.max(1, Math.min(10, Math.floor(n))));
  if (source.chainOnHit === true) config.chainOnHit = true;
  if (finite(source.hitsRequired) && source.hitsRequired >= 2) {
    config.hitsRequired = Math.min(10, Math.floor(source.hitsRequired));
    if (finite(source.hitsWindow) && source.hitsWindow >= 1) config.hitsWindow = Math.min(20, Math.floor(source.hitsWindow));
    if (source.hitsChampionsOnly === true) config.hitsChampionsOnly = true;
  }
  if (finite(source.dealtPctRequired) && source.dealtPctRequired > 0) {
    config.dealtPctRequired = Math.min(100, Math.round(source.dealtPctRequired * 100) / 100);
    if (finite(source.dealtPctWindow) && source.dealtPctWindow >= 1) config.dealtPctWindow = Math.min(20, Math.floor(source.dealtPctWindow));
  }
  if (source.oncePerCombat === true) config.oncePerCombat = true;
  if (source.charges && typeof source.charges === 'object') {
    const c = source.charges as Record<string, unknown>;
    const max = turns(c.max);
    const every = turns(c.every);
    if (max && every) config.charges = { start: finite(c.start) ? Math.max(0, Math.min(max, Math.floor(c.start))) : max, max, every, ...(c.perTurn === true ? { perTurn: true } : {}) };
  }
  return config;
}

/** Estado de una regla que el combate aplica solo (el resto se apunta a mano). */
export const AUTOMATED_TRIGGERS: readonly EffectTrigger[] = ['always', 'on-attack', 'on-hit', 'after-ability', 'after-use', 'on-ability-hit', 'on-ability-damage', 'on-ability-use', 'on-cc', 'on-deal-any', 'on-deal-or-cc', 'on-use', 'on-takedown', 'hp-below', 'on-damage-taken', 'on-attacked', 'each-turn', 'energized-max', 'on-ultimate-use', 'on-enemy-ultimate-use', 'combat-start', 'combat-entry', 'when-ready', 'on-survived-hit', 'on-death', 'on-ally-heal-shield', 'on-move', 'on-cc-taken', 'on-champion-combat'];

/**
 * Valores por nivel (1-20): con 20 o m\u00e1s se usan tal cual; con menos (p. ej. 4/5/6/7/8, \u00abseg\u00fan nivel\u00bb del LoL)
 * se reparten en tramos iguales del nivel 1 al 20 (5 valores = 4 niveles cada uno).
 */
export function expandLevelTiers(values: number[], levels = 20): number[] {
  if (!values.length) return [];
  if (values.length >= levels) return values.slice(0, levels);
  return Array.from({ length: levels }, (_, i) => values[Math.floor(i * values.length / levels)]);
}

/** \u00ab4/5/6/7/8\u00bb: los tramos distintos seguidos de una lista por nivel. */
export function levelTiersText(values: number[]): string {
  return values.filter((value, i) => i === 0 || value !== values[i - 1]).join('/');
}
