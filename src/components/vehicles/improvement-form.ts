import type { Field } from '@/components/vehicles/form-modal'
import type { VehicleEconomicsData } from '@/components/vehicles/vehicle-economics-card'

export type ImprovementView = VehicleEconomicsData['improvements'][number]

/**
 * Los campos de una mejora de capital; con `m`, rellenos para corregirla.
 *
 * El motor de reemplazo vive aqui: de su odometro y de las millas que traia
 * salen las millas del motor en el control de millas.
 */
export function improvementFields(m: ImprovementView | null): Field[] {
  return [
    { name: 'label', label: 'Descripción', placeholder: 'Motor 5.3L de reemplazo', required: true,
      defaultValue: m?.label },
    { name: 'cost', label: 'Coste total ($)', type: 'number', numberKind: 'amount', required: true,
      defaultValue: m?.cost },
    { name: 'addsLifetimeMiles', label: 'Millas de vida útil que añade', type: 'number', numberKind: 'integer',
      defaultValue: m?.addsLifetimeMiles,
      hint: 'Es el parámetro que más mueve el valor en libros; conviene validarlo con tu contador. Déjalo en 0 para registrar el coste sin tocar la vida útil.' },
    { name: 'mileageAtImprovement', label: 'Odómetro el día de la mejora', type: 'number', numberKind: 'integer',
      defaultValue: m?.storedMileageAtImprovement ?? undefined,
      hint: 'Sin este dato hay que asumir el actual, y entonces la mejora se desplaza cada vez que actualizas el odómetro y nunca llega a depreciar.' },
    { name: 'componentMiles', label: 'Millas que traía la pieza', type: 'number', numberKind: 'integer',
      defaultValue: m?.componentMiles ?? undefined,
      hint: 'Un motor de reemplazo con 15.000 millas no es un motor nuevo. Déjalo vacío si la pieza era nueva.' },
    { name: 'date', label: 'Fecha', type: 'date', defaultValue: m?.date?.slice(0, 10) },
    { name: 'notes', label: 'Notas', type: 'textarea', defaultValue: m?.notes ?? undefined },
  ]
}
