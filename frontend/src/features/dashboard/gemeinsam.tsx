import type { ReactNode, Ref } from 'react'

export type DashboardZeitraum = 'Monat' | 'Quartal' | 'Jahr'

export const monatsNamen = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']

export const monatsNamenLang = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
]

/** Monat „JJJJ-MM“ → Index 0–11. */
export function monatsIndex(monat: string): number {
  return Number(monat.slice(5, 7)) - 1
}

/** Karte des Dashboards mit Überschrift (h2) und optionalem Zusatz rechts; füllt ihren Platz im Raster. */
export function DashboardKarte({
  titel,
  zusatz,
  children,
  kompakt = false,
  ref,
}: {
  titel: ReactNode
  zusatz?: ReactNode
  children: ReactNode
  /** Kennzahl-Kachel: kleine, gedämpfte Überschrift und weniger Abstand. */
  kompakt?: boolean
  ref?: Ref<HTMLElement>
}) {
  return (
    <section ref={ref} className={`karte flex h-full min-w-0 flex-col ${kompakt ? 'gap-1.5 p-4' : 'gap-3 p-5'}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h2
          className={`m-0 min-w-0 break-words ${
            kompakt
              ? 'text-[13px] font-normal text-[var(--color-gedaempft-stark)]'
              : 'text-base font-semibold text-text'
          }`}
        >
          {titel}
        </h2>
        {zusatz && <span className="text-[13px]">{zusatz}</span>}
      </div>
      {children}
    </section>
  )
}
