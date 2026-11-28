import { cleanLabel, searchNav, type NavSection } from '@/lib/nav-search'

/**
 * El buscador de Ctrl+K: encuentra pantallas por su nombre, su descripcion o
 * su seccion, sin importar acentos ni mayusculas.
 */

const SECCIONES: NavSection<string>[] = [
  {
    id: 'accounting',
    name: 'Vehiculo detalles',
    icon: 'car',
    submenus: [
      { name: '🚗 Depreciación de Activos', href: '/company/accounting/depreciation', description: 'Calcular depreciación de vehículos y activos' },
      { name: '🛢️ Control de Millas', href: '/company/accounting/mileage-control', description: 'Cambios de aceite y mantenimiento por millas' },
    ],
  },
  {
    id: 'invoicing',
    name: 'Facturación',
    icon: 'file',
    submenus: [
      { name: 'Facturas', href: '/company/invoicing/invoices', description: 'Crear y gestionar facturas' },
      { name: 'Cotizaciones', href: '/company/invoicing/estimates', description: 'Presupuestos y cotizaciones' },
    ],
  },
  {
    id: 'expenses',
    name: 'Gastos',
    icon: 'receipt',
    submenus: [
      { name: 'Gastos', href: '/company/expenses/list', description: 'Registro y seguimiento' },
      // La misma pantalla en dos secciones solo debe salir una vez.
      { name: 'Facturas', href: '/company/invoicing/invoices' },
    ],
  },
]

const hrefs = (q: string) => searchNav(SECCIONES, q).map((m) => m.item.href)

describe('cleanLabel', () => {
  it('quita el emoji decorativo del principio', () => {
    expect(cleanLabel('🚗 Depreciación de Activos')).toBe('Depreciación de Activos')
    expect(cleanLabel('🛢️ Control de Millas')).toBe('Control de Millas')
    expect(cleanLabel('Facturas')).toBe('Facturas')
  })
})

describe('searchNav', () => {
  it('sin busqueda devuelve todo en el orden del menu, sin repetir pantallas', () => {
    expect(hrefs('')).toEqual([
      '/company/accounting/depreciation',
      '/company/accounting/mileage-control',
      '/company/invoicing/invoices',
      '/company/invoicing/estimates',
      '/company/expenses/list',
    ])
  })

  it('no distingue acentos ni mayusculas', () => {
    expect(hrefs('DEPRECIACION')).toEqual(['/company/accounting/depreciation'])
    expect(hrefs('millas')[0]).toBe('/company/accounting/mileage-control')
  })

  it('el nombre pesa mas que la descripcion', () => {
    // "facturas" esta en el nombre de Facturas y en la descripcion de nada mas.
    expect(hrefs('factura')[0]).toBe('/company/invoicing/invoices')
    // "presupuestos" solo aparece en la descripcion de Cotizaciones.
    expect(hrefs('presupuestos')).toEqual(['/company/invoicing/estimates'])
  })

  it('encuentra por el nombre de la seccion', () => {
    expect(hrefs('vehiculo')).toEqual(
      expect.arrayContaining(['/company/accounting/depreciation', '/company/accounting/mileage-control'])
    )
  })

  it('con varias palabras tienen que estar todas', () => {
    expect(hrefs('control aceite')).toEqual(['/company/accounting/mileage-control'])
    expect(hrefs('control facturas')).toEqual([])
  })

  it('devuelve la etiqueta limpia para mostrarla', () => {
    expect(searchNav(SECCIONES, 'millas')[0].label).toBe('Control de Millas')
  })
})
