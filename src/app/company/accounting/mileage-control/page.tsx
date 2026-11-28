'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AlertCircle, Car, CheckCircle, Gauge, Plus } from 'lucide-react'
import { useCompany } from '@/contexts/CompanyContext'
import CompanyTabsLayout from '@/components/layout/company-tabs-layout'
import {
  MileageControlCard,
  miles,
  type MaintenanceData,
} from '@/components/vehicles/mileage-control-card'
import { FormModal } from '@/components/vehicles/form-modal'
import { ServiceFormModal } from '@/components/vehicles/service-form-modal'

/**
 * Control de millas.
 *
 * Responde a una sola pregunta -- cuanto falta para el proximo cambio de
 * aceite -- y deja registrar un servicio en segundos desde cualquier punto de
 * la pagina, con el boton flotante.
 *
 * Toda la aritmetica llega resuelta de /api/accounting/vehicle-maintenance: la
 * pantalla no calcula millas.
 */

type Modal = 'service' | 'service-edit' | 'interval' | 'mileage' | null

interface OtherCompany {
  id: string
  name: string
  vehicleCount: number
}

export default function MileageControlPage() {
  const { status } = useSession()
  const router = useRouter()
  const { activeCompany, companies, setActiveCompany } = useCompany()

  const [vehicles, setVehicles] = useState<MaintenanceData[]>([])
  const [elsewhere, setElsewhere] = useState<OtherCompany[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<Modal>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  /** El servicio que se esta corrigiendo. */
  const [editingId, setEditingId] = useState<string | null>(null)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const fetchData = useCallback(async () => {
    if (!activeCompany) return
    try {
      setLoading(true)
      const res = await fetch(`/api/accounting/vehicle-maintenance?companyId=${activeCompany.id}`)
      if (res.ok) {
        const data = await res.json()
        setVehicles(data.vehicles || [])
        setElsewhere(data.otherCompanies || [])
      } else {
        const err = await res.json().catch(() => null)
        setMessage({ type: 'error', text: err?.error || 'No se pudo cargar el control de millas' })
      }
    } catch {
      setMessage({ type: 'error', text: 'No se pudo cargar el control de millas' })
    } finally {
      setLoading(false)
    }
  }, [activeCompany])

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/auth/login')
  }, [status, router])

  useEffect(() => {
    if (status === 'authenticated') fetchData()
  }, [status, fetchData])

  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => setMessage(null), 5000)
    return () => clearTimeout(t)
  }, [message])

  /**
   * Guarda y devuelve el error, si lo hay, para que el formulario lo muestre
   * dentro: un aviso en la pagina quedaba tapado por el propio modal.
   */
  const submit = async (
    url: string,
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    body: Record<string, unknown> | null,
    ok: string
  ): Promise<string | null> => {
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      if (!res.ok) {
        const err = await res.json().catch(() => null)
        return err?.error || 'No se pudo guardar'
      }
      setMessage({ type: 'success', text: ok })
      setModal(null)
      await fetchData()
      return null
    } catch {
      return 'No se pudo conectar con el servidor'
    }
  }

  const active = vehicles.find((v) => v.asset.id === activeId) ?? vehicles[0]

  const open = (m: Modal, assetId: string, editing: string | null = null) => {
    setActiveId(assetId)
    setEditingId(editing)
    setModal(m)
  }
  const editingRecord = active?.timeline.find((e) => e.record.id === editingId)?.record

  // Desde "Registrar mantenimiento" en Valor del vehiculo se llega con
  // ?registrar=1: el formulario se abre solo, una vez, y el parametro se quita
  // para que recargar la pagina no lo vuelva a abrir.
  const autoOpened = useRef(false)
  useEffect(() => {
    if (autoOpened.current || vehicles.length === 0) return
    const params = new URLSearchParams(window.location.search)
    if (params.get('registrar') !== '1') return
    autoOpened.current = true
    setActiveId(vehicles[0].asset.id)
    setModal('service')
    params.delete('registrar')
    const qs = params.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`)
  }, [vehicles])

  const borrar = async (id: string) => {
    if (!window.confirm('¿Borrar este servicio del historial?')) return
    const err = await submit(
      `/api/accounting/vehicle-maintenance/records?id=${id}`,
      'DELETE',
      null,
      'Servicio borrado'
    )
    if (err) setMessage({ type: 'error', text: err })
  }

  return (
    <CompanyTabsLayout>
      <div className="mx-auto max-w-5xl space-y-6 p-4 pb-28 sm:p-6 sm:pb-28">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-green-100 p-2.5">
              <Gauge className="h-6 w-6 text-[#2CA01C]" />
            </span>
            <div>
              <h1 className="text-2xl font-bold text-[#0D2942] sm:text-3xl">Control de millas</h1>
              <p className="text-sm text-gray-600">Cambios de aceite y mantenimiento del vehículo</p>
            </div>
          </div>
          {/* El alta vive en Valor del vehiculo, que pide los datos de la compra. */}
          <Link
            href="/company/accounting/depreciation?nuevo=1"
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-[#0D2942] shadow-sm transition hover:bg-gray-50"
          >
            <Car className="h-4 w-4" />
            Agregar vehículo
          </Link>
        </header>

        {message && (
          <div
            role={message.type === 'error' ? 'alert' : 'status'}
            className={`flex items-center gap-2 rounded-lg border p-3 text-sm ${
              message.type === 'success'
                ? 'border-green-200 bg-green-50 text-green-800'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {message.type === 'success' ? (
              <CheckCircle className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            {message.text}
          </div>
        )}

        {loading && vehicles.length === 0 ? (
          <div className="rounded-xl border border-gray-100 bg-white p-12 text-center shadow-sm">
            <p className="text-gray-500">Cargando…</p>
          </div>
        ) : vehicles.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-8 text-center sm:p-12">
            <Gauge className="mx-auto h-10 w-10 text-gray-400" />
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
                  para verlos.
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
                <Link
                  href="/company/accounting/depreciation?nuevo=1"
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#2CA01C] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#248016]"
                >
                  <Plus className="h-4 w-4" />
                  Agregar vehículo
                </Link>
              </>
            )}
          </div>
        ) : (
          vehicles.map((v) => (
            <MileageControlCard
              key={v.asset.id}
              data={v}
              onAddService={() => open('service', v.asset.id)}
              onEditInterval={() => open('interval', v.asset.id)}
              onUpdateMileage={() => open('mileage', v.asset.id)}
              onDeleteRecord={borrar}
              onEditRecord={(id) => open('service-edit', v.asset.id, id)}
            />
          ))
        )}

        {/* Siempre a mano, este donde este el scroll. */}
        {vehicles.length > 0 && modal === null && (
          <button
            type="button"
            onClick={() => open('service', active.asset.id)}
            className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-[#2CA01C] px-5 py-3.5 text-base font-semibold text-white shadow-lg shadow-green-900/20 transition hover:bg-[#248016] hover:shadow-xl sm:bottom-8 sm:right-8"
          >
            <Plus className="h-5 w-5" />
            Registrar servicio
          </button>
        )}

        {modal === 'service' && active && (
          <ServiceFormModal
            vehicles={vehicles}
            initialAssetId={active.asset.id}
            onCancel={() => setModal(null)}
            onSubmit={(payload) =>
              submit(
                '/api/accounting/vehicle-maintenance/records',
                'POST',
                { ...payload },
                'Servicio registrado'
              )
            }
          />
        )}

        {modal === 'service-edit' && active && editingRecord && (
          <ServiceFormModal
            vehicles={vehicles}
            initialAssetId={active.asset.id}
            initial={editingRecord}
            onCancel={() => setModal(null)}
            onDelete={() => borrar(editingRecord.id)}
            onSubmit={(payload) =>
              submit(
                '/api/accounting/vehicle-maintenance/records',
                'PATCH',
                { ...payload, id: editingRecord.id },
                'Servicio corregido'
              )
            }
          />
        )}

        {modal === 'interval' && active && (
          <FormModal
            title="Cada cuántas millas cambiar el aceite"
            hint="El aviso de próximo cambio y el semáforo se calculan con este número."
            fields={[
              {
                name: 'serviceIntervalMiles',
                label: 'Millas entre cambios',
                type: 'number',
                numberKind: 'integer',
                required: true,
                defaultValue: active.status.intervalMiles,
                hint: 'Lo habitual con aceite sintético es entre 5.000 y 7.500.',
              },
            ]}
            onCancel={() => setModal(null)}
            onSubmit={(v) =>
              submit(
                '/api/accounting/vehicle-maintenance/records',
                'PUT',
                { assetId: active.asset.id, ...v },
                'Intervalo actualizado'
              )
            }
          />
        )}

        {modal === 'mileage' && active && (
          <FormModal
            title="Actualizar odómetro"
            hint="Mira el tablero y escribe lo que marca hoy. Con eso se recalcula cuánto falta."
            submitLabel="Guardar"
            fields={[
              {
                name: 'currentMileage',
                label: 'Odómetro hoy',
                type: 'number',
                numberKind: 'integer',
                required: true,
                placeholder: active.estimate?.isEstimate
                  ? `Ej. ${Math.round(active.estimate.odometer).toLocaleString('es')}`
                  : undefined,
                hint: `Última lectura: ${miles(active.asset.currentMileage)}${
                  active.asset.lastMileageUpdate
                    ? ` el ${new Date(active.asset.lastMileageUpdate).toLocaleDateString('es')}`
                    : ''
                }.`,
              },
            ]}
            onCancel={() => setModal(null)}
            onSubmit={(v) =>
              submit(
                `/api/accounting/assets/${active.asset.id}`,
                'PUT',
                { ...v, lastMileageUpdate: new Date().toISOString() },
                'Odómetro actualizado'
              )
            }
          />
        )}
      </div>
    </CompanyTabsLayout>
  )
}
