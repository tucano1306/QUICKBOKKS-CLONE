/**
 * Control de millas y mantenimiento del vehiculo.
 *
 * Modulo puro: sin base de datos, sin fechas implicitas, sin formato. Todo
 * entra por parametro y sale calculado, para que se pueda probar entero.
 *
 * La idea central es que hay DOS escalas de millas y no se pueden mezclar:
 *
 *   - El ODOMETRO cuenta las millas del chasis. Es lo unico que se puede leer.
 *   - El MOTOR tiene las suyas. Un motor de reemplazo no empieza en cero.
 *
 * En esta camioneta el odometro marcaba 138.650 al salir del taller y el motor
 * instalado traia 15.000 millas propias. El aceite es del motor, pero la
 * lectura es del odometro, asi que hay que convertir entre las dos.
 */

/** Estandar de la casa cuando el vehiculo no define el suyo. */
export const DEFAULT_OIL_CHANGE_INTERVAL = 5000;

/** Punto donde se instalo el motor: ata las dos escalas de millas. */
export interface EngineBaseline {
  /** Odometro el dia de la instalacion. */
  odometer: number;
  /** Millas que ya traia el motor instalado. */
  engineMiles: number;
}

/**
 * Millas del motor para una lectura del odometro.
 *
 * Nunca por debajo de las millas con las que llego: una lectura anterior a la
 * instalacion no significa que el motor rejuveneciera.
 */
export function engineMilesAt(odometer: number, baseline: EngineBaseline): number {
  const driven = Math.max(0, odometer - baseline.odometer);
  return Math.max(0, baseline.engineMiles) + driven;
}

export interface ServiceRecord {
  id: string;
  date: Date;
  odometer: number;
  /**
   * Codigos de servicio separados por comas ("OIL_CHANGE,TIRE_ROTATION").
   * Vacio cuenta como cambio de aceite: antes no habia otro tipo.
   */
  type?: string | null;
  cost?: number | null;
  vendor?: string | null;
  oilType?: string | null;
  notes?: string | null;
  photoUrl?: string | null;
}

// ------------------------------------------------------- tipos de servicio

/**
 * Lo que se le puede hacer al vehiculo en una visita al taller.
 *
 * Una visita puede llevar varios (aceite y rotacion de neumaticos, por
 * ejemplo), y se guardan juntos en el mismo registro. Solo el cambio de aceite
 * reinicia el contador del intervalo: un filtro de aire no renueva el aceite.
 */
export const SERVICE_TYPES = [
  'OIL_CHANGE',
  'OIL_FILTER',
  'AIR_FILTER',
  'TIRE_ROTATION',
  'BRAKES',
  'OTHER',
] as const;

export type ServiceType = (typeof SERVICE_TYPES)[number];

export const SERVICE_TYPE_LABEL: Record<ServiceType, string> = {
  OIL_CHANGE: 'Cambio de aceite',
  OIL_FILTER: 'Filtro de aceite',
  AIR_FILTER: 'Filtro de aire',
  TIRE_ROTATION: 'Rotación de neumáticos',
  BRAKES: 'Frenos',
  OTHER: 'Otro',
};

/** Los tipos de un registro, en el orden canonico y sin repetir. */
export function parseServiceTypes(raw: string | null | undefined): ServiceType[] {
  if (raw == null || raw.trim() === '') return ['OIL_CHANGE'];
  const found = new Set(raw.split(',').map((t) => t.trim().toUpperCase()));
  const out = SERVICE_TYPES.filter((t) => found.has(t));
  return out.length > 0 ? out : ['OTHER'];
}

/**
 * Lo que llega del formulario, listo para guardar. Null si no trae ningun tipo
 * conocido: mejor rechazarlo que guardar un "Otro" que nadie eligio.
 */
export function serializeServiceTypes(input: unknown): string | null {
  let list: unknown[] = [];
  if (Array.isArray(input)) list = input;
  else if (typeof input === 'string') list = input.split(',');
  const found = new Set(
    list.filter((t): t is string => typeof t === 'string').map((t) => t.trim().toUpperCase())
  );
  const out = SERVICE_TYPES.filter((t) => found.has(t));
  return out.length > 0 ? out.join(',') : null;
}

export function isOilChange(record: Pick<ServiceRecord, 'type'>): boolean {
  return parseServiceTypes(record.type).includes('OIL_CHANGE');
}

export type ServiceLevel = 'ok' | 'soon' | 'due' | 'overdue';

export interface OilChangeStatus {
  intervalMiles: number;
  /** Odometro del ultimo cambio, o la linea base si no hay ninguno. */
  lastOdometer: number;
  lastDate: Date | null;
  /**
   * No hay ningun cambio registrado y se esta partiendo de la salida del
   * taller. La pantalla debe decirlo: es un supuesto, no un hecho registrado.
   */
  isBaseline: boolean;
  nextDueOdometer: number;
  milesSinceLast: number;
  /** Negativo cuando ya se paso. */
  milesRemaining: number;
  percentUsed: number;
  level: ServiceLevel;
  /** Millas del motor ahora y las que tendra en el proximo cambio. */
  engineMilesNow: number;
  engineMilesAtNextChange: number;
}

export interface OilChangeInput {
  records: ServiceRecord[];
  currentOdometer: number;
  baseline: EngineBaseline;
  intervalMiles?: number | null;
}

/**
 * Donde esta el vehiculo respecto al proximo cambio de aceite.
 *
 * Los umbrales van en porcentaje del intervalo y no en millas fijas, para que
 * sigan teniendo sentido si manana el intervalo pasa a 3.000 o a 7.500.
 */
export function oilChangeStatus(input: OilChangeInput): OilChangeStatus {
  const intervalMiles =
    input.intervalMiles && input.intervalMiles > 0
      ? input.intervalMiles
      : DEFAULT_OIL_CHANGE_INTERVAL;

  // Solo el aceite reinicia el contador. Y el ultimo por odometro, no por
  // fecha: un registro tardio de un cambio viejo no debe adelantar el contador.
  const sorted = input.records.filter(isOilChange).sort((a, b) => a.odometer - b.odometer);
  const last = sorted.length > 0 ? sorted[sorted.length - 1] : null;

  const lastOdometer = last ? last.odometer : input.baseline.odometer;
  const currentOdometer = Math.max(input.currentOdometer, lastOdometer);

  const milesSinceLast = Math.max(0, currentOdometer - lastOdometer);
  const nextDueOdometer = lastOdometer + intervalMiles;
  const milesRemaining = nextDueOdometer - currentOdometer;
  const percentUsed = (milesSinceLast / intervalMiles) * 100;

  return {
    intervalMiles,
    lastOdometer,
    lastDate: last ? last.date : null,
    isBaseline: last === null,
    nextDueOdometer,
    milesSinceLast,
    milesRemaining,
    percentUsed,
    level: levelFor(percentUsed),
    engineMilesNow: engineMilesAt(currentOdometer, input.baseline),
    engineMilesAtNextChange: engineMilesAt(nextDueOdometer, input.baseline),
  };
}

function levelFor(percentUsed: number): ServiceLevel {
  if (percentUsed > 100) return 'overdue';
  if (percentUsed >= 95) return 'due';
  if (percentUsed >= 80) return 'soon';
  return 'ok';
}

/** Un cambio junto al intervalo que de verdad se cumplio hasta el. */
export interface ServiceInterval {
  record: ServiceRecord;
  /** Millas desde el cambio anterior (o desde la linea base para el primero). */
  milesSincePrevious: number;
  /** Positivo si se estiro mas de la cuenta, negativo si se adelanto. */
  vsInterval: number;
  engineMiles: number;
}

/**
 * Historial en orden inverso, con el intervalo cumplido en cada cambio.
 *
 * Es lo que delata si el estandar de 5.000 se esta respetando de verdad o si
 * se esta estirando mes a mes sin darse cuenta.
 */
export function serviceHistory(
  records: ServiceRecord[],
  baseline: EngineBaseline,
  intervalMiles: number = DEFAULT_OIL_CHANGE_INTERVAL
): ServiceInterval[] {
  const sorted = records.filter(isOilChange).sort((a, b) => a.odometer - b.odometer);

  const out = sorted.map((record, i) => {
    const previous = i === 0 ? baseline.odometer : sorted[i - 1].odometer;
    const milesSincePrevious = Math.max(0, record.odometer - previous);
    return {
      record,
      milesSincePrevious,
      vsInterval: milesSincePrevious - intervalMiles,
      engineMiles: engineMilesAt(record.odometer, baseline),
    };
  });

  return out.reverse();
}

/** Una visita al taller tal como se pinta en el historial. */
export interface TimelineEntry {
  record: ServiceRecord;
  types: ServiceType[];
  /** Solo en los cambios de aceite: lo que se cumplio del intervalo. */
  oil: { milesSincePrevious: number; vsInterval: number } | null;
  engineMiles: number;
}

/**
 * Todas las visitas, la mas reciente primero.
 *
 * Por fecha y no por odometro: es lo que se lee como linea de tiempo. Los
 * cambios de aceite llevan ademas cuanto se cumplio del intervalo.
 */
export function serviceTimeline(
  records: ServiceRecord[],
  baseline: EngineBaseline,
  intervalMiles: number = DEFAULT_OIL_CHANGE_INTERVAL
): TimelineEntry[] {
  const oil = new Map(
    serviceHistory(records, baseline, intervalMiles).map((h) => [h.record.id, h])
  );

  return [...records]
    .sort((a, b) => b.date.getTime() - a.date.getTime() || b.odometer - a.odometer)
    .map((record) => {
      const h = oil.get(record.id);
      return {
        record,
        types: parseServiceTypes(record.type),
        oil: h ? { milesSincePrevious: h.milesSincePrevious, vsInterval: h.vsInterval } : null,
        engineMiles: engineMilesAt(record.odometer, baseline),
      };
    });
}

/** Lo que se ha gastado en el vehiculo, para el resumen del año. */
export interface ServiceStats {
  year: number;
  spentThisYear: number;
  servicesThisYear: number;
  oilChangesThisYear: number;
  /** Media de los cambios de aceite con coste, de siempre. Null si ninguno lo tiene. */
  averageOilChangeCost: number | null;
}

const costOf = (r: ServiceRecord) => (r.cost != null && r.cost > 0 ? r.cost : 0);

/**
 * Gasto y frecuencia del año en curso.
 *
 * El año va en UTC porque las fechas se guardan como dia sin hora (medianoche
 * UTC): en hora local, el servicio del 1 de enero caeria en el año anterior.
 */
export function serviceStats(records: ServiceRecord[], asOf: Date): ServiceStats {
  const year = asOf.getUTCFullYear();
  const thisYear = records.filter((r) => r.date.getUTCFullYear() === year);
  const oilWithCost = records.filter((r) => isOilChange(r) && costOf(r) > 0);

  return {
    year,
    spentThisYear: thisYear.reduce((sum, r) => sum + costOf(r), 0),
    servicesThisYear: thisYear.length,
    oilChangesThisYear: thisYear.filter(isOilChange).length,
    averageOilChangeCost:
      oilWithCost.length > 0
        ? oilWithCost.reduce((sum, r) => sum + costOf(r), 0) / oilWithCost.length
        : null,
  };
}

/** Media de millas entre cambios. Null si aun no hay ninguno. */
export function averageInterval(history: ServiceInterval[]): number | null {
  if (history.length === 0) return null;
  const total = history.reduce((sum, h) => sum + h.milesSincePrevious, 0);
  return total / history.length;
}

/**
 * Cuando toca el proximo, en dias y en fecha.
 *
 * Con un uso intenso el intervalo por millas se agota mucho antes que
 * cualquier recordatorio por meses, y eso conviene verlo.
 */
export interface DueProjection {
  days: number;
  date: Date;
}

export function projectDue(
  milesRemaining: number,
  milesPerYear: number,
  from: Date
): DueProjection | null {
  if (milesPerYear <= 0) return null;
  const days = (milesRemaining / milesPerYear) * 365;
  return {
    days,
    date: new Date(from.getTime() + days * 24 * 60 * 60 * 1000),
  };
}

/** Coste total y por milla de los servicios registrados. */
export interface ServiceCost {
  total: number;
  count: number;
  average: number;
  perMile: number;
}

export function serviceCost(records: ServiceRecord[], milesCovered: number): ServiceCost {
  const withCost = records.filter((r) => r.cost != null && r.cost > 0);
  const total = withCost.reduce((sum, r) => sum + (r.cost as number), 0);

  return {
    total,
    count: withCost.length,
    average: withCost.length > 0 ? total / withCost.length : 0,
    perMile: milesCovered > 0 ? total / milesCovered : 0,
  };
}

// ------------------------------------------------------------------ avisos

/** Millas antes del cambio a las que hay que avisar, si el vehiculo no define otro. */
export const DEFAULT_ALERT_MILES = 200;

export interface EstimatedOdometer {
  /** Lectura estimada para hoy. */
  odometer: number;
  /** La ultima lectura de verdad, sobre la que se proyecta. */
  knownOdometer: number;
  /** Dias transcurridos desde esa lectura. */
  daysSinceReading: number;
  /** Millas anadidas por la proyeccion. */
  projectedMiles: number;
  /**
   * La proyeccion aporta algo o es solo la lectura conocida.
   *
   * La pantalla y el correo tienen que decirlo: un numero estimado presentado
   * como leido es peor que no dar numero.
   */
  isEstimate: boolean;
}

/**
 * Odometro estimado para una fecha, a partir de la ultima lectura y el ritmo.
 *
 * Hace falta porque el odometro solo se conoce cuando alguien lo escribe, y con
 * un uso de 112 millas al dia la lectura envejece muy deprisa: esperar a la
 * siguiente actualizacion es esperar a que el aviso llegue tarde.
 */
export function estimateOdometer(
  knownOdometer: number,
  readingDate: Date,
  milesPerYear: number,
  asOf: Date
): EstimatedOdometer {
  const days = Math.max(0, (asOf.getTime() - readingDate.getTime()) / (24 * 60 * 60 * 1000));
  const perDay = Math.max(0, milesPerYear) / 365;
  const projectedMiles = days * perDay;

  return {
    odometer: knownOdometer + projectedMiles,
    knownOdometer,
    daysSinceReading: days,
    projectedMiles,
    isEstimate: projectedMiles >= 1,
  };
}

export interface AlertDecision {
  shouldAlert: boolean;
  level: 'warning' | 'danger';
  milesRemaining: number;
  /** Identifica el cambio concreto, para no repetir el aviso cada dia. */
  dedupeKey: string;
}

/**
 * Si toca avisar, y con que clave.
 *
 * La clave lleva el odometro del cambio previsto: se emite un aviso por cambio
 * y no uno por dia. Y distingue el aviso de proximidad del de vencido, porque
 * son dos momentos distintos que merecen dos avisos.
 */
export function alertDecision(
  assetId: string,
  status: Pick<OilChangeStatus, 'nextDueOdometer'>,
  milesRemaining: number,
  alertMiles: number = DEFAULT_ALERT_MILES
): AlertDecision {
  const threshold = alertMiles > 0 ? alertMiles : DEFAULT_ALERT_MILES;
  const overdue = milesRemaining < 0;
  const near = milesRemaining <= threshold;

  return {
    shouldAlert: near,
    level: overdue ? 'danger' : 'warning',
    milesRemaining,
    dedupeKey: `oil:${assetId}:${status.nextDueOdometer}:${overdue ? 'overdue' : 'near'}`,
  };
}

// -------------------------------------------------------------- validacion

/**
 * Ningun vehiculo de carretera llega aqui. Sirve de tope absoluto frente a un
 * dedazo con digitos de mas.
 */
export const MAX_PLAUSIBLE_ODOMETER = 2_000_000;

/**
 * Ritmo diario por encima del cual la lectura no es creible.
 *
 * Un dia entero de autopista sin parar son unas 1.200 millas. Se deja holgura
 * hasta 1.500 para no estorbar a nadie: el objetivo es cazar el digito de mas,
 * no discutir con quien conduce mucho.
 */
export const MAX_PLAUSIBLE_MILES_PER_DAY = 1500;

export interface OdometerCheck {
  ok: boolean;
  reason?: string;
}

/**
 * Comprueba que una lectura del odometro es creible antes de guardarla.
 *
 * Importa mas de lo que parece: el odometro no solo mueve el control de
 * millas, tambien alimenta la depreciacion por unidades de produccion. Una
 * lectura con un digito de mas hundiria el valor en libros del balance sin que
 * saltara ningun error.
 */
export function checkOdometerReading(input: {
  reading: number;
  /** La ultima lectura conocida, si la hay. */
  lastKnown?: number | null;
  /** Fecha de esa lectura. */
  lastKnownDate?: Date | null;
  /** Fecha de la lectura nueva. */
  readingDate: Date;
  /**
   * La lectura mas alta de los servicios anteriores o del mismo dia. Sin
   * fecha que comparar, la de todos.
   */
  highestServiceOdometer?: number | null;
  /**
   * El servicio posterior a la fecha de la lectura con el odometro mas bajo,
   * si lo hay. Un servicio apuntado tarde no puede marcar mas que el siguiente.
   */
  nextService?: { odometer: number; date: Date } | null;
}): OdometerCheck {
  const { reading } = input;

  if (!Number.isFinite(reading) || reading < 0) {
    return { ok: false, reason: 'La lectura del odómetro no es un número válido.' };
  }

  if (reading > MAX_PLAUSIBLE_ODOMETER) {
    return {
      ok: false,
      reason: `${Math.round(reading).toLocaleString('es')} millas no es una lectura posible. Revisa si sobra algún dígito.`,
    };
  }

  // El odometro no retrocede: una lectura por debajo de un servicio ya
  // registrado es imposible, no una correccion.
  // Se repite lo que llego porque el fallo tipico es que el numero no llego
  // como se tecleo: "147.701" leido como 147,701.
  if (input.highestServiceOdometer != null && reading < input.highestServiceOdometer) {
    return {
      ok: false,
      reason: `Llegó ${Math.round(reading).toLocaleString('es')} mi, pero ya hay un servicio registrado con el odómetro en ${Math.round(input.highestServiceOdometer).toLocaleString('es')} mi y el odómetro no retrocede. Revisa que no falte ningún dígito.`,
    };
  }

  if (input.nextService && reading > input.nextService.odometer) {
    return {
      ok: false,
      reason: `El servicio del ${input.nextService.date.toLocaleDateString('es', { timeZone: 'UTC' })} ya marcaba ${Math.round(input.nextService.odometer).toLocaleString('es')} mi; uno anterior no puede marcar más. Revisa la fecha o la lectura.`,
    };
  }

  // Salto imposible desde la ultima lectura conocida.
  if (input.lastKnown != null && input.lastKnownDate) {
    const days = Math.max(
      1 / 24,
      (input.readingDate.getTime() - input.lastKnownDate.getTime()) / (24 * 60 * 60 * 1000)
    );
    const jump = reading - input.lastKnown;
    if (jump > 0 && jump / days > MAX_PLAUSIBLE_MILES_PER_DAY) {
      return {
        ok: false,
        reason: `Serían ${Math.round(jump).toLocaleString('es')} millas en ${days < 1 ? 'menos de un día' : `${Math.round(days)} días`}, que no es posible. La última lectura fue ${Math.round(input.lastKnown).toLocaleString('es')} mi; revisa si sobra algún dígito.`,
      };
    }
  }

  return { ok: true };
}
