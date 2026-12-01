# Build prompt — expressive typography for the Citizens essays

## Intent

Make the *form* of the text enact its *argument*. Where an essay describes a
home that was specified — warm, lit, measured — the type is fully resolved.
Where it describes absence — cold, dark, a withdrawn standard — the type loses
its specification: it cools, dims, or breaks. The method is never named on the
page. It is felt.

## Governing device: the signal line

A thin line runs down the margin of every essay and follows the section:
steady/warm where a standard holds, flat/cool where provision is only adequate,
broken where a standard is withdrawn, a faint dotted return where a diminished
standard comes back. It literalises the essay's own words ("the signal held",
"the signal stopped") without captioning itself.

## Visual grammar (state → treatment)

| State | Meaning | Treatment |
|---|---|---|
| `presence` | The standard is present: the flat, warmth, light, the remembered home | Warm ink, generous line-height; key words of warmth/light carry a faint warm tone; dual-aspect passages take light from two sides |
| `cold` | No heating clause; the slum's cold | Type thins and cools to grey-blue; the word *cold* is spaced out and faded, as if heat had drained from it |
| `dark` | No light requirement; the brown gloom | The passage is unlit — the prose sits invisible in the dark. The cursor becomes a small lamp; words light up in normal type only where the lamp falls. To read the passage at all, the reader must carry the lamp across it, line by line — the room has no light of its own |
| `withdrawn` | 1980; "the signal stopped" | Type fractures: fragments ("Build what. Build to what.") scatter off the baseline; a missing measurement ("There is no number") renders as an empty slot |

## The lamp (dark state) — detail

The whole passage is dark and its prose hidden. The mouse cursor is replaced by
a small lamp, and a soft circle of light (~120px) follows it; wherever the
light falls, the words inside it appear in normal, fully legible type, then
fade back to black as the lamp moves on. There is no grey veil and no
permanently visible text — the only way to read the passage is to sweep the
lamp across it, so the reader has to *give* the words the light the room was
never given. Fallbacks: on touch the light follows the finger; on keyboard
focus or with "plain reading" on, the passage is simply lit in full. Honour
`prefers-reduced-motion`.

## Authoring convention (prose stays plain)

- block state: `<section data-state="cold|dark|withdrawn|presence">…</section>`
- inline warmth/light: `<span class="warm">eighteen degrees</span>`
- faded keyword: `<span class="faded">cold</span>`
- missing figure: `There is no <span class="slot" aria-label="missing number"></span> for this.`

One shared stylesheet + a small JS module (plain-reading toggle, the lamp,
scroll-reveal) drive all sixteen essays. The signal line is a thin SVG in the
margin set per section.

## Intensity: mixed by essay

Quiet by default — effects felt more than noticed. Individual essays or
passages may escalate when the argument earns it (e.g. the abolition fracture
in *The Architecture*). Escalation is a deliberate choice, never a default.

## Two rules

1. Every effect must be earned by the meaning — no decoration for its own sake.
2. The text must always remain readable: a site-wide "plain reading" toggle
   strips every effect; the lamp passage lights fully on focus or toggle;
   honour `prefers-reduced-motion` and `prefers-color-scheme`; never rely on
   colour alone.

## First target: The Architecture (Essay 01)

- Opening (radiator, front room, light from two sides) and the
  heating/storage/floor-area/room-of-one's-own clauses: `presence`, warm.
- "A standard… is a signal… the signal held": signal line warm and steady.
- Slum in reverse: cold paragraph = `cold` (fade *cold*); dark paragraph =
  `dark` (the lamp); shared-privy paragraph = baseline `cold`.
- Fair-hearing paragraph: neutral, no effect — it is the essay's most
  reasonable voice and should look it.
- Abolition ("Build what…", "There is no number"): the one passage allowed to
  escalate — signal line breaks, fragments leave the baseline, missing number
  becomes a slot.
- Close (£729k flat, then the remembered room and the two-sided light):
  `presence` returns, warm — the bookend; signal line makes a faint dotted
  return, then ends.

## Technical context

Vite project (vanilla JS, three.js present). Deliver a reusable CSS file plus a
small JS module, and convert this essay to marked-up HTML as the first live
example. No new dependencies.
