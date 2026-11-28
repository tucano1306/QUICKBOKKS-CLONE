'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { AlertCircle, CheckCircle, Car, Gauge, Landmark } from 'lucide-react'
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
import { FormModal } from '@/components/vehicles/form-modal'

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

type Modal = 'valuation' | 'improvement' | 'loan' | 'mileage' | null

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

  const open = (m: Modal, assetId: string) => {
    setActiveId(assetId)
    setModal(m)
  }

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

  const active = vehicles.find((v) => v.asset.id === activeId)

  return (
    <CompanyTabsLayout>
      <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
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
              <p className="mt-1 text-sm text-gray-600">
                Los vehículos se dan de alta como activos de categoría VEHICLE.
              </p>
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

      {modal === 'improvement' && (
        <FormModal
          title="Registrar mejora de capital"
          hint="Sustituir un componente mayor — un motor, no un cambio de aceite — no es gasto del ejercicio: se capitaliza y alarga la vida útil (IRS §1.263(a)-3)."
          fields={[
            { name: 'label', label: 'Descripción', placeholder: 'Motor 5.3L de reemplazo', required: true },
            { name: 'cost', label: 'Coste total ($)', type: 'number', numberKind: 'amount', required: true },
            { name: 'addsLifetimeMiles', label: 'Millas de vida útil que añade', type: 'number', numberKind: 'integer',
              hint: 'Es el parámetro que más mueve el valor en libros; conviene validarlo con tu contador. Déjalo en 0 para registrar el coste sin tocar la vida útil.' },
            { name: 'mileageAtImprovement', label: 'Odómetro el día de la mejora', type: 'number', numberKind: 'integer',
              hint: 'Sin este dato hay que asumir el actual, y entonces la mejora se desplaza cada vez que actualizas el odómetro y nunca llega a depreciar.' },
            { name: 'componentMiles', label: 'Millas que traía la pieza', type: 'number', numberKind: 'integer',
              hint: 'Un motor de reemplazo con 15.000 millas no es un motor nuevo. Déjalo vacío si la pieza era nueva.' },
            { name: 'date', label: 'Fecha', type: 'date' },
            { name: 'notes', label: 'Notas', type: 'textarea' },
          ]}
          onCancel={() => setModal(null)}
          onSubmit={(v) =>
            submit('/api/accounting/vehicle-economics/improvements', 'POST', v, 'Mejora registrada')
          }
        />
      )}

      {modal === 'loan' && (
        <FormModal
          title="Financiación del vehículo"
          hint="Permite calcular el coste real — enganche más intereses más mejoras — y avisar si debes más de lo que el vehículo vale."
          fields={[
            { name: 'lender', label: 'Financiera', placeholder: 'GM Financial' },
            { name: 'amountFinanced', label: 'Importe financiado ($)', type: 'number', numberKind: 'amount', required: true },
            { name: 'downPayment', label: 'Enganche ($)', type: 'number', numberKind: 'amount' },
            { name: 'apr', label: 'APR (%)', type: 'number', required: true, placeholder: '8.90' },
            { name: 'termMonths', label: 'Plazo (meses)', type: 'number', numberKind: 'integer', required: true },
            { name: 'contractPayment', label: 'Cuota real del contrato ($)', type: 'number', numberKind: 'amount',
              hint: 'La que cobra el banco de verdad. Manda sobre la que sale de la fórmula: si no coinciden hay un cargo que no está en el APR.' },
            { name: 'currentBalance', label: 'Saldo de capital ($)', type: 'number', numberKind: 'amount',
              hint: 'El principal que queda según el estado de cuenta, sin intereses devengados.' },
            { name: 'payoffAmount', label: 'Cancelación hoy ($)', type: 'number', numberKind: 'amount',
              hint: 'Lo que pide el banco para liberar el título. Siempre es mayor que el saldo: incluye los intereses corridos desde el último pago.' },
            { name: 'payoffDate', label: 'Fecha de esa cancelación', type: 'date' },
            { name: 'paymentsRemaining', label: 'Pagos restantes', type: 'number', numberKind: 'integer' },
            { name: 'interestPaidLast12', label: 'Interés pagado últimos 12 meses ($)', type: 'number', numberKind: 'amount',
              hint: 'Comparado con el cuadro teórico delata los pagos tardíos: tu contrato calcula el interés a diario sobre el saldo (cláusula 1.a)' },
            { name: 'maturityDate', label: 'Fecha de vencimiento', type: 'date' },
          ]}
          onCancel={() => setModal(null)}
          onSubmit={(v) =>
            submit('/api/accounting/vehicle-economics/loan', 'PUT', v, 'Financiación guardada')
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
