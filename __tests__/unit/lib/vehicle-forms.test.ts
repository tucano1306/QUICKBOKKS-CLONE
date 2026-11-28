import { withClearedFields, type Field } from '@/components/vehicles/form-modal'
import { newVehiclePayload, vehicleFields } from '@/components/vehicles/vehicle-form'
import { improvementFields } from '@/components/vehicles/improvement-form'

/**
 * Los formularios de corregir datos del vehiculo: se abren con lo guardado y
 * vaciar un campo lo borra de verdad.
 */

describe('withClearedFields', () => {
  const fields: Field[] = [
    { name: 'vin', label: 'VIN', defaultValue: '1GNSCBKD8PR351862' },
    { name: 'yearModel', label: 'Año', type: 'number', defaultValue: 2023 },
    { name: 'notes', label: 'Notas' },
  ]

  it('un campo que venia relleno y se vacio llega como null', () => {
    expect(withClearedFields({ yearModel: 2023 }, fields)).toEqual({ yearModel: 2023, vin: null })
  })

  it('un campo que ya venia vacio no se manda', () => {
    expect(withClearedFields({ vin: 'X', yearModel: 2023 }, fields)).not.toHaveProperty('notes')
  })
})

describe('vehicleFields', () => {
  const SUBURBAN = {
    name: 'Chevrolet Suburban 2023',
    yearModel: 2023,
    vin: '1GNSCBKD8PR351862',
    purchaseDate: '2023-04-30T00:00:00.000Z',
    purchasePrice: 76750,
    salvageValue: 15350,
    purchaseMileage: 3,
    currentMileage: 147701,
    lifetimeMiles: 200000,
  }

  it('al corregir sale relleno con lo guardado', () => {
    const byName = Object.fromEntries(vehicleFields(SUBURBAN).map((f) => [f.name, f.defaultValue]))
    expect(byName).toMatchObject({
      name: 'Chevrolet Suburban 2023',
      purchaseDate: '2023-04-30',
      purchasePrice: 76750,
      purchaseMileage: 3,
      salvageValue: 15350,
    })
  })

  it('el odometro de hoy solo se pide al dar de alta', () => {
    expect(vehicleFields(null).map((f) => f.name)).toContain('currentMileage')
    expect(vehicleFields(SUBURBAN).map((f) => f.name)).not.toContain('currentMileage')
  })

  it('el alta va a la empresa activa como vehiculo', () => {
    expect(newVehiclePayload({ name: 'F-150' }, 'venecoro')).toMatchObject({
      name: 'F-150',
      companyId: 'venecoro',
      category: 'VEHICLE',
    })
  })
})

describe('improvementFields', () => {
  it('el odometro guardado, no el de hoy que pone el calculo cuando falta', () => {
    const f = improvementFields({
      id: 'motor',
      label: 'Motor de reemplazo',
      date: '2025-06-10T00:00:00.000Z',
      cost: 4330,
      addsLifetimeMiles: 0,
      mileageAtImprovement: 147701,
      storedMileageAtImprovement: null,
      componentMiles: 15000,
      notes: null,
    })
    const byName = Object.fromEntries(f.map((x) => [x.name, x.defaultValue]))
    expect(byName.mileageAtImprovement).toBeUndefined()
    expect(byName.componentMiles).toBe(15000)
    expect(byName.date).toBe('2025-06-10')
  })
})
