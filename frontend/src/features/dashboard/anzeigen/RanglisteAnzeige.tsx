import { Link } from '@tanstack/react-router'
import { KorrespondentLogo, type LogoTon } from '@/components/KorrespondentLogo'
import { zeilenSuche } from '../links'
import { formatWert } from '../texte'
import type { AnzeigeProps } from './typen'

const toene: LogoTon[] = ['petrol', 'blau', 'grau', 'orange', 'lila']

/** Rangliste mit Balken relativ zum größten Wert; jeder Eintrag führt in die gefilterte Belegliste. */
export function RanglisteAnzeige({ kachel, ergebnis }: AnzeigeProps) {
  const maximum = Math.max(0, ...ergebnis.zeilen.map((z) => Math.abs(z.wert)))
  const mitLogo = ergebnis.zeilen.some((z) => z.logo)
  return (
    <ol className="m-0 flex list-none flex-col gap-3 p-0">
      {ergebnis.zeilen.map((z, i) => {
        const anteil = maximum > 0 ? Math.round((Math.abs(z.wert) / maximum) * 100) : 0
        const suche = zeilenSuche(kachel, ergebnis.zeitraum, z)
        const inhalt = (
          <>
            <span className="flex items-center gap-2.5">
              {mitLogo &&
                (z.logo ? (
                  <KorrespondentLogo logo={z.logo} groesse={30} ton={toene[i % toene.length]} />
                ) : (
                  <span className="inline-block size-[30px] shrink-0" />
                ))}
              <span className="min-w-0 flex-1 truncate text-sm">{z.bezeichnung}</span>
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
                className="flex flex-col gap-1.5 text-text no-underline hover:text-text"
              >
                {inhalt}
              </Link>
            ) : (
              <span className="flex flex-col gap-1.5">{inhalt}</span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
