'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { AlertCircle, Check, ExternalLink, X } from 'lucide-react'
import { formatNumberInput, parseNumberInput } from '@/lib/number-input'

/**
 * Actualizar el valor del vehiculo.
 *
 * Lo unico que hay que escribir es el valor. La fuente viene marcada, el
 * odometro trae la ultima lectura y la fecha es hoy. Se repite debajo lo que
 * supone frente al precio de compra, para ver de inmediato si el numero tiene
 * sentido antes de guardarlo.
 */

export interface ValuationPayload {
  source: string
  value: number
  mileage: number
  date: string
  notes?: string
}

const SOURCES = [
  { label: 'Kelley Blue Book', url: 'https://www.kbb.com/whats-my-car-worth/' },
  { label: 'Edmunds', url: 'https://www.edmunds.com/appraisal/' },
  { label: 'Carvana', url: 'https://www.carvana.com/sell-my-car' },
  { label: 'CarMax', url: 'https://www.carmax.com/sell-my-car' },
  { label: 'Manual', url: null },
] as const

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`

const inputClass =
  'mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-base focus:border-[#2CA01C] focus:outline-none focus:ring-1 focus:ring-[#2CA01C] sm:text-sm'

const isListed = (source: string) => SOURCES.some((s) => s.label === source)

export function ValuationFormModal({
  vehicleName,
  purchasePrice,
  currentMileage,
  initial,
  onCancel,
  onSubmit,
  onDelete,
}: Readonly<{
  vehicleName: string
  purchasePrice: number
  currentMileage: number
  /** Una tasacion ya guardada, para corregirla. Sin ella el formulario es para una nueva. */
  initial?: ValuationPayload
  onCancel: () => void
  /** Devuelve el error para mostrarlo dentro, o null si se guardo. */
  onSubmit: (payload: ValuationPayload) => Promise<string | null>
  /** Solo al corregir. Quien la pasa pide la confirmacion. */
  onDelete?: () => void
}>) {
  const [source, setSource] = useState<string>(() =>
    initial ? (isListed(initial.source) ? initial.source : 'Manual') : 'Kelley Blue Book'
  )
  const [value, setValue] = useState(() => (initial ? formatNumberInput(initial.value, 'amount') : ''))
  const [mileage, setMileage] = useState(() =>
    formatNumberInput(initial ? initial.mileage : currentMileage, 'integer')
  )
  const [date, setDate] = useState(() => (initial ? initial.date.slice(0, 10) : today()))
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel, saving])

  const amount = parseNumberInput(value, 'amount')
  const reading = parseNumberInput(mileage, 'integer')

  const valueProblem =
    value.trim() && (amount == null || amount <= 0) ? 'No es un importe. Por ejemplo: 41.500' : null
  const mileageProblem =
    mileage.trim() && (reading == null || reading < 0) ? 'No es un número. Por ejemplo: 147.701' : null

  const canSave = amount != null && amount > 0 && reading != null && !valueProblem && !mileageProblem && !!date
  const link = SOURCES.find((s) => s.label === source)?.url ?? null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSave || saving || amount == null || reading == null) return
    setSaving(true)
    setError(null)
    const err = await onSubmit({
      // Una fuente escrita a mano al registrarla ("Oferta del dealer") se
      // conserva: la ficha "Lo escribo yo" no la renombra.
      source:
        source === 'Manual'
          ? initial && !isListed(initial.source) ? initial.source : 'Valor manual'
          : source,
      value: amount,
      mileage: reading,
      date,
      notes: notes.trim() || undefined,
    })
    setSaving(false)
    if (err) setError(err)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="valuation-form-title"
    >
      <form
        onSubmit={submit}
        className="max-h-[95vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="valuation-form-title" className="text-lg font-bold text-[#0D2942]">
              {initial ? 'Corregir tasación' : 'Actualizar valor'}
            </h3>
            <p className="text-sm text-gray-500">{vehicleName}</p>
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
          <fieldset>
            <legend className="text-sm font-medium text-gray-700">¿De dónde sale el valor?</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {SOURCES.map((s) => {
                const on = source === s.label
                return (
                  <button
                    key={s.label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSource(s.label)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                      on
                        ? 'border-[#2CA01C] bg-green-50 text-green-800'
                        : 'border-gray-300 bg-white text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {on && <Check className="h-3.5 w-3.5" />}
                    {s.label === 'Manual' ? 'Lo escribo yo' : s.label}
                  </button>
                )
              })}
            </div>
            {link && (
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#0077C5] hover:underline"
              >
                Consultar en {source}
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </fieldset>

          <div>
            <label htmlFor="vf-value" className="block text-sm font-medium text-gray-700">
              Valor actual ($)<span className="ml-0.5 text-red-500">*</span>
            </label>
            <input
              id="vf-value"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              placeholder="Ej. 41.500"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={!!valueProblem || undefined}
              aria-describedby="vf-value-help"
              className={`${inputClass} text-lg font-semibold ${valueProblem ? 'border-red-400' : ''}`}
            />
            <p id="vf-value-help" className="mt-1 text-xs">
              {valueProblem ? (
                <span className="text-red-600">{valueProblem}</span>
              ) : amount != null && amount > 0 ? (
                <span className={amount <= purchasePrice ? 'text-gray-600' : 'text-amber-700'}>
                  Se guardará como <strong>{usd(amount)}</strong>
                  {amount <= purchasePrice
                    ? ` · ${usd(purchasePrice - amount)} menos que la compra (${(((purchasePrice - amount) / purchasePrice) * 100).toFixed(1)}%)`
                    : ` · más que el precio de compra (${usd(purchasePrice)}): ¿es correcto?`}
                </span>
              ) : (
                <span className="text-gray-500">
                  Lo que te pagarían hoy (trade-in) o el valor de venta privada, como prefieras: usa
                  siempre el mismo para comparar.
                </span>
              )}
            </p>
          </div>

          <div className="grid items-start gap-4 sm:grid-cols-[1fr_auto]">
            <div>
              <label htmlFor="vf-mileage" className="block text-sm font-medium text-gray-700">
                Odómetro de la tasación
              </label>
              <input
                id="vf-mileage"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={mileage}
                onChange={(e) => setMileage(e.target.value)}
                aria-invalid={!!mileageProblem || undefined}
                className={`${inputClass} ${mileageProblem ? 'border-red-400' : ''}`}
              />
              <p className="mt-1 text-xs text-gray-500">
                {mileageProblem ? (
                  <span className="text-red-600">{mileageProblem}</span>
                ) : (
                  'El que pusiste en la web. Viene con la última lectura.'
                )}
              </p>
            </div>
            <div>
              <label htmlFor="vf-date" className="block text-sm font-medium text-gray-700">
                Fecha
              </label>
              <input
                id="vf-date"
                type="date"
                required
                max={today()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="vf-notes" className="block text-sm font-medium text-gray-700">
              Notas
            </label>
            <input
              id="vf-notes"
              type="text"
              placeholder="Opcional. Ej.: trade-in, condición «Good»"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputClass}
            />
          </div>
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
            Borrar esta tasación
          </button>
        )}

        <div className="mt-6 flex gap-2">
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
