# Weekly coach

Once a week Claude analyses the training of one account (outside the app) and adjusts its plan. The app shows the result: the plan on Today, and the summary under "Weekly review".

All database access goes through `scripts/coach.mjs`. It only works for accounts with the coach features enabled, never changes logged sets, and validates every plan before saving.

```bash
node scripts/coach.mjs report felix29
node scripts/coach.mjs apply felix29 plan.json --dry-run
node scripts/coach.mjs apply felix29 plan.json
```

## Goals and situation

- Main goal: build muscle and lose fat. On the side: more mobility, and learning a few skills (L-sit and handstand first).
- Winter: training happens in the basement, not at the calisthenics park. Dip bars, parallettes and something for lateral raises are in use there. No pull-up bar is known, so don't plan pull-ups or chin-ups until Felix says there is one or logs them again.
- In spring, ask whether the park is an option again.

## Rules for adjusting the plan

- Compare the plan with what was actually done, and take skip reasons, soreness, steps and the body-weight trend into account. Missing check-ins mean "unknown", not zero.
- Consistency first. If less than about two thirds of the plan was done, make it shorter or move days instead of adding work.
- Progress an exercise only if its targets were met: one or two more reps per set. Beyond roughly 15-20 reps, use a harder variation or weight instead. Change set counts by at most one or two sets per muscle per week.
- Soreness "strong", or still sore on the next training day: fewer sets for that muscle. Reason "pain": take the exercise out, choose a pain-free alternative, and recommend getting persistent pain checked. Never diagnose.
- Every muscle about twice a week, legs included. Aim for 1-3 reps before failure on most sets. Sessions stay under about 45 minutes.
- After a break of more than a week, restart with less than before the break.
- Judge body weight by the weekly average, never by single days. Losing about 0.25-0.5 % per week is enough. Don't recommend crash diets.
- Raise the step goal by at most 1000 per week, and only when the current one is mostly reached.
- `secondsSincePreviousSet` is only plausible rest between 30 and 1200 seconds. Shorter gaps are sets logged together afterward.

The summary is in German, addresses Felix with "du", stays under about 150 words, is honest without blame, and names concrete numbers and what changed and why.

## Plan file

`weekday` is 0 for Sunday to 6 for Saturday. Exercise names must match the report's `catalog` exactly, and targets must fit the tracked fields, with one entry per set (`null` = open).

```json
{
  "summary": "Text shown in the app",
  "stepGoal": 7000,
  "newExercises": [],
  "workouts": [
    {
      "name": "Ganzkörper A",
      "weekday": 2,
      "exercises": [
        { "name": "Dips", "sets": 3, "reps": [8, 8, 7], "restSeconds": 90 },
        { "name": "L-Sit", "sets": 3, "timeSeconds": [10, 10, 8], "restSeconds": 60 }
      ]
    }
  ]
}
```

Each review stores the plan it applied, so an earlier one (see `reviews` in the report) can be applied again.
