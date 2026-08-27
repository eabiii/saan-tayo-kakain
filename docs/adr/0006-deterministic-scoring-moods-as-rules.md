---
status: accepted
date: 2026-08-26
---

# Selection is deterministic, per-Participant, and moods are rules rather than weights

The Pick is the **argmax** of a score computed **once per Participant and summed** — no sampling, no softmax, no seed. A Mood does not select a weight vector; it applies one **named modifier** (a penalty, a multiplier or a cap) inside that Participant's own contribution. The only global elimination is a Person's Dietary restriction.

## Why

Three things pulled in this direction.

**Sampling made the explanation dishonest.** The PRD promised the Pick be "fair and explainable" while drawing from a softmax over the top N. A score breakdown then explains the *ranking*, not the *selection* — the runner-up had a near-identical breakdown and lost a dice roll. The first Re-roll that surfaced a better-looking breakdown would have exposed the explanation as theatre. Argmax makes the breakdown literally the reason.

**Thirty magic numbers were indefensible.** Six moods times five scoring terms is thirty weights nobody — designer or engineer — could justify, and the PRD's own risk register conceded they would "feel arbitrary". Under argmax those numbers determine the answer outright, with no randomness to hide behind, and under per-Participant summing they compound across five people. Six statable rules ("Tipid Mode penalises places above price band 2") are testable, tunable and explainable in the interface; thirty coefficients are none of those.

**Per-Participant modifiers make an empty result impossible.** Applied as global gates, five different moods can trivially intersect to zero candidates in a real barangay — and a decider that returns nothing is worse than one that picks imperfectly. Scoring per person and summing means a place four people like and one finds pricey still beats nothing, and yields a genuinely useful sentence: "works for 4 of your 5".

## Consequences

- Losing sampling loses the "the dice decided, don't blame me" property the PRD wanted. **Novelty is now the sole source of variation** — the same Party, in the same place, in the same mood gets the same answer until someone actually eats somewhere. This is why ADR-0003's memory model is load-bearing rather than a nice-to-have, and why a Visit is created on Arrival rather than on rating.
- Re-roll has an exact meaning: descend the persisted ranked list. It requires no second provider call and no rescore.
- Hard constraints must never be summed — four strong positives could otherwise numerically drown one Person's exclusion.
- Every scoring test becomes a plain input/output assertion. No statistical assertions, no seeds, no flakiness.
- Mood rules will be wrong at first. The trigger to revisit is a Re-roll rate concentrated in one specific Mood, which identifies *which* rule is too blunt rather than requiring all six to be guessed again.
