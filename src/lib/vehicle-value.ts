import { marketValue, type MarketValuation, type MarketValueBasis } from '@/lib/vehicle-economics';

/**
 * Cuanto vale el vehiculo y cuanto se ha perdido desde la compra.
 *
 * Responde a la pregunta del dueño, no a la del contador: el valor en libros
 * vive en `vehicle-economics.ts` y sirve para los impuestos; aqui manda el
 * valor de MERCADO, el que daria un comprador.
 *
 * Los unicos datos firmes son el precio de compra y las tasaciones que entra
 * el usuario (KBB, Edmunds, Carvana...). Entre ellos la curva toma la FORMA del
 * modelo de mercado pero pasa exactamente por cada dato real; despues de la
 * ultima tasacion, el valor es el del modelo anclado a ella. Asi la grafica
 * nunca contradice una tasacion y tampoco salta al llegar a una.
 *
 * Todo es puro y sin base de datos, para poder probarlo con los numeros reales.
 */

const MS_PER_DAY = 86_400_000;
const MS_PER_YEAR = 365.25 * MS_PER_DAY;
const MS_PER_MONTH = MS_PER_YEAR / 12;

/** Uso anual tipico de un vehiculo particular. */
export const NORMAL_MILES_PER_YEAR = 13500;

export interface OdometerReading {
  date: Date;
  mileage: number;
}

export interface ValueInput {
  purchasePrice: number;
  purchaseDate: Date;
  purchaseMileage: number;
  currentMileage: number;
  /** Cuando se leyo `currentMileage`. Null: se toma `asOf`. */
  currentMileageDate: Date | null;
  valuations: MarketValuation[];
  /** Otras lecturas fechadas (servicios del taller) para situar el odometro en el pasado. */
  readings?: OdometerReading[];
  asOf: Date;
  normalMilesPerYear?: number;
}

const addMonths = (d: Date, n: number) =>
  new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes())
  );

const byDate = <T extends { date: Date }>(a: T, b: T) => a.date.getTime() - b.date.getTime();

/** Lecturas ordenadas por fecha y sin retrocesos: el odometro no baja. */
function readingsOf(input: ValueInput): OdometerReading[] {
  const all: OdometerReading[] = [
    { date: input.purchaseDate, mileage: input.purchaseMileage },
    ...input.valuations.map((v) => ({ date: v.date, mileage: v.mileage })),
    ...(input.readings ?? []),
    { date: input.currentMileageDate ?? input.asOf, mileage: input.currentMileage },
  ]
    .filter(
      (r) =>
        Number.isFinite(r.mileage) &&
        r.date.getTime() >= input.purchaseDate.getTime() &&
        r.date.getTime() <= input.asOf.getTime()
    )
    .sort(byDate);

  let max = -Infinity;
  return all.map((r) => {
    max = Math.max(max, r.mileage);
    return { date: r.date, mileage: max };
  });
}

/** Millas al año desde la compra hasta la lectura actual. */
export function milesPerYearOf(input: ValueInput): number {
  const years = Math.max(0.01, (input.asOf.getTime() - input.purchaseDate.getTime()) / MS_PER_YEAR);
  return Math.max(0, input.currentMileage - input.purchaseMileage) / years;
}

/**
 * El odometro en una fecha cualquiera.
 *
 * En el pasado se interpola entre lecturas; en el futuro se proyecta al ritmo
 * de siempre desde la lectura actual.
 */
export function odometerAt(date: Date, input: ValueInput): number {
  const t = date.getTime();
  if (t > input.asOf.getTime()) {
    const years = (t - input.asOf.getTime()) / MS_PER_YEAR;
    return input.currentMileage + milesPerYearOf(input) * years;
  }

  const readings = readingsOf(input);
  if (readings.length === 0) return input.currentMileage;
  if (t <= readings[0].date.getTime()) return readings[0].mileage;

  for (let i = 1; i < readings.length; i++) {
    const a = readings[i - 1];
    const b = readings[i];
    if (t <= b.date.getTime()) {
      const span = b.date.getTime() - a.date.getTime();
      const f = span > 0 ? (t - a.date.getTime()) / span : 1;
      return a.mileage + (b.mileage - a.mileage) * f;
    }
  }
  return readings[readings.length - 1].mileage;
}

/** El modelo de mercado puro, sin tasaciones: solo da la FORMA de la curva. */
function modelValue(date: Date, input: ValueInput): number {
  return marketValue(input.purchasePrice, input.purchaseDate, odometerAt(date, input), 0, [], date, {
    normalMilesPerYear: input.normalMilesPerYear ?? NORMAL_MILES_PER_YEAR,
  }).value;
}

/** El modelo anclado a la ultima tasacion anterior a la fecha, si la hay. */
function anchoredValue(date: Date, input: ValueInput) {
  const known = input.valuations.filter((v) => v.date.getTime() <= date.getTime());
  return marketValue(input.purchasePrice, input.purchaseDate, odometerAt(date, input), 0, known, date, {
    normalMilesPerYear: input.normalMilesPerYear ?? NORMAL_MILES_PER_YEAR,
  });
}

/**
 * Valor de mercado en una fecha.
 *
 * Entre dos datos firmes (la compra y cada tasacion) se reparte la diferencia
 * real con la forma del modelo: si el modelo dice que en ese tramo se pierde
 * primero mucho y luego poco, la curva hace lo mismo, pero empieza y acaba en
 * los valores de verdad.
 */
export function valueOn(date: Date, input: ValueInput): number {
  const t = date.getTime();
  if (t <= input.purchaseDate.getTime()) return input.purchasePrice;

  const appraisals = [...input.valuations].sort(byDate);
  const next = appraisals.find((v) => v.date.getTime() > t);
  if (!next) return anchoredValue(date, input).value;

  const prev = [...appraisals].reverse().find((v) => v.date.getTime() <= t);
  const from = prev
    ? { date: prev.date, value: prev.value }
    : { date: input.purchaseDate, value: input.purchasePrice };

  const ma = modelValue(from.date, input);
  const mb = modelValue(next.date, input);
  const md = modelValue(date, input);

  let f: number;
  if (Math.abs(ma - mb) > 1e-6) {
    f = (ma - md) / (ma - mb);
  } else {
    const span = next.date.getTime() - from.date.getTime();
    f = span > 0 ? (t - from.date.getTime()) / span : 1;
  }
  f = Math.max(0, Math.min(1, f));
  return from.value + (next.value - from.value) * f;
}

// ------------------------------------------------------------------ serie

export type ValuePointKind = 'purchase' | 'appraisal' | 'history' | 'today' | 'projection';

export interface ValuePoint {
  date: Date;
  value: number;
  kind: ValuePointKind;
  /** De donde sale el dato, en las tasaciones. */
  source?: string;
}

/**
 * La curva para la grafica: un punto al mes desde la compra, cada tasacion en
 * su fecha exacta, hoy, y la proyeccion de los meses siguientes.
 */
export function valueSeries(input: ValueInput, projectionMonths = 12): ValuePoint[] {
  const asOf = input.asOf.getTime();
  const points: ValuePoint[] = [
    { date: input.purchaseDate, value: input.purchasePrice, kind: 'purchase' },
  ];

  for (let k = 1; ; k++) {
    const d = addMonths(input.purchaseDate, k);
    if (d.getTime() >= asOf - 7 * MS_PER_DAY) break;
    points.push({ date: d, value: valueOn(d, input), kind: 'history' });
  }

  for (const v of input.valuations) {
    if (v.date.getTime() <= input.purchaseDate.getTime() || v.date.getTime() > asOf) continue;
    points.push({ date: v.date, value: v.value, kind: 'appraisal', source: v.source });
  }

  points.push({ date: input.asOf, value: valueOn(input.asOf, input), kind: 'today' });

  for (let k = 1; k <= projectionMonths; k++) {
    const d = addMonths(input.asOf, k);
    points.push({ date: d, value: valueOn(d, input), kind: 'projection' });
  }

  // Una tasacion de hoy mismo sustituye al punto "hoy".
  const sorted = points.sort((a, b) => a.date.getTime() - b.date.getTime());
  return sorted.filter(
    (p, i) =>
      !(
        p.kind === 'history' &&
        sorted.some((q, j) => j !== i && q.kind === 'appraisal' && Math.abs(q.date.getTime() - p.date.getTime()) < 7 * MS_PER_DAY)
      )
  );
}

// ---------------------------------------------------------------- resumen

export interface ValueSummary {
  purchasePrice: number;
  purchaseDate: Date;
  currentValue: number;
  basis: MarketValueBasis;
  /** La tasacion en la que se apoya el valor actual, si hay alguna. */
  anchor?: MarketValuation;
  /** Precio de compra menos valor actual. Positivo = se ha perdido. */
  lost: number;
  pctLost: number;
  monthsOwned: number;
  monthlyLoss: number;
  /** Primer dia contado "este año": el 1 de enero, o la compra si fue despues. */
  yearStart: Date;
  yearStartValue: number;
  lostThisYear: number;
  pctThisYear: number;
  /** Lo que valdria hoy un vehiculo igual con uso normal: la referencia del mercado. */
  expectedValue: number;
  /** Valor actual menos el esperado. Negativo = se deprecia mas que lo normal. */
  vsExpected: number;
  milesPerYear: number;
  projectedValue12: number;
}

export function valueSummary(input: ValueInput): ValueSummary {
  const now = anchoredValue(input.asOf, input);
  const currentValue = valueOn(input.asOf, input);
  const lost = input.purchasePrice - currentValue;

  const ownedMs = Math.max(0, input.asOf.getTime() - input.purchaseDate.getTime());
  const monthsOwned = ownedMs / MS_PER_MONTH;

  const jan1 = new Date(Date.UTC(input.asOf.getUTCFullYear(), 0, 1));
  const yearStart = jan1.getTime() > input.purchaseDate.getTime() ? jan1 : input.purchaseDate;
  const yearStartValue = valueOn(yearStart, input);
  const lostThisYear = yearStartValue - currentValue;

  const normal = input.normalMilesPerYear ?? NORMAL_MILES_PER_YEAR;
  const ageYears = ownedMs / MS_PER_YEAR;
  const expectedValue = marketValue(
    input.purchasePrice,
    input.purchaseDate,
    input.purchaseMileage + normal * ageYears,
    0,
    [],
    input.asOf,
    { normalMilesPerYear: normal }
  ).value;

  return {
    purchasePrice: input.purchasePrice,
    purchaseDate: input.purchaseDate,
    currentValue,
    basis: now.basis,
    anchor: now.anchor,
    lost,
    pctLost: input.purchasePrice > 0 ? (lost / input.purchasePrice) * 100 : 0,
    monthsOwned,
    // Con menos de un mes la media no dice nada: se reparte sobre uno.
    monthlyLoss: lost / Math.max(1, monthsOwned),
    yearStart,
    yearStartValue,
    lostThisYear,
    pctThisYear: yearStartValue > 0 ? (lostThisYear / yearStartValue) * 100 : 0,
    expectedValue,
    vsExpected: currentValue - expectedValue,
    milesPerYear: milesPerYearOf(input),
    projectedValue12: valueOn(addMonths(input.asOf, 12), input),
  };
}

// ------------------------------------------------------------------ avisos

export type ValueAlertLevel = 'good' | 'info' | 'warning';

export interface ValueAlert {
  level: ValueAlertLevel;
  title: string;
  detail: string;
}

const usd = (n: number) =>
  `$${Math.round(n).toLocaleString('en-US')}`;
const pct = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`;
const dayEs = (d: Date) =>
  d.toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Margen dentro del cual la depreciacion se da por normal. */
const EXPECTED_BAND = 0.05;

export function valueAlerts(s: ValueSummary, asOf: Date): ValueAlert[] {
  const out: ValueAlert[] = [];
  const estimated = s.basis === 'estimate';

  // Lo perdido este año. Solo si ha pasado algo de tiempo: el 2 de enero no
  // hay nada que contar.
  const daysThisYear = (asOf.getTime() - s.yearStart.getTime()) / MS_PER_DAY;
  if (daysThisYear >= 14 && s.lostThisYear > 0) {
    const since =
      s.yearStart.getTime() === s.purchaseDate.getTime()
        ? `desde la compra, el ${dayEs(s.yearStart)}`
        : `desde el 1 de enero`;
    out.push({
      level: s.pctThisYear > 15 ? 'warning' : 'info',
      title: `Tu vehículo perdió ${pct(s.pctThisYear)} de valor este año`,
      detail: `Pasó de ${usd(s.yearStartValue)} a ${usd(s.currentValue)} ${since}: ${usd(s.lostThisYear)} menos${estimated ? ' (estimado)' : ''}.`,
    });
  }

  // Frente a lo normal para su edad.
  if (s.expectedValue > 0) {
    const ratio = s.vsExpected / s.expectedValue;
    const ref = `Uno igual con uso normal (${NORMAL_MILES_PER_YEAR.toLocaleString('en-US')} mi/año) valdría unos ${usd(s.expectedValue)}`;
    if (ratio < -EXPECTED_BAND) {
      const heavy = s.milesPerYear > NORMAL_MILES_PER_YEAR * 1.5;
      out.push({
        level: 'warning',
        title: 'La depreciación está por encima del promedio esperado',
        detail: `${ref}; el tuyo, ${usd(s.currentValue)}${estimated ? ' (estimado)' : ''}: ${usd(-s.vsExpected)} menos.${
          heavy
            ? ` Lo que más pesa es el millaje: ${Math.round(s.milesPerYear).toLocaleString('en-US')} mi al año.`
            : ''
        }`,
      });
    } else if (ratio > EXPECTED_BAND) {
      out.push({
        level: 'good',
        title: 'La depreciación está por debajo del promedio esperado',
        detail: `${ref}; el tuyo, ${usd(s.currentValue)}: ${usd(s.vsExpected)} más de lo normal a su edad.`,
      });
    } else {
      out.push({
        level: 'good',
        title: 'La depreciación va en línea con lo esperado',
        detail: `${ref}, y el tuyo ronda esa cifra: ${usd(s.currentValue)}.`,
      });
    }
  }

  return out;
}

// --------------------------------------------------------- coste de tenerlo

export type CostBucket = 'insurance' | 'maintenance' | 'fuel' | 'fees';
export type CategoryRole = CostBucket | 'financing' | null;

export const COST_BUCKET_LABEL: Record<CostBucket, string> = {
  insurance: 'Seguro',
  maintenance: 'Mantenimiento y reparaciones',
  fuel: 'Combustible',
  fees: 'Registro, peajes y parqueo',
};

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/**
 * Para que sirve una categoria de gastos, leida por su nombre.
 *
 * `financing` son las cuotas del carro: no se suman, porque del prestamo solo
 * es coste el interes y ese ya sale del modulo de financiacion. Sumar las
 * cuotas Y la depreciacion contaria dos veces el precio del vehiculo.
 *
 * Lo que no se reconoce (salarios, impuestos sobre la renta, permisos de la
 * empresa) no es del vehiculo y se deja fuera.
 */
export function classifyCostCategory(name: string): CategoryRole {
  const n = normalize(name);
  if (/seguro|insurance|geico|progressive|allstate|state farm/.test(n)) return 'insurance';
  if (/manten|repuest|reparac|taller|maintenance|repair|parts|llanta|neumatic|tire|aceite/.test(n))
    return 'maintenance';
  if (/combustible|gasolin|diesel|fuel|\bgas\b/.test(n)) return 'fuel';
  if (/peaje|toll|parqueo|parking|estacionam|registro|registration|placa|tablilla|dmv|inspecc/.test(n))
    return 'fees';
  if (/vehic|camioneta|carro|\bauto\b|truck|pago del carro|car payment|prestamo|financ|loan/.test(n))
    return 'financing';
  return null;
}

export interface CategorySpend {
  name: string;
  role: CategoryRole;
  total: number;
  thisYear: number;
}

export interface OwnershipLine {
  key: 'depreciation' | 'interest' | CostBucket;
  label: string;
  amount: number;
  note?: string;
}

export interface OwnershipCost {
  lines: OwnershipLine[];
  total: number;
  perMonth: number;
  perMile: number;
  /** Seguro, mantenimiento y demas de este año, sin la depreciacion ni las cuotas. */
  spentThisYear: number;
  /** De donde salen los gastos: categorias contadas y las que se dejan fuera a proposito. */
  counted: Array<{ name: string; bucket: CostBucket; total: number }>;
  excludedFinancing: string[];
  /** 'expenses' si el mantenimiento sale de los gastos; 'records' si del historial del taller. */
  maintenanceSource: 'expenses' | 'records' | 'none';
  /** False si la empresa tiene varios vehiculos y los gastos no se pueden repartir. */
  expensesAttributed: boolean;
}

export interface OwnershipInput {
  depreciation: number;
  interestPaid: number | null;
  categories: CategorySpend[];
  expensesAttributed: boolean;
  /** Costes del historial del taller, para cuando los gastos no dicen nada. */
  serviceRecordsCost: { total: number; thisYear: number };
  improvementsCost: { total: number; thisYear: number };
  monthsOwned: number;
  milesDriven: number;
}

/**
 * Lo que cuesta de verdad tener el vehiculo: lo que se ha perdido de valor
 * mas lo que se ha pagado por usarlo.
 *
 * El mantenimiento sale de UNA sola fuente. Si los gastos de la empresa lo
 * recogen, mandan ellos: ahi ya estan el motor, la montura y cada cambio de
 * aceite, y sumarles el historial del taller o las mejoras de capital los
 * contaria dos veces.
 */
export function ownershipCost(input: OwnershipInput): OwnershipCost {
  const sums: Record<CostBucket, { total: number; thisYear: number }> = {
    insurance: { total: 0, thisYear: 0 },
    maintenance: { total: 0, thisYear: 0 },
    fuel: { total: 0, thisYear: 0 },
    fees: { total: 0, thisYear: 0 },
  };
  const counted: OwnershipCost['counted'] = [];
  const excludedFinancing: string[] = [];

  if (input.expensesAttributed) {
    for (const c of input.categories) {
      if (c.role === 'financing') {
        excludedFinancing.push(c.name);
      } else if (c.role) {
        sums[c.role].total += c.total;
        sums[c.role].thisYear += c.thisYear;
        counted.push({ name: c.name, bucket: c.role, total: c.total });
      }
    }
  }

  let maintenanceSource: OwnershipCost['maintenanceSource'] = 'expenses';
  if (sums.maintenance.total <= 0) {
    const fallback = {
      total: input.serviceRecordsCost.total + input.improvementsCost.total,
      thisYear: input.serviceRecordsCost.thisYear + input.improvementsCost.thisYear,
    };
    sums.maintenance = fallback;
    maintenanceSource = fallback.total > 0 ? 'records' : 'none';
  }

  const lines: OwnershipLine[] = [
    { key: 'depreciation', label: 'Depreciación', amount: Math.max(0, input.depreciation) },
  ];
  if (input.interestPaid != null && input.interestPaid > 0) {
    lines.push({ key: 'interest', label: 'Intereses del préstamo', amount: input.interestPaid });
  }
  for (const bucket of ['insurance', 'maintenance', 'fuel', 'fees'] as const) {
    if (sums[bucket].total > 0) {
      lines.push({ key: bucket, label: COST_BUCKET_LABEL[bucket], amount: sums[bucket].total });
    }
  }

  const total = lines.reduce((s, l) => s + l.amount, 0);
  const spentThisYear =
    sums.insurance.thisYear + sums.maintenance.thisYear + sums.fuel.thisYear + sums.fees.thisYear;

  return {
    lines,
    total,
    perMonth: total / Math.max(1, input.monthsOwned),
    perMile: input.milesDriven > 0 ? total / input.milesDriven : 0,
    spentThisYear,
    counted: counted.sort((a, b) => b.total - a.total),
    excludedFinancing,
    maintenanceSource,
    expensesAttributed: input.expensesAttributed,
  };
}
