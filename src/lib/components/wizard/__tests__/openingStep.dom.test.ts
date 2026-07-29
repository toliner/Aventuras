// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync, mount, unmount } from 'svelte'
import type { WizardStore } from '$lib/stores/wizard/wizard.svelte'
import OpeningStepHarness from './OpeningStepHarness.svelte'

vi.mock('$lib/services/ai/wizard/ScenarioService', () => ({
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
vi.mock('$lib/services/ai', () => ({
  aiService: { translateWizardBatch: vi.fn(async () => ({})) },
}))
vi.mock('$lib/services/ai/utils/TranslationService', () => ({
  TranslationService: { shouldTranslate: vi.fn(() => false) },
}))
vi.mock('$lib/stores/settings.svelte', () => ({
  settings: {
    servicePresetAssignments: {},
    translationSettings: { enabled: false, targetLanguage: 'es' },
  },
}))
vi.mock('$lib/stores/story.svelte', () => ({
  story: { createStoryFromWizard: vi.fn(async () => ({ id: 'story-1' })), loadStory: vi.fn() },
}))
vi.mock('$lib/stores/ui.svelte', () => ({ ui: { setActivePanel: vi.fn(), showToast: vi.fn() } }))
vi.mock('$lib/stores/lorebookVault.svelte', () => ({
  lorebookVault: { items: [], getById: vi.fn() },
}))
vi.mock('$lib/services/database', () => ({
  database: {
    getPackVariables: vi.fn(async () => []),
    setStoryPack: vi.fn(),
    setStoryCustomVariables: vi.fn(),
  },
}))
vi.mock('$lib/services/packs/pack-service', () => ({
  packService: { getAllPacks: vi.fn(async () => []) },
}))
vi.mock('$lib/services/characterCardImport', () => ({ CharacterCardImport: class {} }))
vi.mock('$lib/components/ui/button', async () => ({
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
  })

  afterEach(() => {
    teardown?.()
    teardown = null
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
