import { useState, type ReactNode } from 'react'
import { PdfSeite } from '../PdfSeite'

/**
 * Eine Seite des Originals mit der Kachelebene (`children`) darüber, beide im selben Container.
 * `verhaeltnis` ist Höhe : Breite der Seite laut Analyse, `breite` die sichtbare Breite in px.
 * Gedreht wird der Container per CSS, nicht die Seite: So bleiben Seite und Kacheln deckungsgleich.
 * Gedreht belegt das Blatt den gedrehten Platz, statt über den Rand zu laufen.
 */
export function DiBlatt({
  url,
  pdf,
  alt,
  seite,
  verhaeltnis,
  breite,
  drehung,
  onSeiten,
  children,
}: {
  url: string
  pdf: boolean
  alt: string
  seite: number
  verhaeltnis: number
  breite: number
  drehung: number
  onSeiten: (anzahl: number) => void
  children?: ReactNode
}) {
  const [bildFehler, setBildFehler] = useState(false)
  const quer = drehung % 180 !== 0
  // Quer liegt die Seitenhöhe waagerecht und füllt die Breite.
  const seitenBreite = quer ? breite / verhaeltnis : breite
  const seitenHoehe = seitenBreite * verhaeltnis

  return (
    <div
      data-testid="di-blatt"
      className="relative m-auto flex-none"
      style={{ width: breite, height: quer ? seitenBreite : seitenHoehe }}
    >
      <div
        data-testid="di-blatt-inhalt"
        data-drehung={drehung}
        className="absolute top-1/2 left-1/2 bg-karte shadow-blatt"
        style={{
          width: seitenBreite,
          height: seitenHoehe,
          transform: `translate(-50%, -50%) rotate(${drehung}deg)`,
        }}
      >
        {pdf ? (
          <PdfSeite url={url} seite={seite} breite={seitenBreite} hoehe={seitenHoehe} onSeiten={onSeiten} />
        ) : bildFehler ? (
          <p className="gedaempft m-0 p-4 text-sm">Das Bild konnte nicht geladen werden.</p>
        ) : (
          <img
            src={url}
            alt={alt}
            draggable={false}
            onError={() => setBildFehler(true)}
            className="block size-full max-w-none select-none"
          />
        )}
        {children}
      </div>
    </div>
  )
}
