import type { ZuPruefenEintrag } from '@/api/typen'
import { DashboardKarte, KachelStatus, KachelZeile, ZeilenName } from './gemeinsam'
import { belegKurz } from './texte'

/**
 * „Zu prüfen“: je Beleg mit offenem Befund eine Zeile – Korrespondent und kurzer Befund. Rechnungsnummer, Betrag und
 * der technische Befund stehen im Tooltip.
 */
export function ZuPruefenKarte({
  titel = 'Zu prüfen',
  anzahl,
  eintraege,
}: {
  titel?: string
  anzahl: number
  eintraege: ZuPruefenEintrag[]
}) {
  return (
    <DashboardKarte
      titel={titel}
      ziel={{ to: '/belege', search: { ansicht: 'ZuPruefen' } }}
      erklaerung="Belege, bei denen eine Prüfung einen Befund hat."
      status={
        anzahl > 0 ? (
          <KachelStatus ton="orange">{anzahl === 1 ? '1 Beleg' : `${anzahl} Belege`}</KachelStatus>
        ) : undefined
      }
    >
      {eintraege.length === 0 && <p className="gedaempft m-0 text-[13px]">Nichts zu prüfen.</p>}
      {eintraege.map((e) => (
        <KachelZeile
          key={e.belegId}
          ziel={{ to: '/belege/$belegId', params: { belegId: e.belegId } }}
          hinweis={[belegKurz(e), e.grund].filter(Boolean).join(' · ')}
          className="py-3.5"
          links={<ZeilenName>{e.korrespondent ?? 'Unbekannter Korrespondent'}</ZeilenName>}
          rechts={<span className="flex-none text-[13px] text-[var(--color-gedaempft-stark)]">{e.kurztext}</span>}
        />
      ))}
    </DashboardKarte>
  )
}
