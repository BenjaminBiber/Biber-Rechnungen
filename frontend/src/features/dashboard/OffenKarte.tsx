import type { DashboardKennzahl, OffenEintrag } from '@/api/typen'
import { formatDatum, formatEuro } from '@/lib/format'
import { DashboardKarte, KachelStatus, KachelZeile, ZeilenName } from './gemeinsam'
import { belegKurz, kurzDatum } from './texte'

const ERKLAERUNG =
  '„Offen“ = kein Zahlungs- oder Lastschrift-Tag gesetzt. „Überfällig“ = offen und Fälligkeit überschritten.'

/**
 * „Offen und überfällig“: die offenen Belege nach Fälligkeit, je Zeile Korrespondent, Fälligkeit und Betrag. Die
 * Summen stehen im Tooltip des Titels; laufende Lastschriften als letzte Zeile.
 */
export function OffenKarte({
  titel = 'Offen und überfällig',
  offen,
  ueberfaellig,
  wirdEingezogen,
  eintraege,
}: {
  titel?: string
  offen: DashboardKennzahl
  ueberfaellig: DashboardKennzahl
  wirdEingezogen: DashboardKennzahl
  eintraege: OffenEintrag[]
}) {
  const summen = `Offen: ${offen.anzahl} · ${formatEuro(offen.betrag ?? 0)}. Überfällig: ${ueberfaellig.anzahl} · ${formatEuro(ueberfaellig.betrag ?? 0)}.`
  let status = null
  if (ueberfaellig.anzahl > 0) status = <KachelStatus ton="rot">{ueberfaellig.anzahl} überfällig</KachelStatus>
  else if (offen.anzahl > 0) status = <KachelStatus ton="gedaempft">{offen.anzahl} offen</KachelStatus>
  return (
    <DashboardKarte
      titel={titel}
      ziel={{ to: '/belege', search: { ansicht: 'Offen' } }}
      erklaerung={`${ERKLAERUNG} ${summen}`}
      status={status}
    >
      {eintraege.length === 0 && wirdEingezogen.anzahl === 0 && (
        <p className="gedaempft m-0 text-[13px]">Keine offenen Rechnungen.</p>
      )}
      {eintraege.map((e) => (
        <KachelZeile
          key={e.belegId}
          ziel={{ to: '/belege/$belegId', params: { belegId: e.belegId } }}
          hinweis={[belegKurz(e), e.faelligkeitsdatum ? `fällig am ${formatDatum(e.faelligkeitsdatum)}` : null]
            .filter(Boolean)
            .join(' · ')}
          links={
            <>
              <ZeilenName>{e.korrespondent ?? 'Unbekannter Korrespondent'}</ZeilenName>
              {e.faelligkeitsdatum && (
                <span
                  className="num text-left text-[13px]"
                  style={{ color: e.ueberfaellig ? 'var(--color-rot-text)' : 'var(--color-gedaempft-stark)' }}
                >
                  {e.ueberfaellig ? 'überfällig seit ' : 'fällig am '}
                  {kurzDatum(e.faelligkeitsdatum)}
                </span>
              )}
            </>
          }
          rechts={<span className="num flex-none font-semibold">{e.brutto != null ? formatEuro(e.brutto) : '–'}</span>}
        />
      ))}
      {wirdEingezogen.anzahl > 0 && (
        <KachelZeile
          ziel={{ to: '/belege', search: { zahlstatus: 'WirdEingezogen' } }}
          hinweis="Rechnungen mit Lastschrift-Tag, die noch nicht bezahlt sind."
          links={
            <>
              <ZeilenName>Wird eingezogen</ZeilenName>
              <span className="text-[13px] text-[var(--color-gedaempft-stark)]">
                {wirdEingezogen.anzahl === 1 ? '1 Rechnung' : `${wirdEingezogen.anzahl} Rechnungen`} per Lastschrift
              </span>
            </>
          }
          rechts={<span className="num flex-none font-semibold">{formatEuro(wirdEingezogen.betrag ?? 0)}</span>}
        />
      )}
    </DashboardKarte>
  )
}
