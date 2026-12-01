import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('#lib/services/ai/wizard/ScenarioService.ts', () => ({
  scenarioService: {
    generateOpening: vi.fn(),
    refineOpening: vi.fn(),
    prepareStoryData: vi.fn(
      async (_w: unknown, opening: { scene: string; title: string; initialLocation: unknown }) => ({
        protagonist: null,
        characters: [],
        openingScene: opening.scene,
        title: opening.title,
        initialLocation: opening.initialLocation,
      }),
    ),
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
vi.mock('#lib/stores/story.svelte.ts', () => ({
  story: { createStoryFromWizard: vi.fn(async () => ({ id: 'story-1' })), loadStory: vi.fn() },
}))
vi.mock('#lib/stores/ui.svelte.ts', () => ({ ui: { setActivePanel: vi.fn(), showToast: vi.fn() } }))
vi.mock('#lib/stores/lorebookVault.svelte.ts', () => ({
  lorebookVault: { items: [], getById: vi.fn() },
}))
vi.mock('#lib/services/database.ts', () => ({
  database: {
    getPackVariables: vi.fn(async () => []),
    setStoryPack: vi.fn(),
    setStoryCustomVariables: vi.fn(),
  },
}))
vi.mock('#lib/services/packs/pack-service.ts', () => ({
  packService: { getAllPacks: vi.fn(async () => []) },
}))
vi.mock('#lib/stores/characterVault.svelte.ts', () => ({ characterVault: {} }))
vi.mock('#lib/services/card-game/CardDeckService.ts', () => ({ CardDeckService: class {} }))
vi.mock('#lib/services/characterCardImport/index.ts', () => ({ CharacterCardImport: class {} }))

const { WizardStore } = await import('./wizard.svelte.ts')
const { scenarioService } = await import('#lib/services/ai/wizard/ScenarioService.ts')
const { story } = await import('#lib/stores/story.svelte.ts')
const { ui } = await import('#lib/stores/ui.svelte.ts')

describe('WizardStore.createStory', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('S2.2 createStory rejects a blank opening scene', async () => {
    const w = new WizardStore(() => {})
    w.narrative.storyTitle = 'T'
    w.narrative.generatedOpening = {
      scene: '   ',
      title: 'T',
      initialLocation: { name: 'n', description: 'd' },
    }

    await w.createStory()

    expect(w.narrative.openingError).toBeTruthy()
    expect(scenarioService.prepareStoryData).not.toHaveBeenCalled()
    expect(story.createStoryFromWizard).not.toHaveBeenCalled()
  })

  it('S2.3 createStory card fallback honors greeting index', async () => {
    const w = new WizardStore(() => {})
    w.narrative.storyTitle = 'T'
    w.character.cardImportedFirstMessage = 'F'
    w.character.cardImportedAlternateGreetings = ['A1']
    w.character.selectedGreetingIndex = 1

    await w.createStory()

    expect(vi.mocked(scenarioService.prepareStoryData)).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ scene: 'A1' }),
    )
  })

  it('S4.2 createStory manual-text path unchanged', async () => {
    const w = new WizardStore(() => {})
    w.narrative.storyTitle = 'T'
    w.narrative.manualOpeningText = '  MY OPENING  '

    await w.createStory()

    expect(story.createStoryFromWizard).toHaveBeenCalledTimes(1)
    expect(vi.mocked(scenarioService.prepareStoryData)).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ scene: 'MY OPENING' }),
    )
    expect(ui.setActivePanel).toHaveBeenCalledWith('story')
  })
})

describe('WizardStore.useCardOpening', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('S1.3 wizard.useCardOpening reads default greeting from character store', () => {
    const w = new WizardStore(() => {})
    w.character.cardImportedFirstMessage = 'CARD-HELLO'
    w.character.selectedGreetingIndex = 0

    w.useCardOpening()

    expect(w.narrative.generatedOpening?.scene).toBe('CARD-HELLO')
    expect(w.narrative.openingError).toBeNull()
  })

  it('S1.4 wizard.useCardOpening honors alternate index', () => {
    const w = new WizardStore(() => {})
    w.character.cardImportedFirstMessage = 'F'
    w.character.cardImportedAlternateGreetings = ['A1', 'A2']
    w.character.selectedGreetingIndex = 2

    w.useCardOpening()

    expect(w.narrative.generatedOpening?.scene).toBe('A2')
  })

  it('S2.1 wizard.useCardOpening guards null card data', () => {
    const w = new WizardStore(() => {})

    w.useCardOpening()

    expect(w.narrative.generatedOpening).toBeNull()
    expect(w.narrative.openingError).toBeTruthy()
  })
})
