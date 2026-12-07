import type { SkontoUebersicht } from '@/api/typen'
import { formatDatum, formatEuro, formatZahl } from '@/lib/format'
import { DashboardKarte, KachelStatus, KachelZeile, ZeilenName } from './gemeinsam'
import { belegKurz, kurzDatum, tageBis } from './texte'

/** „nur noch heute“, „bis morgen“ oder „bis TT.MM.“. */
function fristText(iso: string, heute: Date): string {
  const tage = tageBis(iso, heute)
  if (tage <= 0) return 'nur noch heute'
  if (tage === 1) return 'bis morgen'
  return `bis ${kurzDatum(iso)}`
}

/** „Skonto“: offene Rechnungen mit laufender Skontofrist, die nächste Frist zuerst; endet sie bis morgen, orange. */
export function SkontoKarte({
  titel = 'Skonto',
  skonto,
  heute,
}: {
  titel?: string
  skonto: SkontoUebersicht
  heute: Date
}) {
  return (
    <DashboardKarte
      titel={titel}
      ziel={{ to: '/belege', search: { ansicht: 'Offen' } }}
      erklaerung={`Nur offene Rechnungen, deren Skontofrist heute oder später endet. ${skonto.anzahl} ${skonto.anzahl === 1 ? 'Rechnung' : 'Rechnungen'} mit laufender Frist.`}
      status={
        skonto.anzahl > 0 ? <KachelStatus ton="gruen">{formatEuro(skonto.ersparnis)} möglich</KachelStatus> : undefined
      }
    >
      {skonto.eintraege.length === 0 && (
        <p className="gedaempft m-0 text-[13px]">Keine offenen Rechnungen mit laufender Skontofrist.</p>
      )}
      {skonto.eintraege.map((e) => {
        const dringend = tageBis(e.bis, heute) <= 1
        return (
          <KachelZeile
            key={e.belegId}
            ziel={{ to: '/belege/$belegId', params: { belegId: e.belegId } }}
            hinweis={[belegKurz(e), `Skonto bis ${formatDatum(e.bis)}`].filter(Boolean).join(' · ')}
            className="py-2"
            links={
              <>
                <ZeilenName>{e.korrespondent ?? 'Unbekannter Korrespondent'}</ZeilenName>
                <span
                  className="num text-left text-[13px]"
                  style={{ color: dringend ? 'var(--color-orange-text)' : 'var(--color-gedaempft-stark)' }}
                >
                  {formatZahl(e.prozent)} % · {fristText(e.bis, heute)}
                </span>
              </>
            }
            rechts={
              <span className="num flex-none font-semibold text-[var(--color-gruen-text)]">
                {e.betrag != null ? `−${formatEuro(e.betrag)}` : '–'}
              </span>
            }
          />
        )
      })}
    </DashboardKarte>
  )
}
