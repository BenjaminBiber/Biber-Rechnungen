import type { ReactNode } from 'react'
import type { DiAnalyse, DiFeld } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { formatZahl } from '@/lib/format'
import {
  type Farbe,
  feldFarbe,
  feldSchluessel,
  felderFiltern,
  kurzwert,
  ohnePosition,
  PALETTE,
  type Reiter,
  tabelleGewaehlt,
  tabellenSchluessel,
  zeilenSchluessel,
} from './kacheln'

/** Auswahl und Mauszeiger, geteilt mit der Kachelebene. */
type Zeigen = {
  auswahl: string | null
  ueber: string | null
  onWaehlen: (schluessel: string) => void
  onUeber: (schluessel: string | null) => void
}

export type ListenProps = Zeigen & {
  analyse: DiAnalyse
  reiter: Reiter
  suche: string
  /** Aufgeklappte Feldpfade. */
  offen: ReadonlySet<string>
  onAufklappen: (pfad: string) => void
}

const klappKnopf =
  'inline-flex size-6 flex-none cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-gedaempft-stark hover:bg-hover'

/** Farbpunkt wie die Kachel. */
function Punkt({ farbe }: { farbe: Farbe }) {
  return (
    <span
      aria-hidden="true"
      className="size-2.5 flex-none rounded-full"
      style={{ background: `var(--color-${farbe}-text)` }}
    />
  )
}

/** Knopf eines Listeneintrags: wählt aus; Mauszeiger oder Tastaturfokus heben die Kachel hervor. */
function Eintrag({
  schluessel,
  gewaehlt,
  zeigen,
  children,
}: {
  schluessel: string
  gewaehlt: boolean
  zeigen: Zeigen
  children: ReactNode
}) {
  return (
    <button
      type="button"
      data-schluessel={schluessel}
      data-ueber={zeigen.ueber === schluessel || undefined}
      aria-pressed={gewaehlt}
      onClick={() => zeigen.onWaehlen(schluessel)}
      onMouseEnter={() => zeigen.onUeber(schluessel)}
      onMouseLeave={() => zeigen.onUeber(null)}
      onFocus={() => zeigen.onUeber(schluessel)}
      onBlur={() => zeigen.onUeber(null)}
      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-[13px] text-text hover:bg-hover aria-pressed:bg-akzent-zart data-ueber:bg-hover"
    >
      {children}
    </button>
  )
}

function Leer({ children }: { children: ReactNode }) {
  return <p className="gedaempft m-0 p-2 text-sm">{children}</p>
}

/** Ein Feld des Baums: Aufklapper (nur mit Unterfeldern), Farbpunkt, DI-Name, Kurzwert, Zuordnung, Konfidenz. */
function FeldZeile({
  feld,
  tiefe,
  schwelle,
  istOffen,
  onAufklappen,
  zeigen,
}: {
  feld: DiFeld
  tiefe: number
  schwelle: number
  istOffen: (pfad: string) => boolean
  onAufklappen: (pfad: string) => void
  zeigen: Zeigen
}) {
  const schluessel = feldSchluessel(feld.pfad)
  const auf = feld.kinder.length > 0 && istOffen(feld.pfad)
  const konfidenz = feld.konfidenz ?? null
  return (
    <li>
      <div className="flex items-center gap-0.5" style={{ paddingLeft: tiefe * 16 }}>
        {feld.kinder.length > 0 ? (
          <button
            type="button"
            className={klappKnopf}
            aria-expanded={auf}
            aria-label={`${feld.name} ${auf ? 'zuklappen' : 'aufklappen'}`}
            onClick={() => onAufklappen(feld.pfad)}
          >
            <Icon name={auf ? 'expand_more' : 'chevron_right'} />
          </button>
        ) : (
          <span className="w-6 flex-none" />
        )}
        <Eintrag schluessel={schluessel} gewaehlt={zeigen.auswahl === schluessel} zeigen={zeigen}>
          <Punkt farbe={feldFarbe(feld)} />
          <span className="flex-none font-medium">{feld.name}</span>
          <span className="gedaempft min-w-0 flex-1 truncate">{kurzwert(feld)}</span>
          {feld.verwendetFuer && <span className="flex-none text-xs text-akzent-text">→ {feld.verwendetFuer}</span>}
          {ohnePosition(feld) && <span className="gedaempft flex-none text-xs">ohne Position</span>}
          {konfidenz !== null && (
            <span className={`flex-none tabular-nums ${konfidenz < schwelle ? 'text-orange-text' : 'text-gedaempft'}`}>
              {formatZahl(konfidenz, 2)}
            </span>
          )}
        </Eintrag>
      </div>
      {auf && (
        <ul className="m-0 list-none p-0">
          {feld.kinder.map((kind) => (
            <FeldZeile
              key={kind.pfad}
              feld={kind}
              tiefe={tiefe + 1}
              schwelle={schwelle}
              istOffen={istOffen}
              onAufklappen={onAufklappen}
              zeigen={zeigen}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

/** Liste des aktiven Reiters; der Filter grenzt nur die Liste ein, nicht die Kacheln. */
export function Elementliste({ analyse, reiter, suche, offen, onAufklappen, ...zeigen }: ListenProps) {
  const s = suche.trim().toLocaleLowerCase('de')
  const passt = (text: string) => !s || text.toLocaleLowerCase('de').includes(s)

  if (reiter === 'felder') {
    const felder = felderFiltern(analyse.felder, suche)
    if (felder.length === 0) return <Leer>{s ? 'Keine Treffer.' : 'Keine Felder erkannt.'}</Leer>
    // Bei aktivem Filter ist der ganze Treffer-Baum offen.
    const istOffen = (pfad: string) => s !== '' || offen.has(pfad)
    return (
      <ul aria-label="Felder" className="m-0 flex list-none flex-col p-0">
        {felder.map((feld) => (
          <FeldZeile
            key={feld.pfad}
            feld={feld}
            tiefe={0}
            schwelle={analyse.konfidenzSchwelle}
            istOffen={istOffen}
            onAufklappen={onAufklappen}
            zeigen={zeigen}
          />
        ))}
      </ul>
    )
  }

  if (reiter === 'tabellen') {
    const tabellen = analyse.tabellen
      .map((tabelle, t) => ({ tabelle, t }))
      .filter(({ tabelle }) => tabelle.zellen.some((z) => passt(z.text)))
    if (tabellen.length === 0) return <Leer>{s ? 'Keine Treffer.' : 'Keine Tabellen erkannt.'}</Leer>
    return (
      <ul aria-label="Tabellen" className="m-0 flex list-none flex-col p-0">
        {tabellen.map(({ tabelle, t }) => (
          <li key={t} className="flex">
            <Eintrag schluessel={tabellenSchluessel(t)} gewaehlt={tabelleGewaehlt(t, zeigen.auswahl)} zeigen={zeigen}>
              <Punkt farbe={PALETTE[t % PALETTE.length]} />
              Tabelle {t + 1} · {tabelle.zeilen} × {tabelle.spalten} ·{' '}
              {tabelle.bereiche[0] ? `Seite ${tabelle.bereiche[0].seite}` : 'ohne Position'}
            </Eintrag>
          </li>
        ))}
      </ul>
    )
  }

  const zeilen = analyse.zeilen.map((zeile, i) => ({ zeile, i })).filter(({ zeile }) => passt(zeile.text))
  if (zeilen.length === 0) return <Leer>{s ? 'Keine Treffer.' : 'Kein Text erkannt.'}</Leer>
  const seiten = [...new Set(zeilen.map(({ zeile }) => zeile.seite))]
  return (
    <div className="flex flex-col gap-3">
      {seiten.map((seite) => (
        <div key={seite}>
          <h3 className="m-0 px-2 pb-1 text-xs font-semibold text-gedaempft">Seite {seite}</h3>
          <ul aria-label={`Text auf Seite ${seite}`} className="m-0 flex list-none flex-col p-0">
            {zeilen
              .filter(({ zeile }) => zeile.seite === seite)
              .map(({ zeile, i }) => (
                <li key={i} className="flex">
                  <Eintrag
                    schluessel={zeilenSchluessel(i)}
                    gewaehlt={zeigen.auswahl === zeilenSchluessel(i)}
                    zeigen={zeigen}
                  >
                    <span className="min-w-0 truncate">{zeile.text}</span>
                  </Eintrag>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
