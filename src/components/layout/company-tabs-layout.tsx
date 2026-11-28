'use client'

import { useCompany } from '@/contexts/CompanyContext'
import { cn } from '@/lib/utils'
import {
    Activity,
    AlertTriangle,
    ArrowLeftRight,
    Bell,
    Building2,
    Car,
    Check,
    CheckCircle,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    ChevronsUpDown,
    ExternalLink,
    FileCheck,
    FileText,
    HelpCircle,
    Home,
    Info,
    Landmark,
    LayoutDashboard,
    LineChart,
    Menu,
    PieChart,
    Plus,
    Receipt,
    Search,
    Server,
    Settings,
    Sparkles,
    Users,
    Wrench,
    X
} from 'lucide-react'
import { useSession } from 'next-auth/react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CommandPalette, type PaletteAction } from '@/components/layout/command-palette'
import { cleanLabel } from '@/lib/nav-search'

interface SubMenuItem {
  name: string
  href: string
  description?: string
}

interface TabSection {
  id: string
  name: string
  icon: any
  color: string
  submenus: SubMenuItem[]
}

const tabSections: TabSection[] = [
  {
    id: 'dashboard',
    name: 'Dashboard',
    icon: LayoutDashboard,
    color: 'blue',
    submenus: [
      { name: 'Resumen General', href: '/company/dashboard', description: 'Vista general del negocio' },
      { name: 'Métricas Clave', href: '/company/dashboard/metrics', description: 'KPIs y estadísticas' }
    ]
  },
  {
    id: 'accounting',
    // La seccion se llamaba "Contabilidad" y agrupaba siete herramientas
    // contables generales. Se reduce a la depreciacion de vehiculos, que es lo
    // que se usa, y pasa a llamarse por lo que de verdad contiene.
    //
    // Las paginas de las entradas retiradas -- chart-of-accounts,
    // transactions, mass-reclassification, reconciliation, journal-entries y
    // bank-sync -- NO se han borrado: siguen existiendo y son accesibles por
    // URL directa. Solo se han quitado de la navegacion, asi que devolver
    // cualquiera de ellas es anadir de nuevo su linea aqui.
    name: 'Vehiculo detalles',
    icon: Car,
    color: 'green',
    submenus: [
      { name: '🚗 Depreciación de Activos', href: '/company/accounting/depreciation', description: 'Calcular depreciación de vehículos y activos' },
      { name: '🛢️ Control de Millas', href: '/company/accounting/mileage-control', description: 'Cambios de aceite y mantenimiento por millas' }
    ]
  },
  {
    id: 'invoicing',
    name: 'Facturación',
    icon: FileText,
    color: 'purple',
    submenus: [
      { name: 'Facturas', href: '/company/invoicing/invoices', description: 'Crear y gestionar facturas' },
      { name: 'Links de Pago', href: '/company/invoicing/payment-links', description: 'URLs únicas para cobros' },
      { name: 'Facturas Recurrentes', href: '/company/invoicing/recurring', description: 'Facturación automática periódica' },
      { name: 'Cotizaciones', href: '/company/invoicing/estimates', description: 'Presupuestos y cotizaciones' },
      { name: 'Recordatorios', href: '/company/invoicing/reminders', description: 'Pagos pendientes automáticos' },
      { name: 'Pagos Recibidos', href: '/company/invoicing/payments', description: 'Registro de cobros' }
    ]
  },
  {
    id: 'expenses',
    name: 'Gastos',
    icon: Receipt,
    color: 'red',
    submenus: [
      { name: 'Gastos', href: '/company/expenses/list', description: 'Registro y seguimiento' },
      { name: 'Captura de Recibos', href: '/company/expenses/receipts', description: 'Subir y digitalizar recibos' },
      { name: 'Categorías', href: '/company/expenses/categories', description: 'Clasificación de gastos' },
      { name: 'Gastos Deducibles', href: '/company/expenses/tax-deductible', description: 'Para declaración fiscal' },
      { name: 'Tarjetas Corporativas', href: '/company/expenses/corporate-cards', description: 'Sincronizar tarjetas empresa' }
    ]
  },
  {
    id: 'transactions',
    name: 'Transacciones',
    icon: ArrowLeftRight,
    color: 'emerald',
    submenus: [
      { name: 'Todas las Transacciones', href: '/company/transactions', description: 'Ingresos y gastos registrados por AI' },
    ]
  },
  // {
  //   id: 'inventory',
  //   name: 'Inventario',
  //   icon: Package,
  //   color: 'orange',
  //   submenus: [
  //     { name: 'Productos', href: '/company/inventory/products', description: 'Catálogo de productos/servicios' },
  //     { name: 'Seguimiento en Tiempo Real', href: '/company/inventory/tracking', description: 'Stock disponible' },
  //     { name: 'Ajustes de Inventario', href: '/company/inventory/adjustments', description: 'Correcciones y ajustes' },
  //     { name: 'Órdenes de Compra', href: '/company/inventory/purchase-orders', description: 'Compras a proveedores' },
  //     { name: 'Reportes de Inventario', href: '/company/inventory/reports', description: 'Análisis de stock' }
  //   ]
  // },
  {
    id: 'profitability',
    name: 'Rentabilidad',
    icon: LineChart,
    color: 'cyan',
    submenus: [
      { name: 'Ganancias por Año', href: '/company/profitability', description: 'Ganancias con salarios o sin salarios' },
    ]
  },
  {
    id: 'banking',
    name: 'Banca',
    icon: Landmark,
    color: 'blue',
    submenus: [
      { name: 'Cuentas Bancarias', href: '/company/banking/accounts', description: 'Gestión de cuentas' },
      { name: 'Transacciones', href: '/company/banking/transactions', description: 'Movimientos bancarios' },
      { name: 'Transferencias', href: '/company/banking/transfers', description: 'Entre cuentas' },
      { name: 'Conciliación', href: '/company/banking/reconciliation', description: 'Cuadrar saldos' },
      { name: '🔄 Reglas Bancarias', href: '/company/banking/rules', description: 'Auto-categorizar transacciones' },
      { name: '📦 Operaciones en Lote', href: '/company/banking/batch', description: 'Procesar múltiples transacciones' }
    ]
  },
  {
    id: 'reports',
    name: 'Reportes',
    icon: PieChart,
    color: 'teal',
    submenus: [
      { name: 'Pérdidas y Ganancias', href: '/company/reports/profit-loss', description: 'Estado de resultados' },
      { name: 'Balance General', href: '/company/reports/balance-sheet', description: 'Activos, pasivos y capital' },
      { name: 'Flujo de Caja', href: '/company/reports/cash-flow', description: 'Entradas y salidas' },
      { name: '📖 Mayor Analítico', href: '/company/reports/advanced?type=analytical-ledger', description: 'Detalle de cuenta contable' },
      { name: '⚖️ Balance de Comprobación', href: '/company/reports/advanced?type=trial-balance', description: 'Verificación de saldos' },
      { name: '📒 Libro Diario Legal', href: '/company/reports/advanced?type=legal-journal', description: 'Asientos contables oficiales' },
      { name: '📊 TPARS', href: '/company/reports/tpars', description: 'Reporte anual de pagos gravables' },
      { name: '📁 Grupos de Reportes', href: '/company/reports/groups', description: 'Organizar reportes' },
      { name: 'Reportes por Impuestos', href: '/company/reports/tax-reports', description: 'Para declaraciones' },
      { name: 'Reportes Personalizados', href: '/company/reports/custom', description: 'Crear reportes a medida' },
      { name: 'Envío Automático', href: '/company/reports/scheduled', description: 'Programar reportes' }
    ]
  },
  {
    id: 'taxes',
    name: 'Impuestos',
    icon: FileCheck,
    color: 'yellow',
    submenus: [
      { name: 'Form 1040 (Individual)', href: '/company/taxes/form-1040', description: 'Declaración de impuestos individual' },
      { name: '📋 Paquete Formularios IRS', href: '/company/taxes/irs-forms', description: '8879, Sch A/C/SE, 5329, 8995, 8962, 8396, 4562' },
      { name: 'Información Fiscal', href: '/company/taxes/info', description: 'Configuración tributaria' },
      { name: 'Gastos Deducibles', href: '/company/taxes/deductions', description: 'Deducciones fiscales' },
      { name: 'Estimación de Impuestos', href: '/company/taxes/estimates', description: 'Calcular impuestos' },
      { name: 'Exportar para Contador', href: '/company/taxes/export', description: 'Datos para declaración' },
      { name: 'Integración TurboTax', href: '/company/taxes/turbotax', description: 'Conectar con TurboTax' }
    ]
  },
  {
    id: 'tools',
    name: 'Herramientas',
    icon: Wrench,
    color: 'slate',
    submenus: [
      { name: '📊 Gestor de Excel', href: '/company/tools/excel-manager', description: 'Cargar, analizar y gestionar archivos Excel' },
      { name: 'Importar Datos', href: '/company/tools/import', description: 'Importar desde otros sistemas' },
      { name: 'Exportar Datos', href: '/company/tools/export', description: 'Exportar información' },
      { name: '📧 Bandeja de Email', href: '/company/documents/inbox', description: 'Recibir docs por email' },
      { name: 'Upload Documentos', href: '/company/documents/upload', description: 'Subir documentos' }
    ]
  },
  {
    id: 'devops',
    name: 'DevOps',
    icon: Server,
    color: 'cyan',
    submenus: [
      { name: '🖥️ Terminal', href: '/company/devops', description: 'Terminal de comandos' },
      { name: '🔍 SonarQube', href: '/company/devops?tab=sonarqube', description: 'Análisis de código' },
      { name: '📊 Prometheus', href: '/company/devops?tab=prometheus', description: 'Métricas en tiempo real' }
    ]
  },
  {
    id: 'settings',
    name: 'Configuración',
    icon: Settings,
    color: 'gray',
    submenus: [
      { name: 'Empresa', href: '/company/settings/company', description: 'Información de la empresa' },
      { name: 'Multi-Empresa', href: '/company/settings/multi-company', description: 'Gestionar varias empresas' },
      { name: 'Usuarios y Permisos', href: '/company/settings/users', description: 'Control de accesos' },
      { name: 'Integraciones', href: '/company/settings/integrations', description: 'Apps conectadas' },
      { name: 'Multimoneda', href: '/company/settings/currency', description: 'Tipos de cambio' },
      { name: 'Facturación', href: '/company/settings/invoicing', description: 'Configurar facturas' },
      { name: '📋 Plantillas de Facturas', href: '/company/settings/invoicing/templates', description: 'Personalizar plantillas' },
      { name: '🏷️ Seguimiento (Clases)', href: '/company/settings/tracking', description: 'Clases y ubicaciones' },
      { name: 'Seguridad', href: '/company/settings/security', description: 'Protección de datos' },
      { name: 'Backups', href: '/company/settings/backups', description: 'Respaldos automáticos' }
    ]
  }
]

/** Lo que pinta la campana. Traduce la forma de la API a la que ya usaba el menu. */
interface UiNotification {
  id: string
  title: string
  description: string
  time: string
  type: 'warning' | 'success' | 'info'
  read: boolean
  link: string | null
}

function toUiNotification(n: {
  id: string
  title: string
  body: string
  level: string
  link: string | null
  readAt: string | null
  createdAt: string
}): UiNotification {
  return {
    id: n.id,
    title: n.title,
    description: n.body,
    time: relativeTime(n.createdAt),
    // El menu solo tiene tres estilos; 'danger' comparte el de aviso.
    type: n.level === 'info' ? 'info' : 'warning',
    read: n.readAt != null,
    link: n.link,
  }
}

function relativeTime(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'ahora'
  if (mins < 60) return `hace ${mins} min`
  const horas = Math.floor(mins / 60)
  if (horas < 24) return `hace ${horas} h`
  const dias = Math.floor(horas / 24)
  return dias === 1 ? 'ayer' : `hace ${dias} días`
}


/** Iniciales con degradado de marca, o el logo si la empresa tiene uno. */
function CompanyAvatar({
  name,
  logo,
  className,
}: Readonly<{ name: string; logo?: string; className?: string }>) {
  if (logo) {
    return (
      <Image
        src={logo}
        alt={name}
        width={40}
        height={40}
        className={cn('flex-shrink-0 rounded-xl object-cover', className)}
      />
    )
  }
  return (
    <div
      className={cn(
        'flex flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#38b628] to-[#0f7a0a] font-bold text-white shadow-sm shadow-green-900/20 ring-1 ring-inset ring-white/20',
        className
      )}
    >
      {name.slice(0, 2).toUpperCase()}
    </div>
  )
}

const iconButton =
  'relative inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2CA01C]/40 md:h-10 md:w-10'

const menuPanel =
  'absolute top-full z-50 mt-2 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-xl shadow-slate-900/10 animate-in fade-in slide-in-from-top-1 duration-150'

const menuHeading = 'px-2.5 pb-1.5 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400'

export default function CompanyTabsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { activeCompany, companies, setActiveCompany } = useCompany()
  const { data: session } = useSession()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()

  // Filtrar las secciones de tabs basado en el rol del usuario
  const filteredTabSections = tabSections.filter(tab => {
    // Mostrar DevOps solo si el usuario es DEVELOPER
    if (tab.id === 'devops') {
      return session?.user?.role === 'DEVELOPER'
    }
    return true
  })

  // Construir la URL completa con query params para comparar
  const currentUrl = searchParams.toString()
    ? `${pathname}?${searchParams.toString()}`
    : pathname

  // Mapa de rutas especiales que no coinciden con el patrón /company/{tabId}
  // pero pertenecen a un tab específico
  const specialRouteMappings: { [key: string]: string } = {
    '/company/documents': 'tools'  // Bandeja email, docs, etc. ahora en Herramientas
  }

  // Detectar la pestaña activa según la URL (ANTES del return condicional)
  const findCurrentTab = () => {
    // Primero verificar rutas especiales
    for (const [routePrefix, tabId] of Object.entries(specialRouteMappings)) {
      if (pathname?.startsWith(routePrefix)) {
        return filteredTabSections.find(tab => tab.id === tabId)
      }
    }
    // Luego buscar por el patrón estándar /company/{tabId}
    return filteredTabSections.find(tab => pathname?.startsWith(`/company/${tab.id}`))
  }

  const currentTab = findCurrentTab() || filteredTabSections[0]

  const currentTabId = currentTab?.id || 'dashboard'

  const [activeTab, setActiveTab] = useState<string>(currentTabId)
  const [showSubmenu, setShowSubmenu] = useState<{[key: string]: boolean}>({ [currentTabId]: true })
  const [showCreateMenu, setShowCreateMenu] = useState(false)
  const [showCompanyMenu, setShowCompanyMenu] = useState(false)
  const [showPalette, setShowPalette] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [showMobileMenu, setShowMobileMenu] = useState(false)
  const [mobileExpandedTab, setMobileExpandedTab] = useState<string | null>(currentTabId)
  // ⌘K en Mac y Ctrl K en el resto. Se decide al montar: en el servidor no
  // hay navigator y la primera pintura tiene que coincidir.
  const [isMac, setIsMac] = useState(false)

  // Lo que se puede crear desde "+ Nuevo" (y desde el buscador).
  const quickCreateItems: PaletteAction[] = [
    { name: 'Factura', description: 'Cobrar a un cliente', href: '/company/invoicing/invoices/new', icon: FileText, tone: 'bg-blue-50 text-blue-600' },
    { name: 'Gasto', description: 'Registrar un pago o un recibo', href: '/company/expenses/new', icon: Receipt, tone: 'bg-rose-50 text-rose-600' },
    { name: 'Vehículo', description: 'Valor, préstamo y millas', href: '/company/accounting/depreciation', icon: Car, tone: 'bg-indigo-50 text-indigo-600' },
  ]

  // Avisos reales de /api/notifications. Antes esto era un array vacio fijo:
  // la campana existia pero no podia encenderse nunca.
  const [notifications, setNotifications] = useState<UiNotification[]>([])

  const loadNotifications = async () => {
    try {
      const res = await fetch('/api/notifications')
      if (!res.ok) return
      const data = await res.json()
      setNotifications((data.notifications ?? []).map(toUiNotification))
    } catch {
      // La campana es accesoria: si falla, no se rompe la pantalla entera.
    }
  }

  useEffect(() => {
    if (!session?.user) return
    loadNotifications()
    // Se refresca cada pocos minutos para que un aviso creado por el trabajo
    // diario aparezca sin tener que recargar la pagina.
    const t = setInterval(loadNotifications, 5 * 60 * 1000)
    return () => clearInterval(t)
  }, [session?.user])

  const openNotification = async (notif: UiNotification) => {
    setShowNotifications(false)
    setNotifications((prev) =>
      prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
    )
    try {
      await fetch('/api/notifications', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: notif.id }),
      })
    } catch {
      // Marcar como leido es cosmetico; si falla, el aviso sigue ahi.
    }
    if (notif.link) router.push(notif.link)
  }

  const shortcut = isMac ? '⌘K' : 'Ctrl+K'

  // Menu de ayuda. La primera entrada abre el buscador: es el atajo que mas
  // tiempo ahorra y no se descubre solo.
  const helpItems: { name: string; description: string; icon: typeof HelpCircle; onClick?: () => void }[] = [
    { name: 'Buscar cualquier pantalla', description: `Pulsa ${shortcut} desde donde estés`, icon: Search, onClick: () => setShowPalette(true) },
    { name: 'Centro de ayuda', description: 'Artículos y guías', icon: HelpCircle },
    { name: 'Video tutoriales', description: 'Aprende paso a paso', icon: Activity },
    { name: 'Contactar soporte', description: 'Habla con el equipo', icon: Users },
    { name: 'Novedades', description: 'Lo último que se ha añadido', icon: Sparkles },
  ]

  const closeMenus = () => {
    setShowCreateMenu(false)
    setShowCompanyMenu(false)
    setShowHelp(false)
    setShowNotifications(false)
  }

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent))
  }, [])

  // Ctrl+K / ⌘K abre el buscador desde cualquier pantalla; Esc cierra los menus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setShowPalette((v) => !v)
      } else if (e.key === 'Escape') {
        setShowCreateMenu(false)
        setShowCompanyMenu(false)
        setShowHelp(false)
        setShowNotifications(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Barra de secciones: once pestañas no caben en todas las pantallas. Si
  // sobran, los bordes se difuminan y aparecen flechas, y la pestaña activa se
  // centra para que nunca quede escondida.
  const tabsRef = useRef<HTMLDivElement>(null)
  const [tabEdges, setTabEdges] = useState({ left: false, right: false })

  const updateTabEdges = useCallback(() => {
    const el = tabsRef.current
    if (!el) return
    const left = el.scrollLeft > 4
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
    setTabEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
  }, [])

  useEffect(() => {
    const el = tabsRef.current
    if (!el) return
    const activeEl = el.querySelector<HTMLElement>('[data-active="true"]')
    if (activeEl) {
      const hidden =
        activeEl.offsetLeft < el.scrollLeft ||
        activeEl.offsetLeft + activeEl.offsetWidth > el.scrollLeft + el.clientWidth
      if (hidden) el.scrollLeft = activeEl.offsetLeft - (el.clientWidth - activeEl.offsetWidth) / 2
    }
    updateTabEdges()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(updateTabEdges)
    ro.observe(el)
    return () => ro.disconnect()
  }, [activeCompany, currentTabId, updateTabEdges])

  const scrollTabs = (dir: 1 | -1) => tabsRef.current?.scrollBy({ left: dir * 280, behavior: 'smooth' })

  const activeSection = filteredTabSections.find(tab => tab.id === activeTab) || currentTab || filteredTabSections[0]

  // Encontrar el submenu actual para breadcrumbs
  const findCurrentSubmenu = () => {
    for (const tab of filteredTabSections) {
      const submenu = tab.submenus.find(sub =>
        currentUrl === sub.href || pathname === sub.href || pathname?.startsWith(sub.href.split('?')[0])
      )
      if (submenu) {
        return { tab, submenu }
      }
    }
    return null
  }

  const currentBreadcrumb = findCurrentSubmenu()

  // Sincronizar activeTab con la URL actual cuando cambia la ruta
  useEffect(() => {
    // Solo sincronizar si la URL cambió a un tab diferente
    if (currentTabId !== activeTab) {
      setActiveTab(currentTabId)
      setShowSubmenu({ [currentTabId]: true })
      setMobileExpandedTab(currentTabId)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTabId]) // Solo depende de currentTabId, NO de activeTab (intencional para evitar loop)

  // Función para cambiar de categoría y navegar al primer submenú
  const handleTabChange = (tab: TabSection) => {
    // Si es la misma pestaña, solo toggle el submenú
    if (activeTab === tab.id) {
      setShowSubmenu(prev => ({ ...prev, [tab.id]: !prev[tab.id] }))
      return
    }

    // Cambiar a la nueva pestaña
    setActiveTab(tab.id)
    setShowSubmenu({ [tab.id]: true })

    // Navegar automáticamente al primer submenú de esa categoría
    if (tab.submenus.length > 0) {
      router.push(tab.submenus[0].href)
    }
  }

  // Return condicional DESPUÉS de todos los hooks
  if (!activeCompany) {
    return (
      <div className="min-h-screen bg-[#F4F5F8] flex items-center justify-center">
        <div className="text-center qb-animate-fade-in">
          <div className="w-20 h-20 rounded-2xl bg-[#0D2942] flex items-center justify-center mx-auto mb-6">
            <Building2 className="w-10 h-10 text-white" />
          </div>
          <h2 className="text-2xl font-bold text-[#0D2942] mb-2">
            Select a Company
          </h2>
          <p className="text-gray-500">
            Use the selector in the sidebar to choose a company
          </p>
        </div>
      </div>
    )
  }

  const unread = notifications.filter((n) => !n.read).length

  return (
    <div className="min-h-screen bg-[#F4F5F8]">
      {showPalette && (
        <CommandPalette
          sections={filteredTabSections}
          actions={quickCreateItems}
          onClose={() => setShowPalette(false)}
        />
      )}

      {/* Mobile Menu Overlay */}
      {showMobileMenu && (
        <div className="fixed inset-0 z-50 lg:hidden">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-150"
            onClick={() => setShowMobileMenu(false)}
            aria-hidden="true"
          />

          {/* Sidebar */}
          <div className="fixed inset-y-0 left-0 flex w-[85%] max-w-sm flex-col bg-white shadow-2xl animate-in slide-in-from-left duration-200">
            {/* Header */}
            <div className="flex flex-shrink-0 items-center justify-between border-b border-slate-200/80 p-4">
              <div className="flex min-w-0 items-center gap-3">
                <CompanyAvatar name={activeCompany.name} logo={activeCompany.logo} className="h-10 w-10 text-sm" />
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase leading-none tracking-wider text-slate-400">Empresa</p>
                  <h3 className="mt-1 truncate text-sm font-bold text-slate-900">{activeCompany.name}</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileMenu(false)}
                className={iconButton}
                aria-label="Cerrar el menú"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Buscador y acciones rapidas */}
            <div className="flex-shrink-0 space-y-3 border-b border-slate-200/80 bg-slate-50/70 p-3">
              <button
                type="button"
                onClick={() => {
                  setShowMobileMenu(false)
                  setShowPalette(true)
                }}
                className="flex h-10 w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-400"
              >
                <Search className="h-4 w-4" />
                Buscar pantallas y acciones…
              </button>
              <div className="grid grid-cols-3 gap-2">
                {quickCreateItems.map((item) => (
                  <button
                    key={item.href}
                    type="button"
                    onClick={() => {
                      router.push(item.href)
                      setShowMobileMenu(false)
                    }}
                    className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5 transition hover:border-[#2CA01C]/40 hover:shadow-sm"
                  >
                    <span className={cn('flex h-8 w-8 items-center justify-center rounded-lg', item.tone)}>
                      <item.icon className="h-4 w-4" />
                    </span>
                    <span className="text-[11px] font-medium leading-tight text-slate-700">{item.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Navigation - Scrollable */}
            <nav className="flex-1 overflow-y-auto p-2">
              {filteredTabSections.map((tab) => {
                const Icon = tab.icon
                const isExpanded = mobileExpandedTab === tab.id
                const isActiveTab = currentTab.id === tab.id

                return (
                  <div key={tab.id} className="mb-0.5">
                    <button
                      type="button"
                      onClick={() => setMobileExpandedTab(isExpanded ? null : tab.id)}
                      aria-expanded={isExpanded}
                      className={cn(
                        'flex w-full items-center justify-between rounded-xl p-3 transition-colors',
                        isActiveTab ? 'bg-[#2CA01C]/[0.07] text-slate-900' : 'text-slate-700 hover:bg-slate-100'
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <Icon className={cn('h-5 w-5', isActiveTab ? 'text-[#2CA01C]' : 'text-slate-400')} />
                        <span className="text-sm font-medium">{tab.name}</span>
                      </div>
                      <ChevronRight className={cn(
                        'h-4 w-4 text-slate-400 transition-transform',
                        isExpanded && 'rotate-90'
                      )} />
                    </button>

                    {/* Submenus */}
                    {isExpanded && (
                      <div className="ml-5 mt-1 space-y-0.5 border-l border-slate-200 pl-3">
                        {tab.submenus.map((submenu) => {
                          const isCurrentPage = currentUrl === submenu.href || pathname === submenu.href
                          return (
                            <Link
                              key={submenu.href}
                              href={submenu.href}
                              onClick={() => setShowMobileMenu(false)}
                              aria-current={isCurrentPage ? 'page' : undefined}
                              className={cn(
                                'block rounded-lg px-3 py-2.5 text-sm transition-colors',
                                isCurrentPage
                                  ? 'bg-[#2CA01C] font-medium text-white'
                                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                              )}
                            >
                              {cleanLabel(submenu.name)}
                            </Link>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </nav>

            {/* Bottom Actions - Fixed */}
            <div className="flex-shrink-0 border-t border-slate-200/80 bg-white p-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    router.push('/company/settings/company')
                    setShowMobileMenu(false)
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-2 py-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <Settings className="h-4 w-4 flex-shrink-0" />
                  <span className="truncate">Configuración</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    router.push('/dashboard')
                    setShowMobileMenu(false)
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0D2942] px-2 py-2.5 text-xs font-medium text-white transition-colors hover:bg-[#16395b]"
                >
                  <Home className="h-4 w-4 flex-shrink-0" />
                  <span className="truncate">Menú principal</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cabecera: empresa, buscador, acciones y secciones */}
      <header className="relative z-30 border-b border-slate-200/80 bg-white">
        <div className="flex h-14 items-center gap-2 px-3 md:h-16 md:gap-4 md:px-6">
          {/* Izquierda: menu movil, migas o empresa */}
          <div className="flex min-w-0 flex-1 items-center gap-1.5 md:gap-3">
            <button
              type="button"
              onClick={() => setShowMobileMenu(true)}
              className={cn(iconButton, '-ml-1 lg:hidden')}
              aria-label="Abrir el menú"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Migas en movil: seccion > pagina */}
            {currentBreadcrumb && (
              <div className="flex min-w-0 flex-1 items-center gap-1 lg:hidden">
                <button
                  type="button"
                  onClick={() => router.push(currentBreadcrumb.tab.submenus[0].href)}
                  className="flex flex-shrink-0 items-center gap-1.5 rounded-lg px-1 py-1 text-sm font-semibold text-[#2CA01C] transition active:scale-95"
                >
                  <currentBreadcrumb.tab.icon className="h-4 w-4" />
                  <span className="hidden min-[420px]:inline">{currentBreadcrumb.tab.name}</span>
                </button>
                <ChevronRight className="h-3.5 w-3.5 flex-shrink-0 text-slate-300" />
                <span className="truncate text-sm font-medium text-slate-800">
                  {cleanLabel(currentBreadcrumb.submenu.name)}
                </span>
              </div>
            )}

            {/* Selector de empresa */}
            <div className={cn('relative min-w-0', currentBreadcrumb && 'hidden lg:block')}>
              <button
                type="button"
                onClick={() => {
                  const next = !showCompanyMenu
                  closeMenus()
                  setShowCompanyMenu(next)
                }}
                aria-haspopup="menu"
                aria-expanded={showCompanyMenu}
                title="Cambiar de empresa"
                className="group flex min-w-0 items-center gap-2.5 rounded-xl py-1 pl-1 pr-2 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2CA01C]/40 md:gap-3 md:pr-2.5"
              >
                <CompanyAvatar
                  name={activeCompany.name}
                  logo={activeCompany.logo}
                  className="h-8 w-8 text-xs md:h-9 md:w-9 md:text-sm"
                />
                <span className="min-w-0 text-left">
                  <span className="block text-[10px] font-semibold uppercase leading-none tracking-wider text-slate-400">
                    Empresa
                  </span>
                  <span className="mt-1 block truncate text-sm font-semibold leading-tight text-slate-900 md:text-[15px]">
                    {activeCompany.name}
                  </span>
                </span>
                <ChevronsUpDown className="h-4 w-4 flex-shrink-0 text-slate-400 transition-colors group-hover:text-slate-600" />
              </button>

              {showCompanyMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowCompanyMenu(false)} aria-hidden="true" />
                  <div role="menu" className={cn(menuPanel, 'left-0 w-72')}>
                    <p className={menuHeading}>Cambiar de empresa</p>
                    {companies.map((company) => {
                      const isCurrent = company.id === activeCompany.id
                      return (
                        <button
                          key={company.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isCurrent}
                          onClick={() => {
                            if (!isCurrent) setActiveCompany(company)
                            setShowCompanyMenu(false)
                          }}
                          className={cn(
                            'flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors',
                            isCurrent ? 'bg-slate-50' : 'hover:bg-slate-50'
                          )}
                        >
                          <CompanyAvatar name={company.name} logo={company.logo} className="h-8 w-8 text-xs" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-slate-900">{company.name}</span>
                            {company.legalName && company.legalName !== company.name && (
                              <span className="block truncate text-xs text-slate-500">{company.legalName}</span>
                            )}
                          </span>
                          {isCurrent && <Check className="h-4 w-4 flex-shrink-0 text-[#2CA01C]" />}
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Centro: buscador */}
          <button
            type="button"
            onClick={() => {
              closeMenus()
              setShowPalette(true)
            }}
            className="hidden h-10 w-full max-w-xs items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-400 transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2CA01C]/40 md:flex xl:max-w-sm 2xl:max-w-md"
          >
            <Search className="h-4 w-4 flex-shrink-0" />
            <span className="min-w-0 flex-1 truncate text-left">Buscar pantallas y acciones…</span>
            <kbd className="hidden flex-shrink-0 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-sans text-[11px] font-medium text-slate-500 shadow-sm lg:inline">
              {isMac ? '⌘ K' : 'Ctrl K'}
            </kbd>
          </button>

          {/* Derecha: acciones */}
          {/* nowrap: sin el, "Menú principal" cuenta como dos lineas al medir el
              minimo del grupo y los botones se salen por la izquierda. */}
          <div className="flex flex-shrink-0 items-center justify-end gap-1 whitespace-nowrap md:flex-1 md:gap-1.5">
            <button
              type="button"
              onClick={() => setShowPalette(true)}
              className={cn(iconButton, 'md:hidden')}
              aria-label="Buscar"
            >
              <Search className="h-5 w-5" />
            </button>

            {/* + Nuevo */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !showCreateMenu
                  closeMenus()
                  setShowCreateMenu(next)
                }}
                aria-haspopup="menu"
                aria-expanded={showCreateMenu}
                aria-label="Crear nuevo"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#2CA01C] px-2.5 text-sm font-semibold text-white shadow-sm shadow-[#2CA01C]/30 transition hover:bg-[#25901a] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2CA01C] focus-visible:ring-offset-2 sm:px-3.5 md:h-10"
              >
                <Plus className="h-4 w-4" strokeWidth={2.5} />
                <span className="hidden sm:inline">Nuevo</span>
                <ChevronDown className={cn('hidden h-3.5 w-3.5 opacity-80 transition-transform sm:block', showCreateMenu && 'rotate-180')} />
              </button>

              {showCreateMenu && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowCreateMenu(false)} aria-hidden="true" />
                  <div role="menu" className={cn(menuPanel, 'right-0 w-72')}>
                    <p className={menuHeading}>Crear</p>
                    {quickCreateItems.map((item) => (
                      <button
                        key={item.href}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowCreateMenu(false)
                          router.push(item.href)
                        }}
                        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-slate-50"
                      >
                        <span className={cn('flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg', item.tone)}>
                          <item.icon className="h-[18px] w-[18px]" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-slate-900">{item.name}</span>
                          <span className="block truncate text-xs text-slate-500">{item.description}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />

            {/* Ayuda */}
            <div className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => {
                  const next = !showHelp
                  closeMenus()
                  setShowHelp(next)
                }}
                aria-haspopup="menu"
                aria-expanded={showHelp}
                className={cn(iconButton, showHelp && 'bg-slate-100 text-slate-900')}
                title="Ayuda"
              >
                <HelpCircle className="h-5 w-5" />
              </button>

              {showHelp && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowHelp(false)} aria-hidden="true" />
                  <div role="menu" className={cn(menuPanel, 'right-0 w-80')}>
                    <div className="px-2.5 pb-2 pt-2">
                      <p className="text-sm font-semibold text-slate-900">Ayuda</p>
                      <p className="text-xs text-slate-500">Cómo sacarle partido a COMPUTOPLUS</p>
                    </div>
                    {helpItems.map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowHelp(false)
                          item.onClick?.()
                        }}
                        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-slate-50"
                      >
                        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                          <item.icon className="h-4 w-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-slate-900">{item.name}</span>
                          <span className="block text-xs text-slate-500">{item.description}</span>
                        </span>
                      </button>
                    ))}
                    <div className="mt-1 border-t border-slate-100 px-2.5 pb-1.5 pt-2.5">
                      <a
                        href="https://quickbooks.intuit.com/learn-support/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 text-xs font-medium text-[#0077C5] hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Comunidad de QuickBooks
                      </a>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Avisos */}
            <div className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => {
                  const next = !showNotifications
                  closeMenus()
                  setShowNotifications(next)
                }}
                aria-haspopup="menu"
                aria-expanded={showNotifications}
                className={cn(iconButton, showNotifications && 'bg-slate-100 text-slate-900')}
                title={unread > 0 ? `Avisos (${unread} sin leer)` : 'Avisos'}
              >
                <Bell className="h-5 w-5" />
                {unread > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
                    {unread > 9 ? '9+' : unread}
                  </span>
                )}
              </button>

              {showNotifications && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setShowNotifications(false)} aria-hidden="true" />
                  <div className={cn(menuPanel, 'right-0 w-80 p-0')}>
                    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                      <p className="text-sm font-semibold text-slate-900">Avisos</p>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                        {unread} sin leer
                      </span>
                    </div>
                    <div className="max-h-80 overflow-y-auto p-1.5">
                      {notifications.length > 0 ? (
                        notifications.map((notif) => (
                          <button
                            key={notif.id}
                            type="button"
                            onClick={() => openNotification(notif)}
                            className={cn(
                              'flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-slate-50',
                              !notif.read && 'bg-blue-50/50'
                            )}
                          >
                            <div className={cn(
                              'mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg',
                              notif.type === 'warning' && 'bg-amber-100',
                              notif.type === 'success' && 'bg-green-100',
                              notif.type === 'info' && 'bg-blue-100'
                            )}>
                              {notif.type === 'warning' && <AlertTriangle className="h-4 w-4 text-amber-600" />}
                              {notif.type === 'success' && <CheckCircle className="h-4 w-4 text-green-600" />}
                              {notif.type === 'info' && <Info className="h-4 w-4 text-blue-600" />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className={cn(
                                'truncate text-sm text-slate-800',
                                !notif.read && 'font-medium'
                              )}>{notif.title}</p>
                              <p className="truncate text-xs text-slate-500">{notif.description}</p>
                              <p className="mt-1 text-xs text-slate-400">{notif.time}</p>
                            </div>
                            {!notif.read && (
                              <div className="mt-2 h-2 w-2 rounded-full bg-[#0077C5]"></div>
                            )}
                          </button>
                        ))
                      ) : (
                        <div className="py-10 text-center">
                          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100">
                            <Bell className="h-6 w-6 text-slate-400" />
                          </span>
                          <p className="text-sm font-medium text-slate-700">No hay avisos</p>
                          <p className="mt-0.5 text-xs text-slate-500">Todo al día</p>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Configuracion */}
            <button
              type="button"
              onClick={() => router.push('/company/settings/company')}
              className={cn(iconButton, 'hidden sm:inline-flex')}
              title="Configuración de la empresa"
            >
              <Settings className="h-5 w-5" />
            </button>

            {/* Menu principal */}
            <button
              type="button"
              onClick={() => router.push('/dashboard')}
              title="Menú principal"
              className="ml-0.5 inline-flex h-9 flex-shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2CA01C]/40 md:h-10 lg:px-3.5"
            >
              <Home className="h-4 w-4" />
              <span className="hidden lg:inline">Menú principal</span>
            </button>
          </div>
        </div>

        {/* Secciones (escritorio) */}
        <div className="relative hidden lg:block">
          {tabEdges.left && (
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 flex w-24 items-center bg-gradient-to-r from-white via-white/90 to-transparent pl-3">
              <button
                type="button"
                onClick={() => scrollTabs(-1)}
                aria-label="Ver las secciones anteriores"
                className="pointer-events-auto inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm transition-colors hover:text-slate-900"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </div>
          )}
          {tabEdges.right && (
            <div className="pointer-events-none absolute inset-y-0 right-0 z-10 flex w-24 items-center justify-end bg-gradient-to-l from-white via-white/90 to-transparent pr-3">
              <button
                type="button"
                onClick={() => scrollTabs(1)}
                aria-label="Ver más secciones"
                className="pointer-events-auto inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm transition-colors hover:text-slate-900"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}

          <div
            ref={tabsRef}
            onScroll={updateTabEdges}
            className="relative overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <nav className="flex w-max min-w-full items-center gap-0.5 px-3 xl:px-5" aria-label="Secciones">
              {filteredTabSections.map((tab) => {
                const Icon = tab.icon
                const isActive = currentTab.id === tab.id

                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-active={isActive}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleTabChange(tab)}
                    className={cn(
                      'group relative flex flex-shrink-0 items-center px-0.5 pb-2 pt-0.5 text-sm font-medium transition-colors focus-visible:outline-none',
                      isActive ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
                    )}
                  >
                    <span
                      className={cn(
                        'flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 transition-colors group-focus-visible:ring-2 group-focus-visible:ring-[#2CA01C]/40',
                        !isActive && 'group-hover:bg-slate-100'
                      )}
                    >
                      <Icon
                        className={cn(
                          'h-4 w-4 flex-shrink-0 transition-colors',
                          isActive ? 'text-[#2CA01C]' : 'text-slate-400 group-hover:text-slate-600'
                        )}
                      />
                      {tab.name}
                    </span>
                    {/* Subrayado de la seccion activa */}
                    <span
                      className={cn(
                        'absolute inset-x-3 bottom-0 h-[3px] rounded-t-full transition-colors',
                        isActive ? 'bg-[#2CA01C]' : 'bg-transparent'
                      )}
                    />
                  </button>
                )
              })}
            </nav>
          </div>
        </div>
      </header>

        {/* Submenú desplegable con diseño mejorado - Hidden on mobile */}
        {showSubmenu[activeTab] && (
          <div className="hidden border-b border-slate-200/80 bg-white lg:block">
            {/* Título de la sección actual - Más destacado */}
            <div className="px-6 py-3 bg-gradient-to-r from-green-50 to-white border-b border-gray-100">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-[#2CA01C]/10">
                    <activeSection.icon className="w-5 h-5 text-[#2CA01C]" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[#0D2942]">{activeSection.name}</h3>
                    {/* Singular aparte: al quedar secciones de una sola entrada
                        el texto decia "1 opciones disponibles". */}
                    <p className="text-xs text-gray-500">
                      {activeSection.submenus.length === 1
                        ? '1 opción disponible'
                        : `${activeSection.submenus.length} opciones disponibles`}
                    </p>
                  </div>
                </div>
                {/* Breadcrumb actual */}
                <div className="hidden md:flex items-center gap-2 text-sm">
                  <span className="text-gray-400">Estás en:</span>
                  <span className="font-semibold text-[#2CA01C] bg-green-50 px-3 py-1 rounded-full">
                    {activeSection.submenus.find(s => currentUrl === s.href || pathname === s.href)?.name || 'Seleccionar opción'}
                  </span>
                </div>
              </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 lg:px-6 py-4">
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 lg:gap-3">
                {activeSection.submenus.map((submenu, index) => {
                  const isCurrentPage = currentUrl === submenu.href || pathname === submenu.href

                  return (
                    <Link
                      key={submenu.href}
                      href={submenu.href}
                      className={cn(
                        'group relative p-2 lg:p-3 rounded-xl border-2 transition-all duration-200',
                        isCurrentPage
                          ? 'bg-[#2CA01C] border-[#2CA01C] text-white shadow-lg shadow-green-500/30 transform scale-[1.02]'
                          : 'bg-white border-gray-200 hover:border-[#2CA01C] hover:shadow-md hover:scale-[1.01]'
                      )}
                    >
                      {/* Indicador de página actual */}
                      {isCurrentPage && (
                        <div className="absolute -top-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center bg-white shadow-md">
                          <CheckCircle className="w-4 h-4 text-[#2CA01C]" />
                        </div>
                      )}

                      {/* Número de orden */}
                      <span className={cn(
                        'absolute top-2 left-2 text-[10px] font-bold px-1.5 py-0.5 rounded-full',
                        isCurrentPage
                          ? 'text-white bg-white/20'
                          : 'text-gray-400 bg-gray-100 group-hover:bg-[#2CA01C]/10 group-hover:text-[#2CA01C]'
                      )}>
                        {index + 1}
                      </span>

                      <div className={cn(
                        'text-xs lg:text-sm font-semibold mb-1 mt-3',
                        isCurrentPage
                          ? 'text-white'
                          : 'text-gray-800 group-hover:text-[#2CA01C]'
                      )}>
                        {submenu.name}
                      </div>
                      {submenu.description && (
                        <div className={cn(
                          'text-xs leading-tight',
                          isCurrentPage ? 'text-white/80' : 'text-gray-500'
                        )}>
                          {submenu.description}
                        </div>
                      )}
                    </Link>
                  )
                })}
              </div>
            </div>
          </div>
        )}

      {/* Movil: las paginas de la seccion actual, a un toque */}
      <div className="border-b border-slate-200/80 bg-white lg:hidden">
        <nav
          aria-label={`Páginas de ${currentTab.name}`}
          className="flex gap-2 overflow-x-auto px-3 py-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {currentTab.submenus.map((submenu) => {
            const isCurrentPage = currentUrl === submenu.href || pathname === submenu.href
            return (
              <Link
                key={submenu.href}
                href={submenu.href}
                aria-current={isCurrentPage ? 'page' : undefined}
                className={cn(
                  'flex-shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors',
                  isCurrentPage
                    ? 'bg-[#2CA01C] text-white shadow-sm shadow-[#2CA01C]/30'
                    : 'bg-slate-100 text-slate-600 active:bg-slate-200'
                )}
              >
                {cleanLabel(submenu.name)}
              </Link>
            )
          })}
        </nav>
      </div>

      {/* Contenido principal */}
      <main className="max-w-full bg-gray-50 min-h-[calc(100vh-200px)]">
        <div className="p-3 md:p-4 lg:p-6">
          {children}
        </div>
      </main>

      {/* AI Assistant flotante disponible en todas las páginas de company */}

      {/* Actualizaciones en tiempo real */}
      {/* Temporalmente desactivado para evitar rebuilds constantes */}
      {/* <RealTimeUpdates /> */}
    </div>
  )
}
