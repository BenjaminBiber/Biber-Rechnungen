import { useNavigate, useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import {
  belegDateiUrl,
  useBeleg,
  useBelegAendern,
  useBelegBestaetigen,
  useErneutAuslesen,
  useTagEntfernen,
  useTagHinzufuegen,
} from '@/api/belege'
import { konfliktText } from '@/api/client'
import { useTags } from '@/api/tags'
import type { BelegDetail, BelegListeneintrag } from '@/api/typen'
import { KategorieAuswahl } from '@/components/auswahl/KategorieAuswahl'
import { TagAuswahl } from '@/components/auswahl/TagAuswahl'
import { Icon } from '@/components/Icon'
import { useRolle } from '@/components/shell/useRolle'
import { useToast } from '@/components/toast'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { aufZeileOeffnenHoeren } from './useListenKuerzel'

/** Beleg trägt den System-Tag „zu prüfen“. */
export function istZuPruefen(beleg: BelegListeneintrag): boolean {
  return beleg.tags.some((t) => t.istSystem)
}

/** Kopfdaten eines Belegs als vollständige Eingabe für `PUT /api/belege/{id}` mit neuer Kategorie. */
function mitKategorie(d: BelegDetail, kategorieId: string | null) {
  return {
    id: d.id,
    korrespondentId: d.korrespondent?.id ?? null,
    belegart: d.belegart,
    rechnungsnummer: d.rechnungsnummer ?? null,
    titel: d.titel,
    rechnungsdatum: d.rechnungsdatum ?? null,
    leistungsdatum: d.leistungsdatum ?? null,
    leistungVon: d.leistungVon ?? null,
    leistungBis: d.leistungBis ?? null,
    faelligkeitsdatum: d.faelligkeitsdatum ?? null,
    kategorieId,
    waehrung: d.waehrung,
    netto: d.netto ?? null,
    steuer: d.steuer ?? null,
    brutto: d.brutto ?? null,
    steuerzeilen: d.steuerzeilen.map(({ satz, netto, steuer }) => ({ satz, netto, steuer })),
  }
}

/** Lädt das Beleg-Detail erst, wenn es gebraucht wird (Kategorie setzen, Original herunterladen). */
function DetailLader({ id, onGeladen }: { id: string; onGeladen: (d: BelegDetail) => void }) {
  const { data } = useBeleg(id)
  useEffect(() => {
    if (data) onGeladen(data)
  }, [data, onGeladen])
  return null
}

/**
 * Zeilenmenü der Belegliste: ⋮-Knopf (oder Rechtsklick auf die Zeile) öffnet Öffnen, In neuem Tab, Tags …,
 * Kategorie …, Als bezahlt markieren ▸, Bestätigen (nur bei „zu prüfen“), Erneut auslesen, Original herunterladen.
 */
export function Zeilenmenue({ beleg }: { beleg: BelegListeneintrag }) {
  const navigate = useNavigate()
  const router = useRouter()
  const toast = useToast()
  const { darfBearbeiten } = useRolle()
  const { data: tags = [] } = useTags()
  const tagHinzufuegen = useTagHinzufuegen()
  const tagEntfernen = useTagEntfernen()
  const aendern = useBelegAendern()
  const bestaetigen = useBelegBestaetigen()
  const erneutAuslesen = useErneutAuslesen()
  const [offen, setOffen] = useState(false)
  const [detail, setDetail] = useState<BelegDetail | null>(null)
  const [detailNoetig, setDetailNoetig] = useState(false)
  const tagKnopf = useRef<HTMLButtonElement>(null)
  const kategorieKnopf = useRef<HTMLButtonElement>(null)
  /**
   * Auswahl, die nach dem Schließen des Menüs aufgehen soll. Erst in `onCloseAutoFocus` öffnen: Radix gibt den
   * Fokus sonst nach dem Schließen an den ⋮-Knopf zurück, und das gerade geöffnete Popover schließt sich wieder.
   */
  const folgeAuswahl = useRef<HTMLButtonElement | null>(null)
  const zahlungsTags = tags.filter((t) => t.istZahlungsTag || t.istLastschriftTag)
  const tagIds = beleg.tags.map((t) => t.id)
  const pfad = { to: '/belege/$belegId', params: { belegId: beleg.id } } as const

  useEffect(
    () =>
      aufZeileOeffnenHoeren((id, was) => {
        if (id !== beleg.id) return
        if (was === 'menue') setOffen(true)
        else if (!darfBearbeiten) return
        else if (was === 'tags') tagKnopf.current?.click()
        else {
          setDetailNoetig(true)
          kategorieKnopf.current?.click()
        }
      }),
    [beleg.id, darfBearbeiten],
  )

  /**
   * Toasts hängen am Promise von `mutateAsync`, nicht an den Callbacks von `mutate`: Fällt der Beleg nach dem
   * Neuladen aus der Ansicht, ist dieses Menü schon ausgehängt, und TanStack Query ruft deren Callbacks nicht mehr auf.
   */
  function melden(aktion: Promise<unknown>, erfolg: (() => void) | null, erneut: () => void) {
    void aktion.then(erfolg ?? (() => {}), (f) =>
      toast.fehler(konfliktText(f) ?? 'Die Aktion ist fehlgeschlagen.', { erneut }),
    )
  }

  function tagsAendern(neu: string[]) {
    for (const tagId of neu.filter((t) => !tagIds.includes(t)))
      melden(tagHinzufuegen.mutateAsync({ id: beleg.id, tagId }), null, () => tagsAendern(neu))
    for (const tagId of tagIds.filter((t) => !neu.includes(t)))
      melden(tagEntfernen.mutateAsync({ id: beleg.id, tagId }), null, () => tagsAendern(neu))
  }

  function alsBezahlt(tagId: string, name: string) {
    melden(
      tagHinzufuegen.mutateAsync({ id: beleg.id, tagId }),
      () => toast.erfolg(`Als „${name}“ markiert`),
      () => alsBezahlt(tagId, name),
    )
  }

  function kategorieSetzen(kategorieId: string | null) {
    if (!detail) return
    melden(
      aendern.mutateAsync(mitKategorie(detail, kategorieId)),
      () => toast.erfolg('Kategorie gesetzt'),
      () => kategorieSetzen(kategorieId),
    )
  }

  function bestaetigenAusfuehren() {
    melden(bestaetigen.mutateAsync({ id: beleg.id }), () => toast.erfolg('Beleg bestätigt'), bestaetigenAusfuehren)
  }

  function erneutAuslesenAusfuehren() {
    melden(
      erneutAuslesen.mutateAsync(beleg.id),
      () => toast.info('Beleg wird erneut ausgelesen'),
      erneutAuslesenAusfuehren,
    )
  }

  const original = detail?.dateien.find((d) => d.rolle === 'Original')
  const versteckt = 'pointer-events-none absolute top-0 right-0 h-full w-0 opacity-0'

  return (
    <span className="relative inline-flex">
      {detailNoetig && <DetailLader id={beleg.id} onGeladen={setDetail} />}
      <DropdownMenu
        open={offen}
        onOpenChange={(o) => {
          setOffen(o)
          if (o) setDetailNoetig(true)
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Aktionen für ${beleg.titel}`}
            className="btn btn-klein w-[30px] border-transparent px-0 text-gedaempft"
          >
            <Icon name="more_vert" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          aria-label={`Aktionen für ${beleg.titel}`}
          onCloseAutoFocus={(e) => {
            const knopf = folgeAuswahl.current
            if (!knopf) return
            folgeAuswahl.current = null
            e.preventDefault()
            knopf.click()
          }}
        >
          <DropdownMenuItem onSelect={() => void navigate(pfad)}>
            <Icon name="open_in_full" />
            Öffnen
            <DropdownMenuShortcut>Enter</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => window.open(router.buildLocation(pfad).href, '_blank', 'noopener')}>
            <Icon name="open_in_new" />
            In neuem Tab
          </DropdownMenuItem>
          {darfBearbeiten && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  folgeAuswahl.current = tagKnopf.current
                }}
              >
                <Icon name="sell" />
                Tags …<DropdownMenuShortcut>T</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => {
                  folgeAuswahl.current = kategorieKnopf.current
                }}
              >
                <Icon name="folder" />
                Kategorie …<DropdownMenuShortcut>K</DropdownMenuShortcut>
              </DropdownMenuItem>
              {zahlungsTags.length === 1 ? (
                <DropdownMenuItem onSelect={() => alsBezahlt(zahlungsTags[0].id, zahlungsTags[0].name)}>
                  <Icon name="payments" />
                  Als bezahlt markieren
                </DropdownMenuItem>
              ) : (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <Icon name="payments" />
                    Als bezahlt markieren
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent aria-label="Zahlungs-Tag wählen">
                    {zahlungsTags.length === 0 ? (
                      <>
                        <DropdownMenuItem disabled>Noch kein Zahlungs-Tag angelegt</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void navigate({ to: '/tags' })}>
                          <Icon name="add" />
                          Zahlungs-Tag anlegen …
                        </DropdownMenuItem>
                      </>
                    ) : (
                      zahlungsTags.map((t) => (
                        <DropdownMenuItem key={t.id} onSelect={() => alsBezahlt(t.id, t.name)}>
                          {t.name}
                        </DropdownMenuItem>
                      ))
                    )}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              {istZuPruefen(beleg) && (
                <DropdownMenuItem onSelect={bestaetigenAusfuehren}>
                  <Icon name="check_circle" />
                  Bestätigen
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={erneutAuslesenAusfuehren}>
                <Icon name="refresh" />
                Erneut auslesen
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!original}
            onSelect={() => {
              if (original) window.location.assign(belegDateiUrl(beleg.id, original.id))
            }}
          >
            <Icon name="download" />
            Original herunterladen
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {darfBearbeiten && (
        <>
          <TagAuswahl
            gewaehlt={tagIds}
            onAendern={tagsAendern}
            ausloeser={<button ref={tagKnopf} type="button" tabIndex={-1} aria-hidden="true" className={versteckt} />}
          />
          <KategorieAuswahl
            wert={detail?.kategorie?.id ?? beleg.kategorie?.id ?? null}
            onAendern={kategorieSetzen}
            neuAnlegenErlaubt
            ausloeser={
              <button ref={kategorieKnopf} type="button" tabIndex={-1} aria-hidden="true" className={versteckt} />
            }
          />
        </>
      )}
    </span>
  )
}
