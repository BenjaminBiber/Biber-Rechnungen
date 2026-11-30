import { createFileRoute } from '@tanstack/react-router'
import { EntwicklungBereich } from '@/features/einstellungen/entwicklung'

export const Route = createFileRoute('/_app/einstellungen/entwicklung')({
  component: EntwicklungBereich,
})
