import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WizardData } from '#lib/services/ai/wizard/ScenarioService.ts'
import type { GeneratedOpening } from '#lib/services/ai/sdk/index.ts'

vi.mock('#lib/services/ai/wizard/ScenarioService.ts', () => ({
  scenarioService: {
    generateOpening: vi.fn(),
    refineOpening: vi.fn(),
  },
}))
vi.mock('#lib/services/context/index.ts', () => ({
  ContextBuilder: class {
    async resolveTemplate() {
      return null
    }
  },
}))
vi.mock('#lib/services/ai/index.ts', () => ({
  aiService: { translateWizardBatch: vi.fn(async () => ({})) },
}))
vi.mock('#lib/services/ai/utils/TranslationService.ts', () => ({
  TranslationService: { shouldTranslate: vi.fn(() => false) },
}))
vi.mock('#lib/stores/settings.svelte.ts', () => ({
  settings: {
    servicePresetAssignments: {},
    translationSettings: { enabled: false, targetLanguage: 'es' },
  },
}))

const { NarrativeStore } = await import('./narrativeStore.svelte.ts')
const { scenarioService } = await import('#lib/services/ai/wizard/ScenarioService.ts')
const { aiService } = await import('#lib/services/ai/index.ts')
const { TranslationService } = await import('#lib/services/ai/utils/TranslationService.ts')

const wizardDataFixture = {
  mode: 'adventure',
  genre: 'fantasy',
  settingSeed: 's',
  writingStyle: { pov: 'first', tense: 'present', tone: 't' },
  title: 'T',
} as WizardData

const OPENING: GeneratedOpening = {
  scene: 'S',
  title: 'T',
  initialLocation: { name: 'n', description: 'd' },
}

const L = { name: 'n', description: 'd' }

describe('NarrativeStore', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(TranslationService.shouldTranslate).mockReturnValue(false)
  })

  describe('useCardOpening', () => {
    it('S1.1 useCardOpening uses the selected greeting', () => {
      const n = new NarrativeStore(() => 'active-pack')
      n.generatedOpeningTranslated = {
        scene: 'STALE',
        title: 't',
        initialLocation: { name: 'n', description: 'd' },
      }
      n.useCardOpening('HELLO')
      expect(n.generatedOpening?.scene).toBe('HELLO')
      expect(n.generatedOpeningTranslated).toBeNull()
      expect(n.openingError).toBeNull()
      expect(n.generatedOpeningDisplay?.scene).toBe('HELLO')
    })

    it('S1.5 useCardOpening falls back to Untitled Story when no title', () => {
      const n = new NarrativeStore(() => 'active-pack')
      n.useCardOpening('HELLO')
      expect(n.generatedOpening?.title).toBe('Untitled Story')
    })
  })

  describe('opening edit', () => {
    it('S3.1 saveOpeningEdit clears stale translation when translation disabled', async () => {
      const n = new NarrativeStore(() => 'active-pack')
      n.generatedOpening = { scene: 'ORIG', title: 'T', initialLocation: L }
      n.generatedOpeningTranslated = { scene: 'STALE', title: 'T', initialLocation: L }
      vi.mocked(TranslationService.shouldTranslate).mockReturnValue(false)
      n.startOpeningEdit()
      n.openingDraft = 'EDITED'
      await n.saveOpeningEdit()
      expect(n.generatedOpeningTranslated).toBeNull()
      expect(n.generatedOpeningDisplay?.scene).toBe('EDITED')
    })

    it('S3.2 saveOpeningEdit re-translates the edited scene', async () => {
      const n = new NarrativeStore(() => 'active-pack')
      n.generatedOpening = { scene: 'ORIG', title: 'T', initialLocation: L }
      n.generatedOpeningTranslated = { scene: 'STALE', title: 'T', initialLocation: L }
      vi.mocked(TranslationService.shouldTranslate).mockReturnValue(true)
      vi.mocked(aiService.translateWizardBatch).mockResolvedValue({
        scene: 'EDITED-ES',
        title: 'T-ES',
      })
      n.startOpeningEdit()
      n.openingDraft = 'EDITED'
      await n.saveOpeningEdit()
      expect(n.generatedOpeningDisplay?.scene).toBe('EDITED-ES')
      expect(aiService.translateWizardBatch).toHaveBeenCalledWith(
        expect.objectContaining({ scene: 'EDITED' }),
        'es',
        'active-pack',
      )
    })

    it('S3.3 startOpeningEdit seeds draft from displayed scene', () => {
      const n = new NarrativeStore(() => 'active-pack')
      n.generatedOpening = { scene: 'ORIG', title: 'T', initialLocation: L }
      n.generatedOpeningTranslated = { scene: 'SHOWN', title: 'T', initialLocation: L }
      n.startOpeningEdit()
      expect(n.openingDraft).toBe('SHOWN')
    })

    it('S3.4 in-flight translation cannot overwrite a newer card selection', async () => {
      const n = new NarrativeStore(() => 'active-pack')
      let resolveTranslation!: (v: Record<string, string>) => void
      vi.mocked(TranslationService.shouldTranslate).mockReturnValue(true)
      vi.mocked(aiService.translateWizardBatch).mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveTranslation = resolve
          }),
      )
      n.generatedOpening = OPENING

      const pending = n.translateOpening()
      await vi.waitFor(() => expect(aiService.translateWizardBatch).toHaveBeenCalled())

      n.useCardOpening('CARD SCENE')
      expect(n.generatedOpeningDisplay?.scene).toBe('CARD SCENE')

      resolveTranslation({ scene: 'LATE-AI', title: 'LATE', locName: 'x', locDesc: 'y' })
      await pending

      expect(n.generatedOpeningDisplay?.scene).toBe('CARD SCENE')
      expect(n.generatedOpening?.scene).toBe('CARD SCENE')
    })

    it('S3.5 saveOpeningEdit clears the stale translation synchronously', async () => {
      const n = new NarrativeStore(() => 'active-pack')
      n.generatedOpening = { scene: 'ORIG', title: 'T', initialLocation: L }
      n.generatedOpeningTranslated = { scene: 'STALE', title: 'T', initialLocation: L }
      let resolveTranslation!: (v: Record<string, string>) => void
      vi.mocked(TranslationService.shouldTranslate).mockReturnValue(true)
      vi.mocked(aiService.translateWizardBatch).mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveTranslation = resolve
          }),
      )

      n.startOpeningEdit()
      n.openingDraft = 'EDITED'
      const pending = n.saveOpeningEdit()

      expect(n.generatedOpeningTranslated).toBeNull()
      expect(n.generatedOpeningDisplay?.scene).toBe('EDITED')

      resolveTranslation({ scene: 'EDITED-ES', title: 'T-ES' })
      await pending
      expect(n.generatedOpeningDisplay?.scene).toBe('EDITED-ES')
    })
  })

  describe('generateOpeningScene', () => {
    it('S4.1 failed generation preserves manualOpeningText', async () => {
      const n = new NarrativeStore(() => 'active-pack')
      n.manualOpeningText = 'KEEP'
      vi.mocked(scenarioService.generateOpening).mockRejectedValue(new Error('boom'))
      await n.generateOpeningScene(wizardDataFixture)
      expect(n.openingError).toBe('boom')
      expect(n.manualOpeningText).toBe('KEEP')
    })

    it('S4.1b successful generation clears manualOpeningText', async () => {
      const n = new NarrativeStore(() => 'active-pack')
      n.manualOpeningText = 'KEEP'
      vi.mocked(scenarioService.generateOpening).mockResolvedValue(OPENING)
      await n.generateOpeningScene(wizardDataFixture)
      expect(n.manualOpeningText).toBe('')
    })

    it('S4.1c whitespace-only generated scene is rejected and manual text preserved', async () => {
      const n = new NarrativeStore(() => 'active-pack')
      n.manualOpeningText = 'KEEP'
      vi.mocked(scenarioService.generateOpening).mockResolvedValue({
        scene: '   ',
        title: 'T',
        initialLocation: L,
      })
      await n.generateOpeningScene(wizardDataFixture)
      expect(n.openingError).toBeTruthy()
      expect(n.generatedOpening).toBeNull()
      expect(n.manualOpeningText).toBe('KEEP')
    })
  })
})
