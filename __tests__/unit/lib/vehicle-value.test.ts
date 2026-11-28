import { marketValue } from '@/lib/vehicle-economics'
import {
  classifyCostCategory,
  odometerAt,
  ownershipCost,
  valueAlerts,
  valueOn,
  valueSeries,
  valueSummary,
  type CategorySpend,
  type ValueInput,
} from '@/lib/vehicle-value'

/**
 * La Suburban 2023 real: comprada el 30/4/2023 por $76.750 con 3 millas, y a
 * 147.701 el 28/11/2026. Sin ninguna tasacion registrada todavia.
 */
const ASOF = new Date('2026-11-28T12:00:00Z')
const BASE: ValueInput = {
  purchasePrice: 76750,
  purchaseDate: new Date('2023-04-30T00:00:00Z'),
  purchaseMileage: 3,
  currentMileage: 147701,
  currentMileageDate: new Date('2026-11-28T12:00:00Z'),
  valuations: [],
  // Un servicio del taller en medio, como los que hay de verdad.
  readings: [{ date: new Date('2026-10-15T00:00:00Z'), mileage: 142000 }],
  asOf: ASOF,
}

const withAppraisal = (value: number, date = '2026-06-01T00:00:00Z', mileage = 130000): ValueInput => ({
  ...BASE,
  valuations: [{ date: new Date(date), value, mileage, source: 'Kelley Blue Book' }],
})

describe('odometerAt', () => {
  it('parte de la compra y llega a la lectura actual', () => {
    expect(odometerAt(BASE.purchaseDate, BASE)).toBe(3)
    expect(odometerAt(ASOF, BASE)).toBe(147701)
  })

  it('interpola entre lecturas', () => {
    const mid = odometerAt(new Date('2026-11-06T06:00:00Z'), BASE)
    expect(mid).toBeGreaterThan(142000)
    expect(mid).toBeLessThan(147701)
  })

  it('en el futuro proyecta al ritmo de siempre', () => {
    const inAYear = new Date(ASOF.getTime() + 365.25 * 86_400_000)
    const pace = (147701 - 3) / ((ASOF.getTime() - BASE.purchaseDate.getTime()) / (365.25 * 86_400_000))
    expect(odometerAt(inAYear, BASE)).toBeCloseTo(147701 + pace, 0)
  })

  it('una lectura que retrocede no hace bajar el odometro', () => {
    const input = { ...BASE, readings: [{ date: new Date('2025-01-01T00:00:00Z'), mileage: 200000 }] }
    expect(odometerAt(new Date('2026-01-01T00:00:00Z'), input)).toBeGreaterThanOrEqual(200000)
  })
})

describe('valueOn', () => {
  it('el dia de la compra vale el precio de compra', () => {
    expect(valueOn(BASE.purchaseDate, BASE)).toBe(76750)
  })

  it('sin tasaciones, hoy vale lo que dice el modelo de mercado', () => {
    const model = marketValue(76750, BASE.purchaseDate, 147701, 0, [], ASOF).value
    expect(valueOn(ASOF, BASE)).toBeCloseTo(model, 6)
  })

  it('pasa exactamente por cada tasacion', () => {
    const input = withAppraisal(41000)
    expect(valueOn(new Date('2026-06-01T00:00:00Z'), input)).toBeCloseTo(41000, 6)
  })

  it('no salta al llegar a una tasacion', () => {
    const input = withAppraisal(41000)
    const before = valueOn(new Date('2026-05-31T00:00:00Z'), input)
    expect(Math.abs(before - 41000)).toBeLessThan(600)
  })

  it('entre la compra y la tasacion solo baja', () => {
    const input = withAppraisal(41000)
    let prev = Infinity
    for (let m = 0; m <= 37; m++) {
      const d = new Date(Date.UTC(2023, 4 + m, 1))
      const v = valueOn(d, input)
      expect(v).toBeLessThanOrEqual(prev + 1e-6)
      prev = v
    }
  })

  it('despues de la tasacion descuenta solo las millas recorridas', () => {
    const input = withAppraisal(41000)
    // De 130.000 a 147.701 a $0,12 la milla.
    expect(valueOn(ASOF, input)).toBeCloseTo(41000 - (147701 - 130000) * 0.12, 6)
  })
})

describe('valueSeries', () => {
  it('va de la compra a la proyeccion, en orden, pasando por la tasacion', () => {
    const series = valueSeries(withAppraisal(41000))
    expect(series[0]).toMatchObject({ kind: 'purchase', value: 76750 })
    expect(series.filter((p) => p.kind === 'projection')).toHaveLength(12)
    expect(series.find((p) => p.kind === 'appraisal')).toMatchObject({ value: 41000, source: 'Kelley Blue Book' })
    expect(series.filter((p) => p.kind === 'today')).toHaveLength(1)
    for (let i = 1; i < series.length; i++) {
      expect(series[i].date.getTime()).toBeGreaterThanOrEqual(series[i - 1].date.getTime())
    }
  })

  it('la proyeccion sigue bajando', () => {
    const series = valueSeries(BASE)
    const today = series.find((p) => p.kind === 'today')!.value
    const last = series[series.length - 1]
    expect(last.kind).toBe('projection')
    expect(last.value).toBeLessThan(today)
  })
})

describe('valueSummary', () => {
  const s = valueSummary(BASE)

  it('perdida = precio de compra menos valor actual', () => {
    expect(s.lost).toBeCloseTo(76750 - s.currentValue, 6)
    expect(s.pctLost).toBeCloseTo((s.lost / 76750) * 100, 6)
    expect(s.basis).toBe('estimate')
  })

  it('reparte la perdida entre los meses que lleva', () => {
    expect(s.monthsOwned).toBeGreaterThan(42)
    expect(s.monthsOwned).toBeLessThan(44)
    expect(s.monthlyLoss).toBeCloseTo(s.lost / s.monthsOwned, 6)
  })

  it('"este año" empieza el 1 de enero', () => {
    expect(s.yearStart.toISOString()).toBe('2026-01-01T00:00:00.000Z')
    expect(s.lostThisYear).toBeGreaterThan(0)
    expect(s.pctThisYear).toBeGreaterThan(0)
  })

  it('el año de la compra empieza en la compra', () => {
    const fresh = valueSummary({
      ...BASE,
      purchaseDate: new Date('2026-03-01T00:00:00Z'),
      purchaseMileage: 10,
      currentMileage: 12000,
      readings: [],
    })
    expect(fresh.yearStart.toISOString()).toBe('2026-03-01T00:00:00.000Z')
    expect(fresh.yearStartValue).toBe(76750)
  })

  it('con 41.000 mi/año vale menos que uno con uso normal', () => {
    expect(s.milesPerYear).toBeGreaterThan(40000)
    expect(s.vsExpected).toBeLessThan(0)
  })

  it('en 12 meses valdra menos que hoy', () => {
    expect(s.projectedValue12).toBeLessThan(s.currentValue)
  })

  it('con una tasacion reciente el valor es la tasacion', () => {
    const fresh = valueSummary({
      ...BASE,
      valuations: [{ date: new Date('2026-11-27T00:00:00Z'), value: 39500, mileage: 147500, source: 'Carvana' }],
    })
    expect(fresh.basis).toBe('appraisal')
    expect(fresh.anchor?.source).toBe('Carvana')
    expect(fresh.currentValue).toBeCloseTo(39500 - 201 * 0.12, 6)
  })
})

describe('valueAlerts', () => {
  it('dice cuanto perdio este año', () => {
    const alerts = valueAlerts(valueSummary(BASE), ASOF)
    expect(alerts[0].title).toMatch(/^Tu vehículo perdió .*% de valor este año$/)
    expect(alerts[0].detail).toMatch(/desde el 1 de enero/)
  })

  it('con mucho millaje avisa de que se deprecia mas de lo normal', () => {
    const alerts = valueAlerts(valueSummary(BASE), ASOF)
    const vs = alerts.find((a) => /promedio esperado/.test(a.title))
    expect(vs).toMatchObject({ level: 'warning', title: 'La depreciación está por encima del promedio esperado' })
    expect(vs!.detail).toMatch(/millaje/)
  })

  it('una tasacion alta da la buena noticia', () => {
    const s = valueSummary({
      ...BASE,
      currentMileage: 40000,
      readings: [],
      valuations: [{ date: new Date('2026-11-20T00:00:00Z'), value: 60000, mileage: 39900, source: 'KBB' }],
    })
    const vs = valueAlerts(s, ASOF).find((a) => /promedio esperado/.test(a.title))
    expect(vs).toMatchObject({ level: 'good', title: 'La depreciación está por debajo del promedio esperado' })
  })

  it('a las dos semanas del año todavia no hay nada que contar', () => {
    const jan3 = new Date('2027-01-03T00:00:00Z')
    const alerts = valueAlerts(valueSummary({ ...BASE, asOf: jan3, currentMileageDate: jan3 }), jan3)
    expect(alerts.some((a) => /este año/.test(a.title))).toBe(false)
  })
})

describe('classifyCostCategory', () => {
  it('reconoce las categorias reales de Venecoro', () => {
    expect(classifyCostCategory('Seguro Geico')).toBe('insurance')
    expect(classifyCostCategory('Mantenimiento')).toBe('maintenance')
    expect(classifyCostCategory('Repuestos')).toBe('maintenance')
    expect(classifyCostCategory('Vehiculo')).toBe('financing')
  })

  it('deja fuera lo que no es del vehiculo', () => {
    expect(classifyCostCategory('Salarios')).toBeNull()
    expect(classifyCostCategory('Taxes')).toBeNull()
    expect(classifyCostCategory('Permisos')).toBeNull()
    expect(classifyCostCategory('Otros')).toBeNull()
  })

  it('entiende acentos y otros nombres comunes', () => {
    expect(classifyCostCategory('Gasolina')).toBe('fuel')
    expect(classifyCostCategory('Peajes')).toBe('fees')
    expect(classifyCostCategory('Reparación')).toBe('maintenance')
  })
})

describe('ownershipCost', () => {
  const categories: CategorySpend[] = [
    { name: 'Seguro Geico', role: 'insurance', total: 40497, thisYear: 9369 },
    { name: 'Mantenimiento', role: 'maintenance', total: 12809.48, thisYear: 10886 },
    { name: 'Repuestos', role: 'maintenance', total: 173.05, thisYear: 173.05 },
    { name: 'Vehiculo', role: 'financing', total: 59201, thisYear: 11194 },
  ]
  const base = {
    depreciation: 44000,
    interestPaid: 15000,
    categories,
    expensesAttributed: true,
    serviceRecordsCost: { total: 425.01, thisYear: 425.01 },
    improvementsCost: { total: 4330, thisYear: 4330 },
    monthsOwned: 43,
    milesDriven: 147698,
  }

  it('suma depreciacion, intereses, seguro y mantenimiento', () => {
    const c = ownershipCost(base)
    expect(c.lines.map((l) => l.key)).toEqual(['depreciation', 'interest', 'insurance', 'maintenance'])
    expect(c.total).toBeCloseTo(44000 + 15000 + 40497 + 12809.48 + 173.05, 6)
    expect(c.perMonth).toBeCloseTo(c.total / 43, 6)
    expect(c.perMile).toBeCloseTo(c.total / 147698, 6)
  })

  it('no cuenta dos veces el motor: si los gastos traen el mantenimiento, mandan ellos', () => {
    const c = ownershipCost(base)
    expect(c.maintenanceSource).toBe('expenses')
    expect(c.lines.find((l) => l.key === 'maintenance')!.amount).toBeCloseTo(12982.53, 2)
  })

  it('las cuotas del carro no se suman: solo el interes', () => {
    const c = ownershipCost(base)
    expect(c.excludedFinancing).toEqual(['Vehiculo'])
    expect(c.total).toBeLessThan(44000 + 15000 + 40497 + 12982.53 + 1)
  })

  it('el gasto del año no lleva depreciacion ni cuotas', () => {
    expect(ownershipCost(base).spentThisYear).toBeCloseTo(9369 + 10886 + 173.05, 6)
  })

  it('sin gastos de mantenimiento usa el historial del taller y las mejoras', () => {
    const c = ownershipCost({ ...base, categories: categories.filter((x) => x.role !== 'maintenance') })
    expect(c.maintenanceSource).toBe('records')
    expect(c.lines.find((l) => l.key === 'maintenance')!.amount).toBeCloseTo(4755.01, 2)
  })

  it('con varios vehiculos en la empresa no reparte los gastos', () => {
    const c = ownershipCost({ ...base, expensesAttributed: false })
    expect(c.counted).toEqual([])
    expect(c.lines.some((l) => l.key === 'insurance')).toBe(false)
    expect(c.maintenanceSource).toBe('records')
  })
})
