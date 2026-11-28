'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { AlertCircle, Check, ChevronDown, X } from 'lucide-react'
import { formatNumberInput, parseNumberInput } from '@/lib/number-input'
import { parseServiceTypes } from '@/lib/vehicle-maintenance'
import {
  SERVICE_LABEL,
  miles,
  serviceDay,
  type MaintenanceData,
  type ServiceRecordData,
  type ServiceTypeCode,
} from '@/components/vehicles/mileage-control-card'

/**
 * Registrar un servicio en menos de treinta segundos.
 *
 * Lo unico obligatorio es la lectura del odometro. La fecha viene puesta, el
 * tipo viene en "Cambio de aceite", y el taller y el aceite se copian de la
 * ultima visita: casi siempre se repiten. Todo lo demas es opcional y va
 * plegado.
 *
 * Los numeros se escriben como en español ("147.701", "186,48") y el
 * formulario repite lo que va a guardar, para que no vuelva a pasar que se
 * escribe una cosa y llega otra.
 */

export interface ServicePayload {
  assetId: string
  types: ServiceTypeCode[]
  odometer: number
  date: string
  cost?: number
  notes?: string
  vendor?: string
  oilType?: string
  photoUrl?: string
}

const ORDER: ServiceTypeCode[] = [
  'OIL_CHANGE',
  'OIL_FILTER',
  'AIR_FILTER',
  'TIRE_ROTATION',
  'BRAKES',
  'OTHER',
]

/** Hoy en hora local, como lo quiere un input de fecha. */
function today(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** El taller y el aceite de la ultima visita que los tenga. */
function lastDetails(v: MaintenanceData | undefined) {
  const records = v?.timeline.map((e) => e.record) ?? []
  return {
    vendor: records.find((r) => r.vendor)?.vendor ?? '',
    oilType: records.find((r) => r.oilType)?.oilType ?? '',
  }
}

const inputClass =
  'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-base focus:border-[#2CA01C] focus:outline-none focus:ring-1 focus:ring-[#2CA01C] sm:text-sm'

export function ServiceFormModal({
  vehicles,
  initialAssetId,
  initial,
  onCancel,
  onSubmit,
  onDelete,
}: Readonly<{
  vehicles: MaintenanceData[]
  initialAssetId: string
  /**
   * Un servicio ya guardado, para corregirlo: un odometro o una fecha mal
   * tecleados no tenian arreglo sin borrar el servicio y volver a crearlo.
   */
  initial?: ServiceRecordData
  onCancel: () => void
  /** Devuelve el error para mostrarlo dentro del formulario, o null si se guardo. */
  onSubmit: (payload: ServicePayload) => Promise<string | null>
  /** Solo al corregir. Quien la pasa pide la confirmacion. */
  onDelete?: () => void
}>) {
  const [assetId, setAssetId] = useState(initialAssetId)
  const vehicle = vehicles.find((v) => v.asset.id === assetId) ?? vehicles[0]

  const [types, setTypes] = useState<ServiceTypeCode[]>(() =>
    initial ? (parseServiceTypes(initial.type) as ServiceTypeCode[]) : ['OIL_CHANGE']
  )
  const [odometer, setOdometer] = useState(() =>
    initial ? formatNumberInput(initial.odometer, 'integer') : ''
  )
  const [date, setDate] = useState(() => (initial ? initial.date.slice(0, 10) : today()))
  const [cost, setCost] = useState(() =>
    initial?.cost != null ? formatNumberInput(initial.cost, 'amount') : ''
  )
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [vendor, setVendor] = useState(() => (initial ? initial.vendor ?? '' : lastDetails(vehicle).vendor))
  const [oilType, setOilType] = useState(() =>
    initial ? initial.oilType ?? '' : lastDetails(vehicle).oilType
  )
  const [photoUrl, setPhotoUrl] = useState(initial?.photoUrl ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel, saving])

  const changeVehicle = (id: string) => {
    setAssetId(id)
    const d = lastDetails(vehicles.find((v) => v.asset.id === id))
    setVendor(d.vendor)
    setOilType(d.oilType)
  }

  const toggle = (t: ServiceTypeCode) =>
    setTypes((cur) =>
      cur.includes(t) ? cur.filter((x) => x !== t) : ORDER.filter((x) => x === t || cur.includes(x))
    )

  const reading = parseNumberInput(odometer, 'integer')
  const amount = parseNumberInput(cost, 'amount')
  const oil = types.includes('OIL_CHANGE')

  // Los servicios de antes y de despues de la fecha elegida acotan la lectura,
  // igual que en el servidor: asi el error sale aqui y no tras pulsar Guardar.
  const bounds = useMemo(() => {
    let before: { odometer: number; date: string } | null = null
    let after: { odometer: number; date: string } | null = null
    for (const { record } of vehicle?.timeline ?? []) {
      // El propio servicio no acota su correccion.
      if (record.id === initial?.id) continue
      const d = record.date.slice(0, 10)
      if (d <= date) {
        if (!before || record.odometer > before.odometer) before = record
      } else if (!after || record.odometer < after.odometer) {
        after = record
      }
    }
    return { before, after }
  }, [vehicle, date, initial?.id])

  let odometerProblem: string | null = null
  if (odometer.trim() && reading == null) {
    odometerProblem = 'No es un número. Escribe lo que marca el odómetro, por ejemplo 147.701.'
  } else if (reading != null && bounds.before && reading < bounds.before.odometer) {
    odometerProblem = `Es menos que el servicio del ${serviceDay(bounds.before.date)} (${miles(bounds.before.odometer)}). ¿Falta algún dígito?`
  } else if (reading != null && bounds.after && reading > bounds.after.odometer) {
    odometerProblem = `Es más que el servicio posterior del ${serviceDay(bounds.after.date)} (${miles(bounds.after.odometer)}). Revisa la fecha.`
  }

  const costProblem =
    cost.trim() && (amount == null || amount < 0) ? 'No es un importe. Por ejemplo: 186,48' : null

  const canSave =
    !!vehicle && reading != null && !odometerProblem && !costProblem && types.length > 0 && !!date

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSave || saving || reading == null) return
    setSaving(true)
    setError(null)
    const err = await onSubmit({
      assetId: vehicle.asset.id,
      types,
      odometer: reading,
      date,
      cost: amount ?? undefined,
      notes: notes.trim() || undefined,
      vendor: vendor.trim() || undefined,
      oilType: oil ? oilType.trim() || undefined : undefined,
      photoUrl: photoUrl.trim() || undefined,
    })
    setSaving(false)
    if (err) setError(err)
  }

  const detailsSummary = [vendor.trim(), oil ? oilType.trim() : ''].filter(Boolean).join(' · ')

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-form-title"
    >
      <form
        onSubmit={submit}
        className="max-h-[95vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="service-form-title" className="text-lg font-bold text-[#0D2942]">
              {initial ? 'Corregir servicio' : 'Registrar servicio'}
            </h3>
            {(vehicles.length === 1 || initial) && vehicle && (
              <p className="text-sm text-gray-500">{vehicle.asset.name}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {vehicles.length > 1 && !initial && (
            <div>
              <label htmlFor="sf-vehicle" className="block text-sm font-medium text-gray-700">
                Vehículo
              </label>
              <select
                id="sf-vehicle"
                value={assetId}
                onChange={(e) => changeVehicle(e.target.value)}
                className={inputClass}
              >
                {vehicles.map((v) => (
                  <option key={v.asset.id} value={v.asset.id}>
                    {v.asset.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid items-start gap-4 sm:grid-cols-[1fr_auto]">
            <div>
              <label htmlFor="sf-odometer" className="block text-sm font-medium text-gray-700">
                Odómetro<span className="ml-0.5 text-red-500">*</span>
              </label>
              <input
                id="sf-odometer"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                placeholder={vehicle ? `Ej. ${Math.round(vehicle.asset.currentMileage).toLocaleString('es')}` : ''}
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
                aria-invalid={!!odometerProblem || undefined}
                aria-describedby="sf-odometer-help"
                className={`${inputClass} font-semibold ${odometerProblem ? 'border-red-400' : ''}`}
              />
              <p id="sf-odometer-help" className="mt-1 text-xs">
                <OdometerHelp
                  vehicle={vehicle}
                  reading={reading}
                  problem={odometerProblem}
                  oil={oil}
                />
              </p>
            </div>
            <div>
              <label htmlFor="sf-date" className="block text-sm font-medium text-gray-700">
                Fecha
              </label>
              <input
                id="sf-date"
                type="date"
                required
                max={today()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <fieldset>
            <legend className="text-sm font-medium text-gray-700">¿Qué se hizo?</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {ORDER.map((t) => {
                const on = types.includes(t)
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(t)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                      on
                        ? 'border-[#2CA01C] bg-green-50 text-green-800'
                        : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {on && <Check className="h-3.5 w-3.5" />}
                    {SERVICE_LABEL[t]}
                  </button>
                )
              })}
            </div>
            {types.length === 0 && (
              <p className="mt-1 text-xs text-red-600">Elige al menos uno.</p>
            )}
            {types.length > 0 && !oil && (
              <p className="mt-1 text-xs text-gray-500">
                Sin cambio de aceite, el contador del próximo cambio no se reinicia.
              </p>
            )}
          </fieldset>

          <div>
            <label htmlFor="sf-cost" className="block text-sm font-medium text-gray-700">
              Costo total ($)
            </label>
            <input
              id="sf-cost"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="Ej. 89,99"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              aria-invalid={!!costProblem || undefined}
              className={`${inputClass} ${costProblem ? 'border-red-400' : ''}`}
            />
            {costProblem && <p className="mt-1 text-xs text-red-600">{costProblem}</p>}
          </div>

          <div>
            <label htmlFor="sf-notes" className="block text-sm font-medium text-gray-700">
              Notas
            </label>
            <textarea
              id="sf-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputClass}
            />
          </div>

          <details
            className="group rounded-xl border border-gray-200"
            open={!!initial && !!(initial.cost != null || initial.notes || initial.photoUrl)}
          >
            <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm [&::-webkit-details-marker]:hidden">
              <span className="font-medium text-gray-700">Más detalles</span>
              <span className="min-w-0 flex-1 truncate text-gray-500">
                {detailsSummary ? `· ${detailsSummary}` : '· opcional'}
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-gray-400 transition group-open:rotate-180" />
            </summary>
            <div className="space-y-4 border-t border-gray-100 px-4 pb-4 pt-3">
              <div>
                <label htmlFor="sf-vendor" className="block text-sm font-medium text-gray-700">
                  Taller
                </label>
                <input
                  id="sf-vendor"
                  type="text"
                  placeholder="Jiffy Lube, dealer…"
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                  className={inputClass}
                />
              </div>
              {oil && (
                <div>
                  <label htmlFor="sf-oil" className="block text-sm font-medium text-gray-700">
                    Tipo de aceite
                  </label>
                  <input
                    id="sf-oil"
                    type="text"
                    placeholder="0W-20 sintético"
                    value={oilType}
                    onChange={(e) => setOilType(e.target.value)}
                    className={inputClass}
                  />
                </div>
              )}
              <div>
                <label htmlFor="sf-photo" className="block text-sm font-medium text-gray-700">
                  Enlace a la factura o foto
                </label>
                <input
                  id="sf-photo"
                  type="url"
                  placeholder="https://…"
                  value={photoUrl}
                  onChange={(e) => setPhotoUrl(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
          </details>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            disabled={saving}
            className="mt-5 text-sm font-medium text-red-600 hover:text-red-800 hover:underline disabled:opacity-50"
          >
            Borrar este servicio
          </button>
        )}

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm font-medium text-gray-700 transition hover:bg-gray-50 sm:flex-none"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!canSave || saving}
            className="flex-1 rounded-xl bg-[#2CA01C] px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-[#248016] disabled:cursor-not-allowed disabled:opacity-50 sm:ml-auto sm:flex-none"
          >
            {saving ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </div>
  )
}

/** Debajo del odometro: lo que se va a guardar, o por que no se puede. */
function OdometerHelp({
  vehicle,
  reading,
  problem,
  oil,
}: Readonly<{
  vehicle: MaintenanceData | undefined
  reading: number | null
  problem: string | null
  oil: boolean
}>) {
  if (problem) return <span className="text-red-600">{problem}</span>

  if (reading != null && vehicle) {
    const since = reading - vehicle.status.lastOdometer
    const { baseline } = vehicle
    // Mismo calculo que engineMilesAt en el servidor.
    const engine =
      baseline.source === 'improvement'
        ? Math.max(0, baseline.engineMiles) + Math.max(0, reading - baseline.odometer)
        : null
    return (
      <span className="text-green-700">
        Se guardará como <strong>{miles(reading)}</strong>
        {engine != null && <> · motor {miles(engine)}</>}
        {oil && since >= 0 && (
          <>
            {' '}
            · {miles(since)} desde {vehicle.status.isBaseline ? 'la salida del taller' : 'el último cambio'}
          </>
        )}
      </span>
    )
  }

  if (!vehicle) return null
  return (
    <span className="text-gray-500">
      Lo que marca el tablero. Última lectura: {miles(vehicle.asset.currentMileage)}
      {vehicle.asset.lastMileageUpdate
        ? ` (${new Date(vehicle.asset.lastMileageUpdate).toLocaleDateString('es')})`
        : ''}
      .
    </span>
  )
}
