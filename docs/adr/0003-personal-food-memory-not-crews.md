---
status: accepted
date: 2026-08-26
---

# Food memory is personal; group memory is derived, never stored

A Visit belongs to one Person. "Already tried" for a group is computed at query time as a **count** over the people currently in the Session — "4 of you have eaten here" — and there is no Crew, Squad or persistent group entity anywhere in the model.

## Why

The designs assumed durable crews ("Group Total: Tried 5 times", "Our Food History", "3 others from your group have eaten here", "The Squad") while providing **no** affordance to create, name, join or leave one. Inferring a crew from recurring participant sets was the tempting shortcut and is silently wrong the first time one friend can't make it.

Aggregation also does privacy work that a roster cannot: a count reveals nothing about *which* people, so it can be served to any Participant without exposing one Person's history to another. The naming variant ("Carlo and 3 others have eaten here") would have required a social graph and would have punched through the visits-are-private access rule.

## Consequences

- Novelty is defined as *the share of the present Party who have not been here* — it therefore shifts naturally as the Party changes, which is what supplies variation under ADR-0006's argmax.
- In a two-person Session, "1 of you has eaten here" identifies the other person exactly. Accepted: pairs already know each other's habits.
- Design copy implying durable groups must be rewritten to per-Person or per-Party-count phrasing.
- A crews table remains a clean additive migration if a retention thesis ever justifies one. It should not be added because the schema made it convenient.
