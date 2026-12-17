# 2. A new primary takes effect at respawn

Date: 2026-12-17 · Status: accepted · Ticket #93

## Context

The fixed primary in #72 prevented a player from countering an opponent by changing class after a death. It also left a player who wanted to try another class waiting for the entire match. We accept counter-picking between lives while keeping a fight fair within each life.

## Decision

The match menu lets a player choose a primary for their next life, including while waiting to respawn. A later choice replaces the request. Choosing the current primary cancels it. Only the player sees the request. The HUD marks it and the death screen shows the change in weapon, health and speed alongside the timer.

The host applies the request when the player respawns. A team switch already ends the current life, so its respawn also applies the choice. Until then their weapon, ammunition, health and movement are unaffected. Only an applied change carries into the next Muster. The match ending discards an unused request.

## Consequences

The Muster, late entry and training keep their immediate choices. Single weapon and Tampieste offer no next-life choice. Bots keep their existing primary. Both hosts use the same rules, including when the offline room pauses while its menu is open.
