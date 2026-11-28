/**
 * @jest-environment node
 */

/**
 * Todo lo que la pantalla del vehiculo muestra se puede corregir desde ella.
 *
 * Fallaba en tres sitios: no habia forma de dar de alta un vehiculo desde que
 * se rediseño la pantalla, los datos de la compra no se podian cambiar, y
 * guardar el prestamo desde Editar borraba lo que el formulario no mostraba.
 * Base simulada: aqui no se toca ninguna base de verdad.
 */

const mockDb = {
  companyUser: { findFirst: jest.fn() },
  asset: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn() },
  assetLoan: { findUnique: jest.fn(), upsert: jest.fn() },
  assetImprovement: { findUnique: jest.fn(), update: jest.fn() },
  assetValuation: { findUnique: jest.fn(), update: jest.fn() },
  vehicleServiceRecord: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
}

jest.mock('next-auth', () => ({ getServerSession: jest.fn(async () => ({ user: { id: 'u1' } })) }))
jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('@/lib/prisma', () => ({
  get prisma() {
    return mockDb
  },
}))
jest.mock('@/lib/vehicle-alerts-service', () => ({ runOilChangeAlerts: jest.fn(async () => undefined) }))

import { NextRequest } from 'next/server'
import { PUT as putLoan } from '@/app/api/accounting/vehicle-economics/loan/route'
import { POST as postAsset } from '@/app/api/accounting/assets/route'
import { PUT as putAsset } from '@/app/api/accounting/assets/[id]/route'
import { PUT as putImprovement } from '@/app/api/accounting/vehicle-economics/improvements/route'
import { PUT as putValuation } from '@/app/api/accounting/vehicle-economics/valuations/route'
import { PATCH as patchRecord } from '@/app/api/accounting/vehicle-maintenance/records/route'

const EMPRESA = 'venecoro'
const req = (method: string, body: unknown) =>
  new NextRequest('http://localhost/api', { method, body: JSON.stringify(body) })

const SUBURBAN = {
  id: 'suburban',
  companyId: EMPRESA,
  name: 'Chevrolet Suburban 2023',
  purchasePrice: 76750,
  purchaseDate: new Date('2023-04-30T00:00:00Z'),
  salvageValue: 15350,
  usefulLife: 10,
  purchaseMileage: 3,
  currentMileage: 147701,
  lastMileageUpdate: new Date('2026-11-20T00:00:00Z'),
  estimatedLifetimeMiles: 200000,
  yearModel: 2023,
  vin: '1GNSCBKD8PR351862',
  description: null,
  status: 'ACTIVE',
}

beforeEach(() => {
  jest.clearAllMocks()
  mockDb.companyUser.findFirst.mockResolvedValue({ id: 'miembro' })
  mockDb.asset.findUnique.mockResolvedValue(SUBURBAN)
  mockDb.asset.findFirst.mockResolvedValue(SUBURBAN)
  mockDb.asset.update.mockImplementation(async ({ data }) => ({ ...SUBURBAN, ...data }))
  mockDb.asset.create.mockImplementation(async ({ data }) => ({ id: 'nuevo', ...data }))
})

describe('prestamo: guardar desde Editar', () => {
  const contrato = { assetId: 'suburban', amountFinanced: 62750.7, apr: 8.9, termMonths: 75 }

  beforeEach(() => {
    mockDb.assetLoan.findUnique.mockResolvedValue({
      firstPaymentDate: new Date('2023-06-14T00:00:00Z'),
      maturityDate: new Date('2029-09-14T00:00:00Z'),
      statementDate: new Date('2026-09-01T00:00:00Z'),
      payoffDate: new Date('2026-09-21T22:16:43Z'),
      notes: 'Contrato LAW 553-FL-ARB',
    })
    mockDb.assetLoan.upsert.mockImplementation(async ({ update }) => update)
  })

  it('no borra lo que el formulario no muestra', async () => {
    await putLoan(req('PUT', { ...contrato, lender: 'GM Financial' }))
    const { update } = mockDb.assetLoan.upsert.mock.calls[0][0]

    expect(update.lender).toBe('GM Financial')
    // Ni la primera cuota, ni el estado de cuenta, ni las notas viajan en el
    // formulario: no se pueden poner a null por guardarlo.
    expect(update).not.toHaveProperty('firstPaymentDate')
    expect(update).not.toHaveProperty('statementDate')
    expect(update).not.toHaveProperty('notes')
    expect(update).not.toHaveProperty('paymentsRemaining')
  })

  it('vaciar un campo a proposito si lo borra', async () => {
    await putLoan(req('PUT', { ...contrato, interestPaidLast12: null }))
    expect(mockDb.assetLoan.upsert.mock.calls[0][0].update.interestPaidLast12).toBeNull()
  })

  it('los pagos hechos se guardan como restantes a la fecha del banco', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-28T15:00:00Z'))
    try {
      await putLoan(req('PUT', { ...contrato, paymentsMade: 41, payoffDate: '2026-09-21' }))
    } finally {
      jest.useRealTimers()
    }
    // 41 hechos hoy = 34 restantes; el 21 de septiembre eran 36.
    expect(mockDb.assetLoan.upsert.mock.calls[0][0].update.paymentsRemaining).toBe(36)
  })

  it('rechaza mas pagos hechos que el plazo', async () => {
    const res = await putLoan(req('PUT', { ...contrato, paymentsMade: 80 }))
    expect(res.status).toBe(400)
    expect(mockDb.assetLoan.upsert).not.toHaveBeenCalled()
  })
})

describe('alta de un vehiculo', () => {
  const nuevo = {
    companyId: EMPRESA,
    name: 'Ford F-150',
    category: 'VEHICLE',
    purchaseDate: '2025-02-10',
    purchasePrice: 52000,
    purchaseMileage: 12,
    currentMileage: 18000,
  }

  it('lo crea con el siguiente numero de activo, contando como numeros', async () => {
    mockDb.asset.findMany.mockResolvedValue([{ assetNumber: 'ASSET-9' }, { assetNumber: 'ASSET-10' }])
    const res = await postAsset(req('POST', nuevo))

    expect(res.status).toBe(201)
    const { data } = mockDb.asset.create.mock.calls[0][0]
    expect(data.assetNumber).toBe('ASSET-11')
    expect(data.companyId).toBe(EMPRESA)
    expect(data.category).toBe('VEHICLE')
    expect(data.purchasePrice).toBe(52000)
    expect(data.usefulLife).toBe(5)
  })

  it('sin precio no se crea, con un motivo legible', async () => {
    mockDb.asset.findMany.mockResolvedValue([])
    const res = await postAsset(req('POST', { ...nuevo, purchasePrice: '' }))

    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/precio/)
    expect(mockDb.asset.create).not.toHaveBeenCalled()
  })

  it('el odometro de hoy no puede ser menor que el de la compra', async () => {
    mockDb.asset.findMany.mockResolvedValue([])
    const res = await postAsset(req('POST', { ...nuevo, purchaseMileage: 20000, currentMileage: 100 }))
    expect(res.status).toBe(400)
  })
})

describe('datos de la compra', () => {
  const put = (body: unknown) => putAsset(req('PUT', body), { params: { id: 'suburban' } })

  it('corrige el precio y la fecha, y recalcula los libros con ellos', async () => {
    const res = await put({ purchasePrice: 76000, purchaseDate: '2023-05-02' })

    expect(res.status).toBe(200)
    const { data } = mockDb.asset.update.mock.calls[0][0]
    expect(data.purchasePrice).toBe(76000)
    expect(data.purchaseDate.toISOString().slice(0, 10)).toBe('2023-05-02')
    expect(data.bookValue).toBeLessThan(76000)
  })

  it('un residual mayor que el precio no entra', async () => {
    const res = await put({ salvageValue: 90000 })
    expect(res.status).toBe(400)
    expect(mockDb.asset.update).not.toHaveBeenCalled()
  })

  it('vaciar el VIN lo borra; el resto se queda', async () => {
    await put({ vin: null })
    const { data } = mockDb.asset.update.mock.calls[0][0]
    expect(data.vin).toBeNull()
    expect(data.name).toBe(SUBURBAN.name)
    expect(data.currentMileage).toBe(SUBURBAN.currentMileage)
  })

  it('el odometro de la compra no puede pasar al de hoy', async () => {
    const res = await put({ purchaseMileage: 200000 })
    expect(res.status).toBe(400)
  })
})

describe('mejoras, tasaciones y servicios', () => {
  it('corregir el motor solo toca lo que llega, y se puede vaciar un dato', async () => {
    mockDb.assetImprovement.findUnique.mockResolvedValue({ assetId: 'suburban' })
    mockDb.assetImprovement.update.mockImplementation(async ({ data }) => data)

    const res = await putImprovement(req('PUT', { id: 'motor', mileageAtImprovement: 120500, componentMiles: null }))

    expect(res.status).toBe(200)
    expect(mockDb.assetImprovement.update.mock.calls[0][0].data).toEqual({
      mileageAtImprovement: 120500,
      componentMiles: null,
    })
  })

  it('la tasacion se corrige en el vehiculo de la fila, no en el que diga el cuerpo', async () => {
    mockDb.assetValuation.findUnique.mockResolvedValue({ assetId: 'suburban' })
    mockDb.assetValuation.update.mockImplementation(async ({ data }) => data)
    mockDb.vehicleServiceRecord.findFirst.mockResolvedValue(null)

    const res = await putValuation(
      req('PUT', {
        id: 'tasacion-1',
        assetId: 'otro-vehiculo',
        source: 'Kelley Blue Book',
        value: 41500,
        mileage: 147701,
        date: '2026-11-28',
      })
    )

    expect(res.status).toBe(200)
    expect(mockDb.asset.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'suburban' } }))
    expect(mockDb.assetValuation.update.mock.calls[0][0].data.value).toBe(41500)
  })

  it('corregir un servicio no choca consigo mismo', async () => {
    mockDb.vehicleServiceRecord.findUnique.mockResolvedValue({ assetId: 'suburban', type: 'OIL_CHANGE' })
    mockDb.vehicleServiceRecord.findFirst.mockResolvedValue(null)
    mockDb.vehicleServiceRecord.update.mockImplementation(async ({ data }) => data)

    const res = await patchRecord(
      req('PATCH', { id: 'servicio-1', odometer: 140210, date: '2026-08-02', types: ['OIL_CHANGE'] })
    )

    expect(res.status).toBe(200)
    for (const [args] of mockDb.vehicleServiceRecord.findFirst.mock.calls) {
      expect(args.where.id).toEqual({ not: 'servicio-1' })
    }
    expect(mockDb.vehicleServiceRecord.update.mock.calls[0][0].data.odometer).toBe(140210)
  })
})
