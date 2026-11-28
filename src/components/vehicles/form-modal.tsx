'use client'

import { useState } from 'react'
import { formatNumberInput, parseNumberInput, type NumberKind } from '@/lib/number-input'

/**
 * Formulario modal generico de la seccion de vehiculos.
 *
 * Lo usan la pantalla de economia y la de control de millas. Vive aparte para
 * no tener dos copias que se separen con el tiempo, que es exactamente el
 * problema que hubo con la navegacion duplicada.
 */

export interface Field {
  name: string
  label: string
  type?: 'text' | 'number' | 'date' | 'textarea'
  placeholder?: string
  required?: boolean
  hint?: string
  /** Valor con el que aparece el campo relleno al abrirse. */
  defaultValue?: string | number
  /**
   * Como leer un campo numerico. Por defecto `decimal`; las millas van como
   * `integer` y el dinero como `amount`, para que "147.701" y "186,48" se
   * entiendan como se escriben en español.
   */
  numberKind?: NumberKind
}

const kindOf = (f: Field): NumberKind => f.numberKind ?? 'decimal'

export function FormModal({
  title,
  hint,
  fields,
  submitLabel = 'Guardar',
  onCancel,
  onSubmit,
  danger,
}: Readonly<{
  title: string
  hint: string
  fields: Field[]
  submitLabel?: string
  onCancel: () => void
  /**
   * Una accion destructiva, apartada a la izquierda: "Borrar esta mejora".
   * Quien la pasa se encarga de pedir confirmacion.
   */
  danger?: { label: string; onClick: () => void }
  /**
   * Si devuelve un texto, es el error y se muestra dentro del formulario: el
   * aviso de la pagina queda tapado por el propio modal.
   */
  onSubmit: (values: Record<string, string | number>) => void | string | null | Promise<void | string | null>
}>) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {}
    for (const f of fields) {
      if (f.defaultValue == null) continue
      init[f.name] =
        f.type === 'number' && typeof f.defaultValue === 'number'
          ? formatNumberInput(f.defaultValue, kindOf(f))
          : String(f.defaultValue)
    }
    return init
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Los inputs siempre devuelven string. Los campos numericos se convierten
  // aqui porque no todas las rutas destino hacen la conversion, y mandar
  // "138650" a un campo Int de Prisma es un error en tiempo de ejecucion.
  const coerce = (): Record<string, string | number> => {
    const out: Record<string, string | number> = {}
    for (const f of fields) {
      const raw = values[f.name]
      if (raw == null || raw.trim() === '') continue
      if (f.type === 'number') {
        const n = parseNumberInput(raw, kindOf(f))
        if (n != null) out[f.name] = n
      } else {
        out[f.name] = raw
      }
    }
    return out
  }

  const invalido = (f: Field) =>
    f.type === 'number' &&
    !!values[f.name]?.trim() &&
    parseNumberInput(values[f.name], kindOf(f)) == null

  const faltan = fields.filter((f) => (f.required && !values[f.name]?.trim()) || invalido(f))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <h3 className="text-lg font-bold text-[#0D2942]">{title}</h3>
        <p className="mt-1 text-sm text-gray-600">{hint}</p>

        <div className="mt-5 space-y-4">
          {fields.map((f, i) => (
            <div key={f.name}>
              <label className="block text-sm font-medium text-gray-700" htmlFor={`fm-${f.name}`}>
                {f.label}
                {f.required && <span className="ml-0.5 text-red-500">*</span>}
              </label>
              {f.type === 'textarea' ? (
                <textarea
                  id={`fm-${f.name}`}
                  rows={2}
                  value={values[f.name] ?? ''}
                  onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#2CA01C] focus:outline-none focus:ring-1 focus:ring-[#2CA01C]"
                />
              ) : (
                <input
                  id={`fm-${f.name}`}
                  autoFocus={i === 0}
                  // Los numeros van en un campo de texto: el de tipo number
                  // leeria "147.701" como 147,701.
                  type={f.type === 'number' ? 'text' : (f.type ?? 'text')}
                  inputMode={
                    f.type === 'number'
                      ? kindOf(f) === 'integer'
                        ? 'numeric'
                        : 'decimal'
                      : undefined
                  }
                  autoComplete={f.type === 'number' ? 'off' : undefined}
                  aria-invalid={invalido(f) || undefined}
                  placeholder={f.placeholder}
                  value={values[f.name] ?? ''}
                  onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[#2CA01C] focus:outline-none focus:ring-1 focus:ring-[#2CA01C]"
                />
              )}
              {invalido(f) ? (
                <p className="mt-1 text-xs text-red-600">
                  No es un número. Escribe solo cifras, por ejemplo{' '}
                  {kindOf(f) === 'integer' ? '147.701' : '186,48'}.
                </p>
              ) : (
                f.hint && <p className="mt-1 text-xs text-gray-500">{f.hint}</p>
              )}
            </div>
          ))}
        </div>

        {error && (
          <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          {danger && (
            <button
              type="button"
              disabled={saving}
              onClick={danger.onClick}
              className="mr-auto text-sm font-medium text-red-600 hover:text-red-800 hover:underline disabled:opacity-50"
            >
              {danger.label}
            </button>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border-2 border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={faltan.length > 0 || saving}
            onClick={async () => {
              setSaving(true)
              setError(null)
              const result = await onSubmit(coerce())
              setSaving(false)
              if (typeof result === 'string') setError(result)
            }}
            className="rounded-lg bg-[#2CA01C] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#108000] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Guardando…' : submitLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Los valores del formulario mas un null por cada campo que venia relleno y
 * se dejo vacio.
 *
 * El formulario omite los campos vacios, y la API entiende "no vino" como
 * "no lo toques": sin esto, vaciar un dato para borrarlo no hacia nada.
 */
export function withClearedFields(
  values: Record<string, string | number>,
  fields: Field[]
): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = { ...values }
  for (const f of fields) {
    if (f.defaultValue != null && f.defaultValue !== '' && !(f.name in values)) out[f.name] = null
  }
  return out
}
