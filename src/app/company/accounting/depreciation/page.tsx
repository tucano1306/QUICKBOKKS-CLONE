'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { AlertCircle, CheckCircle, Car, Gauge, Landmark, Plus } from 'lucide-react'
import { useCompany } from '@/contexts/CompanyContext'
import CompanyTabsLayout from '@/components/layout/company-tabs-layout'
import {
  VehicleEconomicsCard,
  type VehicleEconomicsData,
} from '@/components/vehicles/vehicle-economics-card'
import {
  VehicleValueCard,
  type ValueAlertView,
  type VehicleValueData,
} from '@/components/vehicles/vehicle-value-card'
import { ValuationFormModal } from '@/components/vehicles/valuation-form-modal'
import { FormModal, withClearedFields } from '@/components/vehicles/form-modal'
import { loanFields, loanPayload } from '@/components/vehicles/loan-form'
import { newVehiclePayload, vehicleFields } from '@/components/vehicles/vehicle-form'
import { improvementFields } from '@/components/vehicles/improvement-form'

/**
 * Valor del vehiculo.
 *
 * Responde primero a la pregunta del dueño -- cuanto vale hoy y cuanto ha
 * perdido desde que lo compro -- y debajo deja la parte contable (valor en
 * libros, prestamo, mejoras de capital), que sirve para los impuestos y no
 * para saber cuanto te darian por el.
 *
 * Todo el calculo llega resuelto de /api/accounting/vehicle-economics: la
 * pantalla no hace aritmetica.
 */

type Modal =
  | 'valuation'
  | 'valuation-edit'
  | 'improvement'
  | 'improvement-edit'
  | 'loan'
  | 'mileage'
  | 'vehicle-new'
  | 'vehicle-edit'
  | null

type VehicleRow = VehicleEconomicsData & { value: VehicleValueData | null }

const SEVERITY: Record<ValueAlertView['level'], number> = { danger: 0, warning: 1, info: 2, good: 3 }

/**
 * Los avisos del valor y los de la financiacion, en una sola lista.
 *
 * Primero lo grave (deber mas de lo que vale); despues los del valor, que son
 * la pregunta de esta pantalla; y al final el resto de la financiacion por
 * gravedad. Los de "no hay tasacion" sobran: la ficha ya dice, en grande, que
 * el valor es estimado y como cambiarlo.
 */
function mergedAlerts(v: VehicleRow): ValueAlertView[] {
  const loan = v.alerts
    .filter((a) => !/tasaci[oó]n/i.test(a.title))
    .sort((a, b) => SEVERITY[a.level] - SEVERITY[b.level])
  return [
    ...loan.filter((a) => a.level === 'danger'),
    ...(v.value?.alerts ?? []),
    ...loan.filter((a) => a.level !== 'danger'),
  ]
}

/** Otra empresa del usuario que si tiene vehiculos, para no acabar duplicandolos. */
interface OtherCompany {
  id: string
  name: string
  vehicleCount: number
}

export default function VehicleDetailsPage() {
  const { status } = useSession()
  const router = useRouter()
  const { activeCompany, companies, setActiveCompany } = useCompany()

  const [vehicles, setVehicles] = useState<VehicleRow[]>([])
  const [elsewhere, setElsewhere] = useState<OtherCompany[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<Modal>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  /** La tasacion o la mejora que se esta corrigiendo. */
  const [editingId, setEditingId] = useState<string | null>(null)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const fetchData = useCallback(async () => {
    if (!activeCompany) return
    try {
      setLoading(true)
      const res = await fetch(`/api/accounting/vehicle-economics?companyId=${activeCompany.id}`)
      if (res.ok) {
        const data = await res.json()
        setVehicles(data.vehicles || [])
        setElsewhere(data.otherCompanies || [])
      } else {
        const err = await res.json().catch(() => null)
        setMessage({ type: 'error', text: err?.error || 'No se pudieron cargar los vehículos' })
      }
    } catch {
      setMessage({ type: 'error', text: 'No se pudieron cargar los vehículos' })
    } finally {
      setLoading(false)
    }
  }, [activeCompany])

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/auth/login')
  }, [status, router])

  useEffect(() => {
    if (activeCompany) fetchData()
  }, [activeCompany, fetchData])

  const open = (m: Modal, assetId: string | null, editing: string | null = null) => {
    setActiveId(assetId)
    setEditingId(editing)
    setModal(m)
  }

  // Desde "Agregar vehiculo" en Control de millas se llega con ?nuevo=1: el
  // formulario se abre solo, una vez, y el parametro se quita para que
  // recargar no lo vuelva a abrir.
  const autoOpened = useRef(false)
  useEffect(() => {
    if (autoOpened.current || loading) return
    const params = new URLSearchParams(window.location.search)
    if (params.get('nuevo') !== '1') return
    autoOpened.current = true
    open('vehicle-new', null)
    params.delete('nuevo')
    const qs = params.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`)
  }, [loading])

  /**
   * Guarda y devuelve el error, si lo hay, para que el formulario lo muestre
   * dentro: un aviso en la pagina quedaba tapado por el propio modal.
   */
  const submit = async (
    url: string,
    method: string,
    body: Record<string, unknown> | null,
    ok: string
  ): Promise<string | null> => {
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify({ ...body, assetId: activeId }) : undefined,
      })
      if (!res.ok) {
        const err = await res.json().catch(() => null)
        return err?.error || 'No se pudo guardar'
      }
      setModal(null)
      setMessage({ type: 'success', text: ok })
      await fetchData()
      setTimeout(() => setMessage(null), 4000)
      return null
    } catch {
      return 'No se pudo conectar con el servidor'
    }
  }

  const deleteValuation = async (assetId: string, id: string) => {
    if (!window.confirm('¿Borrar esta valoración del historial?')) return
    setActiveId(assetId)
    const err = await submit(
      `/api/accounting/vehicle-economics/valuations?id=${id}`,
      'DELETE',
      null,
      'Valoración borrada'
    )
    if (err) setMessage({ type: 'error', text: err })
  }

  /** Borrar tras confirmar; el error, si lo hay, sale en la pagina. */
  const confirmDelete = async (question: string, url: string, ok: string) => {
    if (!window.confirm(question)) return
    const err = await submit(url, 'DELETE', null, ok)
    if (err) setMessage({ type: 'error', text: err })
  }

  const active = vehicles.find((v) => v.asset.id === activeId)
  const editingValuation = active?.value?.history.find((h) => h.id === editingId)
  const editingImprovement = active?.improvements.find((m) => m.id === editingId)

  return (
    <CompanyTabsLayout>
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-[#2CA01C]/10 p-2.5">
              <Car className="h-6 w-6 text-[#2CA01C]" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-[#0D2942] sm:text-3xl">Valor del vehículo</h1>
              <p className="text-sm text-gray-600">
                Cuánto vale hoy, cuánto has perdido y cuánto te cuesta tenerlo
              </p>
            </div>
          </div>
          {activeCompany && (
            <button
              type="button"
              onClick={() => open('vehicle-new', null)}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-[#0D2942] shadow-sm transition hover:bg-gray-50"
            >
              <Plus className="h-4 w-4" />
              Agregar vehículo
            </button>
          )}
        </div>

        {message && (
          <div
            className={`flex items-center gap-2 rounded-lg p-4 text-sm ${
              message.type === 'success'
                ? 'border border-green-200 bg-green-50 text-green-800'
                : 'border border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {message.type === 'success' ? (
              <CheckCircle className="h-5 w-5" />
            ) : (
              <AlertCircle className="h-5 w-5" />
            )}
            {message.text}
          </div>
        )}

        {loading && vehicles.length === 0 ? (
          <div className="rounded-xl border border-gray-100 bg-white p-12 text-center shadow-sm">
            <p className="text-gray-500">Calculando…</p>
          </div>
        ) : vehicles.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-8 text-center sm:p-12">
            <Car className="mx-auto h-10 w-10 text-gray-400" />
            <p className="mt-3 font-semibold text-[#0D2942]">
              {activeCompany?.name
                ? `${activeCompany.name} no tiene vehículos registrados`
                : 'No hay vehículos registrados'}
            </p>

            {elsewhere.length > 0 ? (
              <>
                <p className="mx-auto mt-2 max-w-md text-sm text-gray-600">
                  Pero sí los tienes en{' '}
                  {elsewhere.length === 1 ? 'otra empresa' : 'otras empresas'}. Cambia de empresa
                  para verlos — si lo das de alta aquí acabarás con el mismo vehículo duplicado.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {elsewhere.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        const target = companies.find((x) => x.id === c.id)
                        if (target) setActiveCompany(target)
                      }}
                      className="rounded-lg bg-[#2CA01C] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#248016]"
                    >
                      Ver en {c.name}
                      <span className="ml-2 rounded-full bg-white/25 px-2 py-0.5 text-xs">
                        {c.vehicleCount}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <p className="mt-1 text-sm text-gray-600">
                  Da de alta el primero con su precio y su fecha de compra.
                </p>
                <button
                  type="button"
                  onClick={() => open('vehicle-new', null)}
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#2CA01C] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#248016]"
                >
                  <Plus className="h-4 w-4" />
                  Agregar vehículo
                </button>
              </>
            )}
          </div>
        ) : (
          vehicles.map((v) => (
            <div key={v.asset.id} className="space-y-6">
              {v.value && (
                <VehicleValueCard
                  name={v.asset.name}
                  vin={v.asset.vin}
                  value={v.value}
                  alerts={mergedAlerts(v)}
                  onUpdateValue={() => open('valuation', v.asset.id)}
                  onDeleteValuation={(id) => deleteValuation(v.asset.id, id)}
                  onEditValuation={(id) => open('valuation-edit', v.asset.id, id)}
                  onEditVehicle={() => open('vehicle-edit', v.asset.id)}
                />
              )}

              {/* La parte contable: libros, prestamo y mejoras */}
              <section
                className="rounded-2xl bg-gray-50/70 p-4 sm:p-6"
                aria-label="Contabilidad y financiación"
              >
                <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Landmark className="h-5 w-5 shrink-0 text-[#0D2942]" />
                    <div>
                      <h2 className="text-lg font-bold text-[#0D2942]">Contabilidad y financiación</h2>
                      <p className="text-sm text-gray-500">
                        Valor en libros para los impuestos, el préstamo y las mejoras de capital
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => open('mileage', v.asset.id)}
                    className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
                  >
                    <Gauge className="h-4 w-4" />
                    Actualizar millaje
                  </button>
                </div>
                <VehicleEconomicsCard
                  data={v}
                  embedded={!!v.value}
                  onAddValuation={() => open('valuation', v.asset.id)}
                  onAddImprovement={() => open('improvement', v.asset.id)}
                  onEditLoan={() => open('loan', v.asset.id)}
                  onUpdateMileage={() => open('mileage', v.asset.id)}
                  onEditImprovement={(id) => open('improvement-edit', v.asset.id, id)}
                />
              </section>
            </div>
          ))
        )}
      </div>

      {modal === 'valuation' && active && (
        <ValuationFormModal
          vehicleName={active.asset.name}
          purchasePrice={active.asset.purchasePrice}
          currentMileage={active.asset.currentMileage}
          onCancel={() => setModal(null)}
          onSubmit={(v) =>
            submit('/api/accounting/vehicle-economics/valuations', 'POST', { ...v }, 'Valor actualizado')
          }
        />
      )}

      {modal === 'valuation-edit' && active && editingValuation && (
        <ValuationFormModal
          vehicleName={active.asset.name}
          purchasePrice={active.asset.purchasePrice}
          currentMileage={active.asset.currentMileage}
          initial={{
            source: editingValuation.source,
            value: editingValuation.value,
            mileage: editingValuation.mileage,
            date: editingValuation.date,
            notes: editingValuation.notes ?? undefined,
          }}
          onCancel={() => setModal(null)}
          onDelete={() =>
            confirmDelete(
              '¿Borrar esta tasación del historial?',
              `/api/accounting/vehicle-economics/valuations?id=${editingValuation.id}`,
              'Tasación borrada'
            )
          }
          onSubmit={(v) =>
            submit(
              '/api/accounting/vehicle-economics/valuations',
              'PUT',
              { ...v, id: editingValuation.id },
              'Tasación corregida'
            )
          }
        />
      )}

      {modal === 'improvement' && (
        <FormModal
          title="Registrar mejora de capital"
          hint="Sustituir un componente mayor — un motor, no un cambio de aceite — no es gasto del ejercicio: se capitaliza y alarga la vida útil (IRS §1.263(a)-3)."
          fields={improvementFields(null)}
          onCancel={() => setModal(null)}
          onSubmit={(v) =>
            submit('/api/accounting/vehicle-economics/improvements', 'POST', v, 'Mejora registrada')
          }
        />
      )}

      {modal === 'improvement-edit' && editingImprovement && (
        <FormModal
          title="Corregir mejora"
          hint="Lo que cambies aquí mueve el valor en libros y, si es el motor, las millas del motor en Control de millas."
          fields={improvementFields(editingImprovement)}
          onCancel={() => setModal(null)}
          danger={{
            label: 'Borrar esta mejora',
            onClick: () =>
              confirmDelete(
                `¿Borrar «${editingImprovement.label}»? Deja de contar en el valor en libros y en las millas del motor.`,
                `/api/accounting/vehicle-economics/improvements?id=${editingImprovement.id}`,
                'Mejora borrada'
              ),
          }}
          onSubmit={(v) =>
            submit(
              '/api/accounting/vehicle-economics/improvements',
              'PUT',
              { ...withClearedFields(v, improvementFields(editingImprovement)), id: editingImprovement.id },
              'Mejora corregida'
            )
          }
        />
      )}

      {modal === 'loan' && (
        <FormModal
          title="Financiación del vehículo"
          hint={
            active?.loan
              ? 'Corrige lo que haya cambiado y guarda: lo que no toques se queda como está.'
              : 'Permite calcular el coste real — enganche más intereses más mejoras — y avisar si debes más de lo que el vehículo vale.'
          }
          fields={loanFields(active?.loan ?? null)}
          onCancel={() => setModal(null)}
          onSubmit={(v) =>
            submit(
              '/api/accounting/vehicle-economics/loan',
              'PUT',
              loanPayload(
                withClearedFields(v, loanFields(active?.loan ?? null)) as Record<string, string | number>,
                active?.loan ?? null
              ),
              'Financiación guardada'
            )
          }
        />
      )}

      {modal === 'vehicle-new' && activeCompany && (
        <FormModal
          title="Agregar vehículo"
          hint={`Se da de alta en ${activeCompany.name}. Con el precio, la fecha y el odómetro de la compra ya se calcula cuánto vale y cuánto has perdido.`}
          fields={vehicleFields(null)}
          submitLabel="Agregar"
          onCancel={() => setModal(null)}
          onSubmit={(v) =>
            submit('/api/accounting/assets', 'POST', newVehiclePayload(v, activeCompany.id), 'Vehículo agregado')
          }
        />
      )}

      {modal === 'vehicle-edit' && active && (
        <FormModal
          title="Datos del vehículo"
          hint="El precio, la fecha y el odómetro de la compra mueven todo el cálculo: corrígelos si se teclearon mal al darlo de alta."
          fields={vehicleFields(active.asset)}
          onCancel={() => setModal(null)}
          danger={{
            label: 'Borrar este vehículo',
            onClick: () =>
              confirmDelete(
                `¿Borrar ${active.asset.name}? Se borran también sus servicios, tasaciones, mejoras y el préstamo. No se puede deshacer.`,
                `/api/accounting/assets/${active.asset.id}`,
                'Vehículo borrado'
              ),
          }}
          onSubmit={(v) =>
            submit(
              `/api/accounting/assets/${active.asset.id}`,
              'PUT',
              withClearedFields(v, vehicleFields(active.asset)),
              'Datos del vehículo guardados'
            )
          }
        />
      )}

      {modal === 'mileage' && (
        <FormModal
          title="Actualizar millaje"
          hint="La depreciación va por millas recorridas, así que el odómetro al día es lo que mantiene fiel el valor en libros."
          fields={[{ name: 'currentMileage', label: 'Millas actuales', type: 'number', numberKind: 'integer', required: true }]}
          onCancel={() => setModal(null)}
          onSubmit={(v) =>
            submit(`/api/accounting/assets/${activeId}`, 'PUT', v, 'Millaje actualizado')
          }
        />
      )}
    </CompanyTabsLayout>
  )
}
