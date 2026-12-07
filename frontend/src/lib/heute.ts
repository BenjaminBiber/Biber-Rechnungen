/**
 * Heutiges Datum. Im Mock-Modus (`VITE_MOCK_HEUTE` in `.env.mock`) der feste Tag der Beispieldaten, damit Dashboard,
 * Fristen und Zeitraumwahl zu den Fixtures passen, egal wann man die Vorschau öffnet.
 */
export function heute(): Date {
  const fest = import.meta.env.VITE_MOCK_HEUTE
  return fest ? new Date(`${fest}T12:00:00`) : new Date()
}
