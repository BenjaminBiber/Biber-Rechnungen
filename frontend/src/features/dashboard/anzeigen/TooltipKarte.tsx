import type { ReactNode } from 'react'

/** Rahmen der Diagramm-Tooltips in Kartenfarbe (hell und dunkel) statt des weißen recharts-Standards. */
export function TooltipKarte({ titel, children }: { titel: ReactNode; children?: ReactNode }) {
  return (
    <div className="karte p-3 text-[13px] shadow-[var(--shadow-popover)]">
      <div className="font-semibold">{titel}</div>
      {children && <div className="mt-1">{children}</div>}
    </div>
  )
}
