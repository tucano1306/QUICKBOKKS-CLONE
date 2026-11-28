/**
 * Buscador de pantallas del menu de empresa (la paleta de Ctrl+K).
 *
 * Busca en el nombre de cada opcion, en su descripcion y en el nombre de su
 * seccion, sin distinguir mayusculas ni acentos: "facturacion" encuentra
 * "Facturación" y "millas" encuentra "Control de Millas". Con varias palabras,
 * todas tienen que aparecer en algun sitio.
 */

export interface NavItem {
  name: string
  href: string
  description?: string
}

export interface NavSection<I = unknown> {
  id: string
  name: string
  icon: I
  submenus: NavItem[]
}

export interface NavMatch<I = unknown> {
  section: NavSection<I>
  item: NavItem
  /** El nombre sin el emoji decorativo del principio. */
  label: string
}

const LEADING_EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|️|‍)+\s*/u

/** "🚗 Depreciación de Activos" -> "Depreciación de Activos". */
export function cleanLabel(name: string): string {
  return name.replace(LEADING_EMOJI, '').trim()
}

/** Minusculas y sin acentos, para comparar. */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/** Las palabras de la busqueda, ya normalizadas. */
export function queryWords(query: string): string[] {
  return normalize(query).split(/\s+/).filter(Boolean)
}

/**
 * Las opciones que encajan con la busqueda, las mejores primero. Sin busqueda
 * devuelve todas en el orden del menu. Una misma pantalla solo sale una vez.
 */
export function searchNav<I>(sections: NavSection<I>[], query: string): NavMatch<I>[] {
  const seen = new Set<string>()
  const all: NavMatch<I>[] = []
  for (const section of sections) {
    for (const item of section.submenus) {
      if (seen.has(item.href)) continue
      seen.add(item.href)
      all.push({ section, item, label: cleanLabel(item.name) })
    }
  }

  const words = queryWords(query)
  if (words.length === 0) return all

  const scored: { match: NavMatch<I>; score: number; order: number }[] = []
  all.forEach((match, order) => {
    const label = normalize(match.label)
    const section = normalize(match.section.name)
    const description = normalize(match.item.description ?? '')
    let score = 0
    for (const w of words) {
      if (label.startsWith(w) || label.includes(` ${w}`)) score += 4
      else if (label.includes(w)) score += 3
      else if (section.includes(w)) score += 2
      else if (description.includes(w)) score += 1
      else return // una palabra que no esta en ningun sitio: fuera
    }
    scored.push({ match, score, order })
  })

  return scored.sort((a, b) => b.score - a.score || a.order - b.order).map((s) => s.match)
}
