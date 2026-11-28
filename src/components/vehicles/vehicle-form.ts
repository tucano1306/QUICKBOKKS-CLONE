import type { Field } from '@/components/vehicles/form-modal'

/**
 * Alta y correccion de los datos del vehiculo.
 *
 * El precio, la fecha y el odometro de la compra mueven todo el calculo --
 * depreciacion, valor de mercado, lo perdido al mes -- y no habia forma de
 * corregirlos desde la pantalla: un dato mal tecleado al dar de alta se
 * quedaba para siempre. Tampoco habia forma de dar de alta un segundo
 * vehiculo desde que se rediseño la pantalla.
 */

export interface VehicleBase {
  name: string
  yearModel: number | null
  vin: string | null
  purchaseDate: string
  purchasePrice: number
  salvageValue: number
  purchaseMileage: number
  currentMileage: number
  lifetimeMiles: number
}

const dateInput = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : undefined)

const today = () => new Date().toLocaleDateString('en-CA')

/** Los campos del formulario; con `v`, rellenos para corregir. */
export function vehicleFields(v: VehicleBase | null): Field[] {
  const fields: Field[] = [
    { name: 'name', label: 'Nombre', required: true, placeholder: 'Ej. Ford F-150 2024',
      defaultValue: v?.name },
    { name: 'yearModel', label: 'Año del modelo', type: 'number', numberKind: 'integer',
      placeholder: String(new Date().getFullYear()), defaultValue: v?.yearModel ?? undefined },
    { name: 'vin', label: 'VIN', placeholder: '17 caracteres, en la tarjeta del seguro o el parabrisas',
      defaultValue: v?.vin ?? undefined },
    { name: 'purchaseDate', label: 'Fecha de compra', type: 'date', required: true,
      defaultValue: dateInput(v?.purchaseDate) ?? today() },
    { name: 'purchasePrice', label: 'Precio de compra ($)', type: 'number', numberKind: 'amount', required: true,
      defaultValue: v?.purchasePrice,
      hint: 'El precio del vehículo, sin intereses del préstamo. De aquí sale cuánto has perdido.' },
    { name: 'purchaseMileage', label: 'Odómetro el día de la compra', type: 'number', numberKind: 'integer',
      defaultValue: v?.purchaseMileage,
      hint: 'Casi 0 si era nuevo. Las millas recorridas desde entonces son las que deprecian.' },
  ]
  // El odometro de hoy solo al dar de alta: despues va por "Actualizar millaje",
  // que lo valida contra los servicios.
  if (!v) {
    fields.push({ name: 'currentMileage', label: 'Odómetro hoy', type: 'number', numberKind: 'integer',
      hint: 'Lo que marca el tablero ahora. Si lo acabas de comprar, el mismo que arriba.' })
  }
  fields.push(
    { name: 'estimatedLifetimeMiles', label: 'Vida útil (millas)', type: 'number', numberKind: 'integer',
      defaultValue: v?.lifetimeMiles || 200000,
      hint: 'Para la depreciación en libros. 200.000 es lo habitual en una camioneta.' },
    { name: 'salvageValue', label: 'Valor residual ($)', type: 'number', numberKind: 'amount',
      defaultValue: v?.salvageValue ?? 0,
      hint: 'Lo que valdría al final de esa vida útil. Si no lo sabes, déjalo en 0.' },
  )
  return fields
}

/** Lo que se manda al dar de alta: un vehiculo de la empresa activa. */
export function newVehiclePayload(
  values: Record<string, string | number>,
  companyId: string
): Record<string, unknown> {
  return {
    ...values,
    companyId,
    category: 'VEHICLE',
    depreciationMethod: 'STRAIGHT_LINE',
    // Plazo fiscal habitual de un vehiculo (MACRS de 5 años). La pantalla
    // deprecia por millas, asi que no se pregunta.
    usefulLife: 5,
  }
}
