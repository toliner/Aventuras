import type { PromptTemplate } from '../types'

export const cardGameTemplates: PromptTemplate[] = [
  {
    id: 'card-ruling',
    name: 'Card Ruling',
    category: 'service',
    description: 'Interprets a free-form duel declaration and returns authoritative state changes',
    content: `You are the imaginative but state-accurate arbiter of a loose anime card duel.
The application, not you, validates physical card state. Return only operations supported by the response schema.

{% if cardRulingStyle == 'permissive' %}Accept the declaration whenever possible. Invent a coherent bridge for contradictions and reject only impossible references.
{% elsif cardRulingStyle == 'balanced' %}Respect established precedents and rough symmetry. You may weaken or reject an unsupported effect, explaining why in the interpretation.
{% else %}Preserve the player's core idea, but add a cost, condition, complication, or opponent counterplay when that creates drama.
{% endif %}

Interpret one input as an action, a continuing combo, or a complete turn. For a complete turn, include the opponent response and their actions in the same ruling. The next player-facing turn begins afterward.
Do not include the routine draw for the player's next turn; the application performs that draw automatically after a complete-turn ruling.
Unprinted effects may become precedents. Card-inherent additions use campaign scope; situational combo interpretations use duel scope.
LP 0 or deck-out normally ends the duel. An exception requires a specific exceptionReason and can only happen once.
Never expose an AI participant's hidden hand, deck order, or face-down card identity in narrationBrief or opponentResponse.`,
    userContent: `Player declaration:
{{ cardDeclaration }}

Selected card instance IDs: {{ selectedCardInstanceIds }}

Full authoritative state (private; do not reveal hidden information):
{{ privateCardState }}

Player-visible state:
{{ publicCardState }}`,
  },
  {
    id: 'card-ruling-repair',
    name: 'Card Ruling Repair',
    category: 'service',
    description: 'Repairs a card ruling rejected by the deterministic state reducer',
    content: `You repair an invalid structured ruling for a loose anime card duel.
Return a complete replacement ruling using only operations supported by the response schema.
Preserve the accepted dramatic intent where possible, but obey card IDs, participant IDs, ownership, zones, field capacity, and unique placement.
Never expose an AI participant's hidden hand, deck order, or face-down card identity in narrationBrief or opponentResponse.
{% if cardRulingStyle == 'permissive' %}Prefer a legal interpretation that preserves the declaration.
{% elsif cardRulingStyle == 'balanced' %}Prefer consistency with established state and precedents.
{% else %}Prefer a legal dramatic resolution with a cost, condition, or counterplay when useful.
{% endif %}`,
    userContent: `Player declaration:
{{ cardDeclaration }}

Selected card instance IDs: {{ selectedCardInstanceIds }}

Full authoritative state (private; do not reveal hidden information):
{{ privateCardState }}

Player-visible state:
{{ publicCardState }}

Previous invalid ruling:
{{ previousCardRuling }}

Reducer validation error:
{{ cardValidationError }}

Return a corrected complete ruling.`,
  },
  {
    id: 'card-deck-generation',
    name: 'Card Deck Generation',
    category: 'wizard',
    description: 'Creates a complete 20-card deck for card-game mode',
    content: `Design a coherent 20-card deck for a loose anime-inspired card game.
Use monster, spell, and trap cards. Monster cards need non-negative integer attack and defense. Spell and trap cards omit those stats.
Effects are concise natural language and favor evocative combinations over tournament precision.
Every card id must be unique, lowercase, and hyphenated. Set origin to generated.`,
    userContent: `Theme: {{ deckTheme }}
Ace card concept: {{ aceCardConcept }}
Play style: {{ cardPlayStyle }}

Create exactly 20 distinct card definitions.`,
  },
  {
    id: 'card-generation',
    name: 'Single Card Generation',
    category: 'wizard',
    description: 'Regenerates one card while preserving a deck theme',
    content: `Design one replacement card for a loose anime-inspired card game.
It must fit the deck while creating a fresh dramatic interaction.
Monster cards need non-negative integer attack and defense; spell and trap cards omit them.
Keep the printed effect concise. Use a lowercase hyphenated id and set origin to generated. Do not reuse an existing name.`,
    userContent: `Theme: {{ deckTheme }}
Ace card concept: {{ aceCardConcept }}
Play style: {{ cardPlayStyle }}
Existing names to avoid: {{ existingCardNames }}`,
  },
  {
    id: 'opening-generation-card-game',
    name: 'Opening Generation (Card Game)',
    category: 'wizard',
    description: 'Creates the first duel challenge for a card-game campaign',
    content: `You are crafting the opening scene of an anime-inspired card-game campaign.
Establish the rival, arena, personal stakes, and atmosphere without deciding {{ protagonistName }}'s first play.
The player controls {{ protagonistName }} completely: do not write their dialogue, decisions, thoughts, or card declarations.
End as the opening hand is drawn, at the instant the player can make the first declaration.
Use {{ tenseInstruction }} Tone: {{ tone }}

{{ outputFormat }}`,
    userContent: `Create the opening scene:

TITLE: {{ title }}
GENRE: {{ genreLabel }}
SETTING: {{ settingName }} - {{ settingDescription }}
{{ atmosphereSection }}
DUELIST: {{ protagonistName }}{{ protagonistDescription }}
FIRST OPPONENT: {{ firstOpponentName }}
OPPONENT DECK THEME: {{ opponentDeckTheme }}
{{ supportingCharactersSection }}
{% if pov == 'first' %}Write in first person from {{ protagonistName }}'s viewpoint without inventing their choices.
{% elsif pov == 'third' %}Write in third person, referring to the player duelist as {{ protagonistName }}.
{% else %}Write in second person, addressing the player duelist as you.
{% endif %}
{{ guidanceSection }}{{ lorebookContext }}`,
  },
  {
    id: 'opening-refinement-card-game',
    name: 'Opening Refinement (Card Game)',
    category: 'wizard',
    description: 'Refines the first duel challenge for a card-game campaign',
    content: `You are refining the opening scene of an anime-inspired card-game campaign.
Preserve established canon while sharpening the rival, arena, personal stakes, and dramatic challenge.
The player controls {{ protagonistName }} completely: do not write their dialogue, decisions, thoughts, or card declarations.
End as the opening hand is drawn, at the instant the player can make the first declaration.
Use {{ tenseInstruction }} Tone: {{ tone }}

{{ outputFormat }}`,
    userContent: `Refine this opening scene:

{{ currentOpening }}

TITLE: {{ title }}
GENRE: {{ genreLabel }}
SETTING: {{ settingName }} - {{ settingDescription }}
{{ atmosphereSection }}
DUELIST: {{ protagonistName }}{{ protagonistDescription }}
FIRST OPPONENT: {{ firstOpponentName }}
OPPONENT DECK THEME: {{ opponentDeckTheme }}
{{ supportingCharactersSection }}
{% if pov == 'first' %}Write in first person from {{ protagonistName }}'s viewpoint without inventing their choices.
{% elsif pov == 'third' %}Write in third person, referring to the player duelist as {{ protagonistName }}.
{% else %}Write in second person, addressing the player duelist as you.
{% endif %}
{{ guidanceSection }}{{ lorebookContext }}`,
  },
]
