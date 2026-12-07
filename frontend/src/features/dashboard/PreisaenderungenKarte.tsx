import type { Preisaenderung } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { formatEuro, formatProzent } from '@/lib/format'
import { DashboardKarte, KachelZeile, ZeilenName, type KachelZiel } from './gemeinsam'

function artikelZiel(e: Preisaenderung): KachelZiel {
  return e.istStammartikel
    ? { to: '/artikel/stammartikel/$stammartikelId', params: { stammartikelId: e.id } }
    : { to: '/artikel/$artikelId', params: { artikelId: e.id } }
}

/**
 * „Preisänderungen“: je Artikel Name, neuer Preis und die Änderung; gestiegen orange, gefallen grün. Korrespondent
 * und alter Preis stehen im Tooltip.
 */
export function PreisaenderungenKarte({
  titel = 'Preisänderungen',
  eintraege,
}: {
  titel?: string
  eintraege: Preisaenderung[]
}) {
  return (
    <DashboardKarte titel={titel} ziel={{ to: '/artikel' }} erklaerung="Größte Preisänderungen zum vorigen Einkauf.">
      {eintraege.length === 0 && <p className="gedaempft m-0 text-[13px]">Keine Preisänderungen.</p>}
      {eintraege.map((e) => {
        const gestiegen = e.aenderung > 0
        const alt = e.preisAlt != null ? formatEuro(e.preisAlt) : '–'
        const neu = e.preisNeu != null ? formatEuro(e.preisNeu) : '–'
        return (
          <KachelZeile
            key={e.id}
            ziel={artikelZiel(e)}
            hinweis={[e.korrespondent, `${alt} → ${neu}${e.einheit ? ` je ${e.einheit}` : ''}`]
              .filter(Boolean)
              .join(' · ')}
            className="py-2"
            links={<ZeilenName>{e.name}</ZeilenName>}
            rechts={
              <>
                <span className="num flex-none text-[13px] text-[var(--color-gedaempft)]">{neu}</span>
                <span
                  className="num inline-flex w-[66px] flex-none items-center justify-end gap-0.5 text-[13px] font-medium"
                  style={{ color: gestiegen ? 'var(--color-orange-text)' : 'var(--color-gruen-text)' }}
                >
                  <Icon
                    name={gestiegen ? 'trending_up' : 'trending_down'}
                    ausloeser="aus"
                    className="text-[15px]"
                    label={gestiegen ? 'gestiegen um' : 'gefallen um'}
                  />
                  {formatProzent(Math.abs(e.aenderung) / 100)}
                </span>
              </>
            }
          />
        )
      })}
    </DashboardKarte>
  )
}
