import { Link, useRouterState } from '@tanstack/react-router'
import { Icon } from '@/components/Icon'
import { Logo } from '@/components/Logo'
import { useBefehlspalette } from './befehlspalette-store'
import { Benutzermenue } from './Benutzermenue'
import { Ladebalken } from './Ladebalken'
import { seitentitel } from './navigation'

/**
 * Mobile Kopfzeile (MobilDashboard.dc.html): Biber-Logo, Seitentitel, Suche, Avatar. Ohne `ladebalken` (Handy im
 * Dashboard-Editor) fehlt der Ladebalken, damit es ihn nur einmal gibt.
 */
export function MobilKopfzeile({ ladebalken = true }: { ladebalken?: boolean }) {
  const pfad = useRouterState({ select: (s) => s.location.pathname })
  const { oeffnen } = useBefehlspalette()
  return (
    <header className="sticky top-0 z-30 flex h-14 flex-none items-center gap-3 border-b border-rand bg-karte px-4 text-text">
      <Link
        to="/"
        aria-label="Dashboard"
        className="flex h-11 flex-none items-center text-marke no-underline hover:text-marke"
      >
        <Logo className="h-7 w-[47px]" />
      </Link>
      <span className="min-w-0 flex-1 truncate text-base font-semibold">{seitentitel(pfad)}</span>
      <button
        type="button"
        onClick={oeffnen}
        aria-label="Volltextsuche"
        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-text"
      >
        <Icon name="search" className="text-[24px]" />
      </button>
      <Benutzermenue kompakt />
      {ladebalken && <Ladebalken />}
    </header>
  )
}
