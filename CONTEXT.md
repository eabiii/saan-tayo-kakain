# Saan Tayo Kakain

A mobile-first app that ends group indecision about where to eat by deciding *for* the group — picking one nearby place from everyone's moods and constraints, and remembering where people have already been.

The product's whole thesis is that groups are bad at choosing. Language here should reflect that: the app **decides**, it does not **suggest**, **recommend**, or **offer options**.

## Language

### The occasion

**Session**:
One occasion of deciding where to eat, from the moment someone starts it until it expires. Ephemeral by design — it is a meal, not a relationship.
_Avoid_: Room, lobby (that's a screen), group, event

**Host**:
The person who starts a Session. The only one who may trigger the Pick or a Re-roll.
_Avoid_: Owner, creator, admin

**Joiner**:
Someone who enters a Session through a shared link or Join Code rather than starting it.
_Avoid_: Guest, invitee, member

**Participant**:
Anyone in a Session, Host included. The unit that carries a Mood, Cuisines and Avoids.
_Avoid_: User (a Person is a user; a Participant is their role in one Session), attendee

**Ready**:
A Participant who has submitted their Mood. Only Ready Participants count toward "3 of 5 ready", are judged by the Pick, and get a Visit on Arrival. A Participant who has joined but not yet submitted is still *deciding*.
_Avoid_: Done, voted, locked in, submitted (in copy)

**Party**:
The people a Session is for, as a count — what the Host declares up front. May exceed the number who have actually joined.
_Avoid_: Group size, headcount, squad, barkada

**Join Code**:
The short human-readable string that addresses a Session. Exists only once a Session has actually been shared.
_Avoid_: Room code, PIN, invite code

**Crew**:
A durable friend group. **Deliberately not a concept in this product** — listed here so the term is recognised and rejected. There are only Sessions and People.
_Avoid_: Squad, barkada, group, tropa

### Deciding

**Mood**:
The single thing a Participant is feeling, chosen from a fixed set of six. Not a filter and not a cuisine — a Mood changes *how* places are judged.
_Avoid_: Vibe, preference, filter

**Cuisine**:
An optional positive preference from a closed set of eight. Additive: picking one raises matching places, it never excludes anything.
_Avoid_: Category, type, tag

**Avoid**:
Something a Participant would rather not eat *today*. Soft, session-scoped, and never enough on its own to eliminate a place.
_Avoid_: Veto, exclusion, block, dislike

**Dietary**:
A restriction that belongs to a Person rather than an occasion — halal, vegetarian, an allergy. Absolute, remembered forever, and the only thing that can eliminate a place outright.
_Avoid_: Veto, allergy (too narrow), restriction

> **Avoid and Dietary are different concepts and must never share a word.** One is a mood; the other has consequences.

**Pick**:
The single place the app decides on. There is always exactly one — never a shortlist, never a ranking shown to the user.
_Avoid_: Result, recommendation, suggestion, match, winner

**Re-roll**:
Replacing the current Pick with the next-best place. A Host privilege, and a deliberate admission that the first answer missed.
_Avoid_: Shuffle, retry, next, skip

**Reveal**:
The moment the Pick is shown. The emotional peak of the product, and the reason a Session exists.
_Avoid_: Result screen, decision screen

**Novelty**:
How new a place is to the Party — specifically, the share of the people present who have not eaten there. The only thing that stops the app answering identically every week.
_Avoid_: Freshness, variety, discovery

### Remembering

**Person**:
A durable individual, identified by their device, who accumulates Visits and carries Dietary restrictions across every Session.
_Avoid_: Account, profile, user

**Visit**:
A record that a Person ate at a Place. Created on Arrival, not on rating — a Visit is a fact about the world, not a review.
_Avoid_: Check-in, history entry, review

**Arrival**:
Confirming the Party actually went to the Pick. The event that creates Visits, and therefore the event that feeds Novelty.
_Avoid_: Check-in, confirmation, attendance

**Sentiment**:
An optional judgement of a Visit afterwards — loved, ok, or bad. Frequently never given, and nothing load-bearing may depend on it.
_Avoid_: Rating, review, score, feedback

**Already Tried**:
That some of the Party have Visited a Place before. Always expressed as a count of the people present, never as a list of names.
_Avoid_: Been there, visited, seen

### Places

**Place**:
An eating establishment the app can pick. Every attribute except its identity may be missing.
_Avoid_: Restaurant (too narrow — a carinderia is not a restaurant), venue, business, POI

**Kainan**:
The user-facing word for a Place. Warmer and broader than "restaurant", and the right word in Taglish copy.

**Corpus**:
The app's own body of Place data, owned outright and refreshed on a schedule. Distinct from anything fetched live from a third party.
_Avoid_: Cache, database, index

**Reach**:
How far the Party is willing to travel, chosen as one of three named distances rather than a number: **Lakad** (walking), **Malapit** (nearby), **Sakay** (worth a ride).
_Avoid_: Radius, distance, range

**Submission**:
A Place a Person adds themselves because the Corpus does not have it. Part of the Corpus from the moment it is written, not a queue waiting to join it.
_Avoid_: Suggestion (the app never suggests), contribution, listing, UGC

**Promotion**:
The moment a Submission stops being visible only within its submitter's Sessions and becomes a candidate for everyone. Earned through Arrivals, never granted by approval.
_Avoid_: Approval, moderation, **verification** — nothing about a Submission is verified, least of all its Dietary conflicts. See ADR-0008.

## Taglish in the interface

The product speaks Taglish, and these are load-bearing brand terms rather than incidental copy:

- **Dito na tayo!** — the Reveal. The app's most important sentence, and an assertion, never a question.
- **Tipid** — spending little. A Mood, not a price band.
- **Sulit** — worth the money. A property of a Place, not a Mood.
- **Busog** — full, after eating. The post-meal moment.
- **Gutom** — hungry. The pre-decision state.
- **Tara!** — let's go. Joining.
- **Idagdag** — add it. The entry point for a Submission, offered when the Corpus is missing a Kainan: *"Wala dito? Idagdag."*

> **Tipid and Sulit are not the same thing** and should never be swapped. *Tipid* is about the Person's budget today; *Sulit* is about the Place's value regardless of who's paying.
