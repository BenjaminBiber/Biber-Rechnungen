import { Link } from '@tanstack/react-router'
import { KorrespondentLogo, type LogoTon } from '@/components/KorrespondentLogo'
import { formatWert } from '../texte'
import type { AnzeigeProps } from './typen'
import { useZeilenSuche } from './useZeileOeffnen'

const toene: LogoTon[] = ['petrol', 'blau', 'grau', 'orange', 'lila']

/**
 * Rangliste mit Balken relativ zum größten Eintrag ohne „Sonstige“ (Platz 1 = 100 %; „Sonstige“ als Sammelzeile
 * höchstens 100 %); jeder Eintrag führt in die gefilterte Belegliste.
 */
export function RanglisteAnzeige({ kachel, ergebnis }: AnzeigeProps) {
  const { fuerZeile } = useZeilenSuche({ kachel, ergebnis })
  const maximum = Math.max(
    0,
    ...ergebnis.zeilen.filter((z) => z.schluessel !== 'sonstige').map((z) => Math.abs(z.wert)),
  )
  const mitLogo = ergebnis.zeilen.some((z) => z.logo)
  return (
    <ol className="m-0 flex list-none flex-col gap-1 p-0">
      {ergebnis.zeilen.map((z, i) => {
        const anteil = maximum > 0 ? Math.min(100, Math.round((Math.abs(z.wert) / maximum) * 100)) : 0
        const suche = fuerZeile(z)
        const inhalt = (
          <>
            <span className="flex items-center gap-2.5">
              {mitLogo &&
                (z.logo ? (
                  <KorrespondentLogo logo={z.logo} groesse={30} ton={toene[i % toene.length]} />
                ) : (
                  <span className="inline-block size-[30px] shrink-0" />
                ))}
              {/* Umbrechen statt kürzen: in schmalen Kacheln (kleine Laptops) bleibt der Name lesbar. */}
              <span className="line-clamp-2 min-w-0 flex-1 text-sm font-medium break-words" title={z.bezeichnung}>
                {z.bezeichnung}
              </span>
              <span className="num text-sm font-semibold">{formatWert(kachel.kennzahl, z.wert)}</span>
            </span>
            <span className={`h-1.5 rounded-[3px] bg-[var(--color-linie)] ${mitLogo ? 'ml-10' : ''}`}>
              <span className="block h-1.5 rounded-[3px] bg-[var(--color-akzent)]" style={{ width: `${anteil}%` }} />
            </span>
          </>
        )
        return (
          <li key={z.schluessel}>
            {suche ? (
              <Link
                to="/belege"
                search={suche as never}
                className="-mx-2 flex flex-col gap-2 rounded-lg p-2 text-text no-underline hover:bg-[var(--color-hover)] hover:text-text"
              >
                {inhalt}
              </Link>
            ) : (
              <span className="flex flex-col gap-2 py-2">{inhalt}</span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
