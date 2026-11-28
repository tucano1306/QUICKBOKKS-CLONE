'use client'

import {
  AlertOctagon,
  AlertTriangle,
  Car,
  CheckCircle2,
  Clock,
  Gauge,
  History,
  Plus,
  Settings2,
  Pencil,
  Trash2,
  Wrench,
} from 'lucide-react'

/**
 * Control de millas de un vehiculo.
 *
 * Se tiene que entender en cinco segundos: cuantas millas lleva, cuando toca
 * el proximo cambio de aceite y si va bien, justo o tarde. Eso va arriba y en
 * grande. Justo debajo, el motor de reemplazo cuando lo hay, porque el aceite
 * se cuenta en millas del motor. Luego, lo gastado y el historial por años.
 *
 * El componente no calcula millas. Todo llega resuelto de
 * /api/accounting/vehicle-maintenance.
 */

export type ServiceTypeCode =
  | 'OIL_CHANGE'
  | 'OIL_FILTER'
  | 'AIR_FILTER'
  | 'TIRE_ROTATION'
  | 'BRAKES'
  | 'OTHER'

export interface ServiceRecordData {
  id: string
  date: string
  odometer: number
  type?: string | null
  cost: number | null
  vendor: string | null
  oilType: string | null
  notes: string | null
  photoUrl: string | null
}

export interface MaintenanceData {
  asset: {
    id: string
    name: string
    assetNumber: string
    vin: string | null
    currentMileage: number
    lastMileageUpdate: string | null
  }
  baseline: {
    odometer: number
    engineMiles: number
    source: 'improvement' | 'purchase'
    label: string
    date: string | null
  }
  status: {
    intervalMiles: number
    lastOdometer: number
    lastDate: string | null
    isBaseline: boolean
    nextDueOdometer: number
    milesSinceLast: number
    milesRemaining: number
    percentUsed: number
    level: 'ok' | 'soon' | 'due' | 'overdue'
    engineMilesNow: number
    engineMilesAtNextChange: number
  }
  history: Array<{
    record: ServiceRecordData
    milesSincePrevious: number
    vsInterval: number
    engineMiles: number
  }>
  timeline: Array<{
    record: ServiceRecordData
    types: ServiceTypeCode[]
    oil: { milesSincePrevious: number; vsInterval: number } | null
    engineMiles: number
  }>
  averageIntervalMiles: number | null
  projection: { days: number; date: string } | null
  milesPerYear: number
  cost: { total: number; count: number; average: number; perMile: number }
  stats: {
    year: number
    spentThisYear: number
    servicesThisYear: number
    oilChangesThisYear: number
    averageOilChangeCost: number | null
  }
  estimate: {
    odometer: number
    knownOdometer: number
    daysSinceReading: number
    projectedMiles: number
    isEstimate: boolean
  } | null
}

export const SERVICE_LABEL: Record<ServiceTypeCode, string> = {
  OIL_CHANGE: 'Cambio de aceite',
  OIL_FILTER: 'Filtro de aceite',
  AIR_FILTER: 'Filtro de aire',
  TIRE_ROTATION: 'Rotación de neumáticos',
  BRAKES: 'Frenos',
  OTHER: 'Otro',
}

// Con agrupacion siempre: en 'es' los numeros de cuatro cifras salen sin punto
// ("1135") y se leian peor que los de cinco ("145.822") justo al lado.
const milesFormat = new Intl.NumberFormat('es', {
  maximumFractionDigits: 0,
  useGrouping: 'always',
} as Intl.NumberFormatOptions)
export const miles = (n: number) => `${milesFormat.format(Math.round(n))} mi`
export const money = (n: number) =>
  `$${n.toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
/** Fecha de un servicio: se guarda como dia sin hora (medianoche UTC). */
export const serviceDay = (iso: string) => new Date(iso).toLocaleDateString('es', { timeZone: 'UTC' })
const longDay = (iso: string) =>
  new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', timeZone: 'UTC' })
/** Fecha de un instante (la ultima lectura, una proyeccion): en hora local. */
const day = (iso: string) => new Date(iso).toLocaleDateString('es')

/** A partir de cuantos dias la lectura se da por vieja y se avisa. */
const STALE_DAYS = 3

/**
 * Los cuatro niveles del calculo se pintan como tres: al conductor le basta
 * con saber si va bien, si se acerca o si ya se paso.
 */
type Light = 'green' | 'amber' | 'red'
const lightOf = (level: MaintenanceData['status']['level']): Light =>
  level === 'overdue' ? 'red' : level === 'ok' ? 'green' : 'amber'
const RANK: Record<Light, number> = { green: 0, amber: 1, red: 2 }

/** Mismos umbrales que el calculo (80%, 95%, 100%), sobre un porcentaje cualquiera. */
const lightForPercent = (pct: number): Light => (pct > 100 ? 'red' : pct >= 80 ? 'amber' : 'green')

/**
 * Lo que se le dice al conductor: la lectura, o la estimacion si la lectura es
 * vieja y la estimacion es peor.
 *
 * Con una lectura de hace tres semanas, el semaforo en verde mientras el
 * aviso por correo dice que el cambio ya paso era una contradiccion. Cuando
 * manda la estimacion, se dice que es estimada.
 */
function verdict({ status, estimate }: MaintenanceData) {
  const stale =
    !!estimate?.isEstimate && estimate.daysSinceReading >= STALE_DAYS ? estimate : null
  const read = lightOf(status.level)

  if (stale) {
    const pct = ((stale.odometer - status.lastOdometer) / status.intervalMiles) * 100
    const est = lightForPercent(pct)
    if (RANK[est] > RANK[read]) {
      return {
        light: est,
        estimated: true,
        remaining: status.nextDueOdometer - stale.odometer,
        percent: pct,
      }
    }
  }
  return {
    light: read,
    estimated: false,
    remaining: status.milesRemaining,
    percent: status.percentUsed,
  }
}

const LIGHT = {
  green: {
    label: 'Al día',
    estimatedLabel: 'Al día',
    Icon: CheckCircle2,
    pill: 'bg-green-100 text-green-800 ring-green-200',
    card: 'border-green-200 bg-gradient-to-br from-green-50 to-white',
    bar: 'bg-[#2CA01C]',
    text: 'text-green-800',
  },
  amber: {
    label: 'Servicio próximo',
    estimatedLabel: 'Probablemente próximo',
    Icon: AlertTriangle,
    pill: 'bg-amber-100 text-amber-800 ring-amber-200',
    card: 'border-amber-200 bg-gradient-to-br from-amber-50 to-white',
    bar: 'bg-amber-500',
    text: 'text-amber-800',
  },
  red: {
    label: 'Servicio vencido',
    estimatedLabel: 'Probablemente vencido',
    Icon: AlertOctagon,
    pill: 'bg-red-100 text-red-800 ring-red-200',
    card: 'border-red-200 bg-gradient-to-br from-red-50 to-white',
    bar: 'bg-red-600',
    text: 'text-red-800',
  },
} as const

export function MileageControlCard({
  data,
  onAddService,
  onEditInterval,
  onUpdateMileage,
  onDeleteRecord,
  onEditRecord,
}: Readonly<{
  data: MaintenanceData
  onAddService?: () => void
  onEditInterval?: () => void
  onUpdateMileage?: () => void
  onDeleteRecord?: (id: string) => void
  /** Corregir un servicio ya registrado. */
  onEditRecord?: (id: string) => void
}>) {
  const { asset, status, stats } = data
  const v = verdict(data)
  const light = LIGHT[v.light]

  return (
    <div className="space-y-5">
      {/* Lo que se viene a mirar */}
      <section
        className={`rounded-2xl border p-5 shadow-sm sm:p-7 ${light.card}`}
        aria-label={`Estado de ${asset.name}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="rounded-xl bg-white p-2.5 shadow-sm ring-1 ring-gray-100">
              <Car className="h-6 w-6 text-[#0D2942]" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-xl font-bold text-[#0D2942] sm:text-2xl">
                {asset.name}
              </h2>
              {asset.vin && <p className="truncate text-xs text-gray-500">VIN {asset.vin}</p>}
              {data.baseline.source === 'improvement' && (
                <p className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800">
                  <Wrench className="h-3 w-3" />
                  Motor de reemplazo · lleva {miles(status.engineMilesNow)}
                </p>
              )}
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ring-1 ${light.pill}`}
          >
            <light.Icon className="h-4 w-4" />
            {v.estimated ? light.estimatedLabel : light.label}
          </span>
        </div>

        {/* En el movil "Faltan" va primero y a lo ancho: es la respuesta. */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <BigNumber
            label="Odómetro"
            value={miles(asset.currentMileage)}
            note={
              asset.lastMileageUpdate
                ? `leído el ${day(asset.lastMileageUpdate)}`
                : 'sin fecha de lectura'
            }
          />
          <BigNumber
            label="Próximo cambio de aceite"
            value={miles(status.nextDueOdometer)}
            note={nextNote(data)}
          />
          {v.estimated ? (
            <BigNumber
              label={v.remaining < 0 ? 'Vencido por (estimado)' : 'Faltan (estimado)'}
              value={`~${miles(Math.abs(v.remaining))}`}
              note={`con la lectura del ${day(asset.lastMileageUpdate as string)} ${
                status.milesRemaining >= 0 ? 'faltaban' : 'ya pasaba por'
              } ${miles(Math.abs(status.milesRemaining))}`}
              tone={light.text}
              hero
            />
          ) : (
            <BigNumber
              label={status.milesRemaining >= 0 ? 'Faltan' : 'Vencido por'}
              value={miles(Math.abs(status.milesRemaining))}
              note={dueNote(data)}
              tone={light.text}
              hero
            />
          )}
        </div>

        <ProgressBar data={data} barClass={light.bar} estimatedPercent={v.estimated ? v.percent : null} />

        <StaleReading data={data} onUpdateMileage={onUpdateMileage} />

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          {onAddService && (
            <button
              type="button"
              onClick={onAddService}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2CA01C] px-5 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-[#248016]"
            >
              <Plus className="h-5 w-5" />
              Registrar servicio
            </button>
          )}
          {onUpdateMileage && (
            <button
              type="button"
              onClick={onUpdateMileage}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
            >
              <Gauge className="h-4 w-4" />
              Actualizar odómetro
            </button>
          )}
        </div>
      </section>

      <EngineDetails data={data} />

      {/* Lo que se ha gastado */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Estadísticas">
        <Tile
          label={`Gasto en ${stats.year}`}
          value={money(stats.spentThisYear)}
          note={`${stats.servicesThisYear} ${stats.servicesThisYear === 1 ? 'servicio' : 'servicios'}`}
        />
        <Tile
          label={`Cambios de aceite en ${stats.year}`}
          value={String(stats.oilChangesThisYear)}
          note={
            status.lastDate ? `el último, el ${serviceDay(status.lastDate)}` : 'aún sin registrar'
          }
        />
        <Tile
          label="Costo promedio por cambio"
          value={stats.averageOilChangeCost != null ? money(stats.averageOilChangeCost) : '—'}
          note={stats.averageOilChangeCost != null ? 'de los cambios con costo' : 'sin costos aún'}
        />
        <Tile
          label="Cambio de aceite"
          value={`cada ${miles(status.intervalMiles)}`}
          note="el intervalo que usa el aviso"
          action={onEditInterval && { label: 'Cambiar', onClick: onEditInterval }}
        />
      </section>

      <Timeline data={data} onDeleteRecord={onDeleteRecord} onEditRecord={onEditRecord} />
    </div>
  )
}

/** Dias desde hoy hasta la fecha proyectada; negativo si ya paso. */
const daysUntil = (iso: string) => Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000)

/** La fecha sugerida del proximo cambio. */
function nextNote({ projection, status }: MaintenanceData): string {
  if (!projection) return `cada ${miles(status.intervalMiles)}`
  return daysUntil(projection.date) < 0
    ? `a tu ritmo tocaba el ${day(projection.date)}`
    : `fecha sugerida: ${day(projection.date)}`
}

/** La frase bajo "Faltan": cuanto tiempo es eso, o desde cuando se debe. */
function dueNote({ projection, status }: MaintenanceData): string {
  if (!projection) return status.milesRemaining >= 0 ? 'millas por recorrer' : 'millas de más'
  const days = daysUntil(projection.date)
  if (status.milesRemaining < 0) {
    return days < 0 ? `debió hacerse hace unos ${-days} días` : 'debió hacerse ya'
  }
  if (days <= 0) return 'a tu ritmo, ya toca'
  return `a tu ritmo, unos ${days} ${days === 1 ? 'día' : 'días'}`
}

/**
 * Del ultimo cambio al proximo, con la lectura actual marcada. Responde de un
 * vistazo a "cuanto llevo" sin tener que restar.
 */
function ProgressBar({
  data,
  barClass,
  estimatedPercent,
}: Readonly<{ data: MaintenanceData; barClass: string; estimatedPercent: number | null }>) {
  const { status, baseline } = data
  const shown = Math.max(0, Math.min(100, status.percentUsed))
  const ghost = estimatedPercent == null ? null : Math.max(shown, Math.min(100, estimatedPercent))

  return (
    <div className="mt-6">
      <div
        className="relative h-3 overflow-hidden rounded-full bg-white ring-1 ring-gray-200"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(status.percentUsed)}
        aria-label="Intervalo de aceite consumido"
      >
        {/* Lo estimado desde la ultima lectura, rayado: no es una lectura. */}
        {ghost != null && (
          <div
            className={`absolute inset-y-0 left-0 rounded-full ${barClass} opacity-30`}
            style={{
              width: `${ghost}%`,
              backgroundImage:
                'repeating-linear-gradient(45deg, rgba(255,255,255,.7) 0 4px, transparent 4px 8px)',
            }}
            aria-hidden="true"
          />
        )}
        <div
          className={`relative h-full rounded-full ${barClass} transition-[width] duration-500`}
          style={{ width: `${shown}%` }}
        />
      </div>
      <div className="mt-2 flex justify-between gap-3 text-xs text-gray-600">
        <span>
          {status.isBaseline ? (
            <>Salida del taller · {miles(baseline.odometer)}</>
          ) : (
            <>
              Último cambio · {miles(status.lastOdometer)}
              {status.lastDate ? ` · ${serviceDay(status.lastDate)}` : ''}
            </>
          )}
        </span>
        <span className="text-right font-medium text-gray-700">
          {miles(status.milesSinceLast)} recorridas de {miles(status.intervalMiles)}
        </span>
      </div>
    </div>
  )
}

/**
 * La lectura envejece rapido: a mas de cien millas al dia, tres semanas sin
 * actualizarla son dos mil millas que la pantalla no ve. Se dice, con la
 * estimacion marcada como tal, y se ofrece corregirla.
 */
function StaleReading({
  data,
  onUpdateMileage,
}: Readonly<{ data: MaintenanceData; onUpdateMileage?: () => void }>) {
  const { estimate, status } = data
  if (!estimate?.isEstimate || estimate.daysSinceReading < STALE_DAYS) return null

  const days = Math.floor(estimate.daysSinceReading)
  const remaining = status.nextDueOdometer - estimate.odometer
  const consequence =
    remaining < 0
      ? `Si es así, el cambio ya se habría pasado por unas ${miles(-remaining)}.`
      : remaining < status.milesRemaining
        ? `Si es así, faltarían unas ${miles(remaining)} para el cambio.`
        : ''

  return (
    // En el movil el boton va debajo: al lado, el texto quedaba en una columna
    // de una palabra por linea.
    <div className="mt-4 flex flex-col items-start gap-2 rounded-xl bg-white/80 p-3 text-sm text-gray-700 ring-1 ring-amber-200 sm:flex-row sm:items-center sm:gap-3">
      <p className="min-w-0 flex-1">
        <Clock className="mr-1.5 inline h-4 w-4 -translate-y-px text-amber-600" />
        La lectura es de hace <strong>{days} días</strong>. A tu ritmo, hoy el odómetro rondaría{' '}
        <strong>~{miles(estimate.odometer)}</strong>. {consequence}
      </p>
      {onUpdateMileage && (
        <button
          type="button"
          onClick={onUpdateMileage}
          className="rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-200"
        >
          Poner la lectura de hoy
        </button>
      )}
    </div>
  )
}

/** Historial agrupado por años, como una linea de tiempo. */
function Timeline({
  data,
  onDeleteRecord,
  onEditRecord,
}: Readonly<{
  data: MaintenanceData
  onDeleteRecord?: (id: string) => void
  onEditRecord?: (id: string) => void
}>) {
  const { timeline, baseline } = data
  const replaced = baseline.source === 'improvement'
  const years = new Map<number, MaintenanceData['timeline']>()
  for (const entry of timeline) {
    const y = new Date(entry.record.date).getUTCFullYear()
    years.set(y, [...(years.get(y) ?? []), entry])
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <History className="h-5 w-5 text-[#0077C5]" />
        <h3 className="font-semibold text-[#0D2942]">Historial de servicios</h3>
        {timeline.length > 0 && (
          <span className="ml-auto rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600">
            {timeline.length}
          </span>
        )}
      </div>

      {timeline.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-8 text-center">
          <Wrench className="mx-auto h-8 w-8 text-gray-400" />
          <p className="mt-2 text-sm font-medium text-[#0D2942]">Aún no hay servicios</p>
          <p className="mt-1 text-sm text-gray-600">
            El control cuenta desde la salida del taller, con el odómetro en{' '}
            {miles(baseline.odometer)}. Registra el primero cuando lo hagas.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {[...years.entries()].map(([year, entries]) => (
            <div key={year}>
              <p className="mb-2 text-sm font-bold text-[#0D2942]">{year}</p>
              <ol className="relative space-y-3 border-l-2 border-gray-200 pl-5">
                {entries.map((e) => (
                  <li key={e.record.id} className="relative">
                    <span
                      className="absolute -left-[27px] top-3 h-3 w-3 rounded-full bg-[#2CA01C] ring-4 ring-white"
                      aria-hidden="true"
                    />
                    <div className="flex flex-wrap items-start gap-3 rounded-xl bg-gray-50 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-gray-500">
                          {longDay(e.record.date)} · {miles(e.record.odometer)}
                          {replaced && (
                            <span className="text-blue-700"> · motor {miles(e.engineMiles)}</span>
                          )}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-[#0D2942]">
                          {e.types.map((t) => SERVICE_LABEL[t]).join(' · ')}
                        </p>
                        {(e.record.vendor || e.record.oilType) && (
                          <p className="mt-0.5 text-xs text-gray-600">
                            {[e.record.vendor, e.record.oilType].filter(Boolean).join(' · ')}
                          </p>
                        )}
                        {e.oil && (
                          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-600">
                            {miles(e.oil.milesSincePrevious)} desde el cambio anterior
                            <IntervalBadge vsInterval={e.oil.vsInterval} />
                          </p>
                        )}
                        {e.record.notes && (
                          <p className="mt-1 text-xs italic text-gray-500">{e.record.notes}</p>
                        )}
                        {e.record.photoUrl && /^https?:\/\//i.test(e.record.photoUrl) && (
                          <a
                            href={e.record.photoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-block text-xs font-medium text-[#0077C5] hover:underline"
                          >
                            Ver factura o foto
                          </a>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        {e.record.cost != null && (
                          <span className="text-sm font-bold text-[#0D2942]">
                            {money(e.record.cost)}
                          </span>
                        )}
                        {onEditRecord && (
                          <button
                            type="button"
                            onClick={() => onEditRecord(e.record.id)}
                            aria-label="Corregir este servicio"
                            className="rounded p-1.5 text-gray-400 transition hover:bg-blue-50 hover:text-[#0077C5]"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        {onDeleteRecord && (
                          <button
                            type="button"
                            onClick={() => onDeleteRecord(e.record.id)}
                            aria-label="Borrar este servicio"
                            className="rounded p-1.5 text-gray-400 transition hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/**
 * El motor de reemplazo, a la vista.
 *
 * El aceite es del motor y la lectura, del odometro: con un motor de segunda
 * mano las dos cuentas van separadas, y el conductor necesita ver las dos.
 * Estuvo plegado al final de la pagina y no se encontraba.
 */
function EngineDetails({ data }: Readonly<{ data: MaintenanceData }>) {
  const { asset, baseline, status } = data
  if (baseline.source !== 'improvement') return null

  const gap = baseline.odometer - baseline.engineMiles
  const withThisEngine = Math.max(0, status.engineMilesNow - baseline.engineMiles)
  const overdue = status.milesRemaining < 0

  return (
    <section
      className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm"
      aria-label="Motor de reemplazo"
    >
      <div className="flex items-start gap-2">
        <Wrench className="mt-0.5 h-5 w-5 shrink-0 text-[#0077C5]" />
        <div className="min-w-0">
          <h3 className="font-semibold text-[#0D2942]">Motor de reemplazo</h3>
          {baseline.label && baseline.label.toLowerCase() !== 'motor de reemplazo' && (
            <p className="text-sm text-gray-500">{baseline.label}</p>
          )}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <EngineStat
          label="Millas del motor"
          value={miles(status.engineMilesNow)}
          note={`traía ${miles(baseline.engineMiles)} al instalarse`}
          highlight
        />
        <EngineStat
          label={overdue ? 'Debió cambiarse con' : 'Motor en el próximo cambio'}
          value={miles(status.engineMilesAtNextChange)}
          note={
            overdue
              ? `millas del motor · hace ${miles(Math.abs(status.milesRemaining))}`
              : `con el odómetro en ${miles(status.nextDueOdometer)}`
          }
        />
        <EngineStat
          label="Recorridas con este motor"
          value={miles(withThisEngine)}
          note={`odómetro ${miles(baseline.odometer)} → ${miles(asset.currentMileage)}`}
        />
        <EngineStat
          label="Instalado"
          value={baseline.date ? serviceDay(baseline.date) : '—'}
          note={`con el odómetro en ${miles(baseline.odometer)}`}
        />
      </div>

      <p className="mt-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">
        El odómetro marca las millas del chasis y el motor, las suyas. El motor instalado
        {baseline.date ? ` el ${serviceDay(baseline.date)}` : ''} traía{' '}
        <strong>{miles(baseline.engineMiles)}</strong> con el odómetro en{' '}
        {miles(baseline.odometer)}, así que las dos cuentas van separadas por{' '}
        <strong>{miles(gap)}</strong>. Apunta siempre <strong>lo que marca el odómetro</strong>:
        las millas del motor se calculan solas.
      </p>
    </section>
  )
}

function EngineStat({
  label,
  value,
  note,
  highlight,
}: Readonly<{ label: string; value: string; note?: string; highlight?: boolean }>) {
  return (
    <div
      className={`min-w-0 rounded-xl p-3 ring-1 ${
        highlight ? 'bg-blue-50 ring-blue-100' : 'bg-gray-50 ring-gray-100'
      }`}
    >
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-xl font-bold text-[#0D2942]">{value}</p>
      {note && <p className="mt-0.5 text-xs text-gray-500">{note}</p>}
    </div>
  )
}

/** Cuanto se estiro o se adelanto un cambio frente al intervalo. */
function IntervalBadge({ vsInterval }: Readonly<{ vsInterval: number }>) {
  if (Math.abs(vsInterval) < 250) {
    return (
      <span className="rounded-full bg-green-100 px-2 py-0.5 font-medium text-green-800">
        a tiempo
      </span>
    )
  }
  if (vsInterval > 0) {
    return (
      <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800">
        {miles(vsInterval)} tarde
      </span>
    )
  }
  return (
    <span className="rounded-full bg-blue-100 px-2 py-0.5 font-medium text-blue-800">
      {miles(Math.abs(vsInterval))} antes
    </span>
  )
}

function BigNumber({
  label,
  value,
  note,
  tone,
  hero,
}: Readonly<{ label: string; value: string; note?: string; tone?: string; hero?: boolean }>) {
  return (
    <div
      className={`min-w-0 rounded-xl bg-white/80 p-3 ring-1 ring-gray-100 sm:p-4 ${
        hero ? 'order-first col-span-2 sm:order-none sm:col-span-1' : ''
      }`}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p
        className={`mt-1 font-bold sm:text-3xl ${hero ? 'text-3xl' : 'text-xl'} ${tone ?? 'text-[#0D2942]'}`}
      >
        {value}
      </p>
      {note && <p className="mt-0.5 text-xs text-gray-500">{note}</p>}
    </div>
  )
}

function Tile({
  label,
  value,
  note,
  action,
}: Readonly<{
  label: string
  value: string
  note?: string
  action?: { label: string; onClick: () => void } | false
}>) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0077C5] transition hover:underline"
          >
            <Settings2 className="h-3 w-3" />
            {action.label}
          </button>
        )}
      </div>
      <p className="mt-1 text-xl font-bold text-[#0D2942]">{value}</p>
      {note && <p className="mt-0.5 text-xs text-gray-500">{note}</p>}
    </div>
  )
}
