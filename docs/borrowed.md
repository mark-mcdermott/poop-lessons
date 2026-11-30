# What came from Fullstack Wolfpack

pooplessons took the education core of
[fullstackwolfpack](https://github.com/mark-mcdermott/fullstackwolfpack)
and nothing else. This says what came across, where it is now, and what
changed. Paths on the left are under `apps/site/src/app/` there.

| There | Here | What changed |
| --- | --- | --- |
| `core/generation.ts` | `packages/lessons/src/generation.ts` | The segment roles (hook, mechanism, predict, reveal, check) and the rules about them came whole. `derive` became `apply`. Code exercises, the git simulator and the developer vocabulary rules stayed behind. A course is now an outline and then one lesson at a time. |
| `core/learning.ts` | `learning.ts` | XP numbers unchanged. Streak days are strings. Levels are a formula and not a table. |
| `core/grader.ts`, `server/grader.ts` | `grading.ts`, `server/grader.ts` | The same prompts and fallback, reworded for any learner. |
| `core/review.ts`, `server/review.ts` | `review.ts`, `server/review.ts` | SM-2 unchanged, with the ten-minute relearn. A card points at a question and nothing else. |
| `core/adaptive.ts` | `pacing.ts` | The 85% band unchanged. It now goes into the next lesson's prompt. Elo and the mastery gate are gone: a lesson opens when the one before is finished. |
| `core/tutor.ts`, `server/tutor.ts` | `tutor.ts`, `server/tutor.ts` | The same grounding and modes. No name for the tutor. |
| `core/achievements.ts` | `badges.ts` | The same idea, worked out on read. New badges. |
| `core/access.ts`, `core/billing.ts`, `server/billing.ts` | `plan.ts`, `server/billing.ts` | The same free limit of three. Review is free here. The plan is read from the subscription's status and stored nowhere else. |
| `server/llm.ts`, `server/provider.ts` | `server/llm.ts` | The same raw `fetch`. A learner's own key is gone: the site's key writes everything. |
| `server/course-store.ts`, `server/enroll.ts`, `server/learning.ts` | `server/courses.ts`, `server/learning.ts` | Rewritten for the new tables and the lesson-at-a-time flow. |

Left there: the arcade, ROMs and games, focus sessions, friends and the
leaderboard, guest mode, built-in seeded courses, tailoring, diagnostics,
glossary links, the catalog of topics, and the phone and desktop shells.

## Why a lesson at a time

Wolfpack wrote a whole course in one call. That is minutes of waiting, and
one failure away from nothing. Here the outline is one small call and each
lesson another, made when its learner is about to reach it: the first when
the course is made, each next one when the lesson before is finished. A
lesson can then be told what the earlier ones taught and pitched from how
the last answers went.
