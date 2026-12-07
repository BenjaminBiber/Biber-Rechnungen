/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** „1“ startet den Mock-Service-Worker (npm run preview:mock). */
  readonly VITE_MOCKS?: string
  /** Fester Tag „JJJJ-MM-TT“ für den Mock-Modus (siehe `lib/heute.ts`). */
  readonly VITE_MOCK_HEUTE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
