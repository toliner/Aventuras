<!-- TEST HARNESS: mirrors SetupWizard.svelte step-9 bindings (B1 regression guard) -->
<script lang="ts">
  import { WizardStore } from '$lib/stores/wizard/wizard.svelte'
  import { Step8Opening } from '../steps'

  let { onWizard }: { onWizard: (w: WizardStore) => void } = $props()

  const wizard = new WizardStore(() => {})

  $effect(() => {
    onWizard(wizard)
  })
</script>

<Step8Opening
  storyTitle={wizard.narrative.storyTitle}
  openingGuidance={wizard.narrative.openingGuidance}
  generatedOpening={wizard.narrative.generatedOpeningDisplay}
  isGeneratingOpening={wizard.narrative.isGeneratingOpening}
  isRefiningOpening={wizard.narrative.isRefiningOpening}
  isEditingOpening={wizard.narrative.isEditingOpening}
  openingDraft={wizard.narrative.openingDraft}
  openingError={wizard.narrative.openingError}
  manualOpeningText={wizard.narrative.manualOpeningText}
  cardImportedFirstMessage={wizard.character.cardImportedFirstMessage}
  cardImportedAlternateGreetings={wizard.character.cardImportedAlternateGreetings}
  selectedGreetingIndex={wizard.character.selectedGreetingIndex}
  selectedMode={wizard.narrative.selectedMode}
  selectedGenre={wizard.narrative.selectedGenre}
  customGenre={wizard.narrative.customGenre}
  selectedPOV={wizard.narrative.selectedPOV}
  selectedTense={wizard.narrative.selectedTense}
  expandedSetting={wizard.setting.expandedSettingDisplay}
  protagonist={wizard.character.protagonistDisplay}
  importedEntriesCount={wizard.narrative.importedEntries.length}
  onTitleChange={(v) => (wizard.narrative.storyTitle = v)}
  onGuidanceChange={(v) => (wizard.narrative.openingGuidance = v)}
  onSelectedGreetingChange={(v) => (wizard.character.selectedGreetingIndex = v)}
  onGenerateOpening={() => wizard.generateOpeningScene()}
  onRefineOpening={() => wizard.refineOpeningScene()}
  onStartEdit={() => wizard.narrative.startOpeningEdit()}
  onCancelEdit={() => wizard.narrative.cancelOpeningEdit()}
  onSaveEdit={() => wizard.narrative.saveOpeningEdit()}
  onDraftChange={(v) => (wizard.narrative.openingDraft = v)}
  onUseCardOpening={() => wizard.useCardOpening()}
  onClearCardOpening={() => {
    wizard.clearScenarioLinkedLorebook()
    wizard.character.clearCardImport()
  }}
  onManualOpeningChange={(v) => (wizard.narrative.manualOpeningText = v)}
  onClearGenerated={() => wizard.narrative.clearGeneratedOpening()}
/>
