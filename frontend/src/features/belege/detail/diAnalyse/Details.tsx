import type { ReactNode } from 'react'
import type { DiAnalyse, DiFeld, DiTabelle } from '@/api/typen'
import { Icon } from '@/components/Icon'
import { useToast } from '@/components/toast'
import { formatZahl } from '@/lib/format'
import { feldFinden, zellenSchluessel } from './kacheln'

function KopierKnopf({ text, label }: { text: string; label: string }) {
  const toast = useToast()
  async function kopieren() {
    try {
      await navigator.clipboard.writeText(text)
      toast.erfolg('Kopiert')
    } catch {
      toast.fehler('Kopieren nicht möglich')
    }
  }
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => void kopieren()}
      className="inline-flex size-6 flex-none cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-gedaempft-stark hover:bg-hover"
    >
      <Icon name="content_copy" className="text-[16px]" />
    </button>
  )
}

/** Eine Angabe der Liste; mit `kopieren` steht daneben „<titel> kopieren“. */
function Angabe({ titel, kopieren, children }: { titel: string; kopieren?: string | null; children: ReactNode }) {
  return (
    <>
      <dt className="text-gedaempft">{titel}</dt>
      <dd className="m-0 flex min-w-0 items-start gap-1">
        <span className="min-w-0 flex-1 break-words">{children}</span>
        {kopieren && <KopierKnopf text={kopieren} label={`${titel} kopieren`} />}
      </dd>
    </>
  )
}

const liste = 'm-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]'

/** Alle Angaben eines Felds; Listen und Objekte zeigen darunter ihre Unterfelder mit denselben Angaben. */
function FeldDetails({ feld, schwelle }: { feld: DiFeld; schwelle: number }) {
  const seiten = [...new Set(feld.bereiche.map((b) => b.seite))]
  const konfidenz = feld.konfidenz ?? null
  return (
    <div className="flex flex-col gap-2">
      <dl className={liste}>
        <Angabe titel="DI-Name">{feld.name}</Angabe>
        <Angabe titel="Pfad">{feld.pfad}</Angabe>
        {feld.verwendetFuer && <Angabe titel="Verwendet für">{feld.verwendetFuer}</Angabe>}
        <Angabe titel="Typ">{feld.typ}</Angabe>
        <Angabe titel="Erkannter Text" kopieren={feld.text}>
          {feld.text ?? '—'}
        </Angabe>
        <Angabe titel="Wert" kopieren={feld.wert}>
          {feld.wert ?? '—'}
        </Angabe>
        {feld.wertDetails.map((d, i) => (
          <Angabe key={`${d.schluessel}#${i}`} titel={d.schluessel} kopieren={d.wert}>
            {d.wert}
          </Angabe>
        ))}
        <Angabe titel="Konfidenz">
          <span className={konfidenz !== null && konfidenz < schwelle ? 'text-orange-text' : undefined}>
            {konfidenz !== null ? formatZahl(konfidenz, 2) : '—'}
          </span>
        </Angabe>
        <Angabe titel={seiten.length > 1 ? 'Seiten' : 'Seite'}>
          {seiten.length > 0 ? seiten.join(', ') : 'ohne Position'}
        </Angabe>
      </dl>
      {feld.kinder.length > 0 && (
        <ul
          aria-label={`Unterfelder von ${feld.pfad}`}
          className="m-0 flex list-none flex-col gap-3 border-0 border-l-2 border-solid border-rand p-0 pl-3"
        >
          {feld.kinder.map((kind) => (
            <li key={kind.pfad} className="flex flex-col gap-1">
              <p className="m-0 text-[13px] font-semibold">{kind.pfad}</p>
              <FeldDetails feld={kind} schwelle={schwelle} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Raster aller Zellen mit Spans; ein Klick auf eine Zelle wählt ihre Kachel. */
function TabellenDetails({
  tabelle,
  t,
  zelle,
  onWaehlen,
}: {
  tabelle: DiTabelle
  t: number
  zelle: number | null
  onWaehlen: (schluessel: string) => void
}) {
  const zeilen = Array.from({ length: tabelle.zeilen }, (_, r) =>
    tabelle.zellen
      .map((z, i) => ({ z, i }))
      .filter(({ z }) => z.zeile === r)
      .sort((a, b) => a.z.spalte - b.z.spalte),
  )
  return (
    <div className="flex flex-col gap-2">
      <p className="m-0 text-[13px] font-semibold">
        Tabelle {t + 1} · {tabelle.zeilen} × {tabelle.spalten}
      </p>
      <div className="overflow-auto">
        <table aria-label={`Tabelle ${t + 1}`} className="border-collapse text-xs">
          <tbody>
            {zeilen.map((zellen, r) => (
              <tr key={r}>
                {zellen.map(({ z, i }) => {
                  const knopf = (
                    <button
                      type="button"
                      aria-pressed={zelle === i}
                      onClick={() => onWaehlen(zellenSchluessel(t, i))}
                      className="w-full cursor-pointer border-0 bg-transparent px-2 py-1 text-left text-text hover:bg-hover aria-pressed:bg-akzent-zart"
                    >
                      {z.text || '—'}
                    </button>
                  )
                  const rahmen = 'border border-solid border-rand p-0 align-top'
                  if (z.art === 'columnHeader' || z.art === 'rowHeader') {
                    return (
                      <th
                        key={i}
                        scope={z.art === 'columnHeader' ? 'col' : 'row'}
                        rowSpan={z.zeilenSpan}
                        colSpan={z.spaltenSpan}
                        className={`${rahmen} bg-segment font-semibold`}
                      >
                        {knopf}
                      </th>
                    )
                  }
                  return (
                    <td key={i} rowSpan={z.zeilenSpan} colSpan={z.spaltenSpan} className={rahmen}>
                      {knopf}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Details des gewählten Elements; ohne Auswahl ein Hinweis. */
export function Details({
  analyse,
  auswahl,
  onWaehlen,
}: {
  analyse: DiAnalyse
  auswahl: string | null
  onWaehlen: (schluessel: string) => void
}) {
  if (!auswahl) return <p className="gedaempft m-0 text-sm">Ein Element auf dem Blatt oder in der Liste wählen.</p>

  if (auswahl.startsWith('feld:')) {
    const feld = feldFinden(analyse.felder, auswahl.slice('feld:'.length))
    return feld ? <FeldDetails feld={feld} schwelle={analyse.konfidenzSchwelle} /> : null
  }

  const [art, a, b] = auswahl.split(':')
  if (art === 'tabelle' || art === 'zelle') {
    const t = Number(a)
    const tabelle = analyse.tabellen[t]
    if (!tabelle) return null
    return <TabellenDetails tabelle={tabelle} t={t} zelle={art === 'zelle' ? Number(b) : null} onWaehlen={onWaehlen} />
  }

  const zeile = analyse.zeilen[Number(a)]
  if (!zeile) return null
  return (
    <dl className={liste}>
      <Angabe titel="Text" kopieren={zeile.text}>
        {zeile.text}
      </Angabe>
      <Angabe titel="Seite">{zeile.seite}</Angabe>
    </dl>
  )
}
