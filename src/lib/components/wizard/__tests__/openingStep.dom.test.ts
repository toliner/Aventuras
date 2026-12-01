// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import type { WizardStore } from '#lib/stores/wizard/wizard.svelte.ts'
import OpeningStepHarness from './OpeningStepHarness.svelte'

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
vi.mock('#lib/components/ui/button/index.ts', async () => ({
  Button: (await import('./ButtonStub.svelte')).default,
  buttonVariants: () => '',
}))

let teardown: (() => void) | null = null

function setup(): { wizard: WizardStore; unmount: () => void } {
  let wizard!: WizardStore
  const app = mount(OpeningStepHarness, {
    target: document.body,
    props: {
      onWizard: (w) => {
        wizard = w
      },
    },
  })
  flushSync()
  const cleanup = () => {
    unmount(app)
    document.body.innerHTML = ''
  }
  teardown = cleanup
  return { wizard, unmount: cleanup }
}

function findUseThisOpening() {
  return [...document.querySelectorAll('button')].find((b) =>
    b.textContent?.includes('Use This Opening'),
  )
}

describe('OpeningStep DOM (S6)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
  })

  afterEach(() => {
    teardown?.()
    teardown = null
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('S6.1 clicking Use This Opening renders the imported greeting as the generated opening', () => {
    const { wizard } = setup()
    wizard.character.cardImportedFirstMessage = 'IMPORTED GREETING ALPHA'
    flushSync()

    const greetingCount = () =>
      (document.body.textContent?.match(/IMPORTED GREETING ALPHA/g) ?? []).length

    // Pre-click: preview only, no generated-opening card yet
    expect(document.querySelectorAll('button[title="Edit the opening text"]').length).toBe(0)
    expect(greetingCount()).toBe(1)

    const button = findUseThisOpening()
    expect(button).toBeDefined()
    button!.click()
    flushSync()

    // Post-click: greeting selected as scene AND rendered in the generated card (preview + card = 2)
    expect(wizard.narrative.generatedOpening?.scene).toBe('IMPORTED GREETING ALPHA')
    expect(greetingCount()).toBe(2)
    expect(document.querySelectorAll('button[title="Edit the opening text"]').length).toBe(1)
  })

  it('S6.2 whitespace-only card data renders the guard error', () => {
    const { wizard } = setup()
    wizard.character.cardImportedFirstMessage = '   '
    flushSync()

    const button = findUseThisOpening()
    expect(button).toBeDefined()
    button!.click()
    flushSync()

    expect(document.body.textContent).toContain(
      'No opening greeting available from the imported card',
    )
    expect(document.querySelectorAll('button[title="Edit the opening text"]').length).toBe(0)
  })
})
