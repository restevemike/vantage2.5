# VANTAGE | Macro & Training Phase Baseline

Fill in real targets and import into **Meals → Training Phase Macro Baseline**. This changes only the currently active programme's phase targets. Blank values are `null`; at least one macro target must be provided.

```vantage-phase-baseline
{
  "schema": "vantage-phase-baseline-v1",
  "programmeName": "",
  "goal": "cut",
  "phaseStartDate": "2026-11-29",
  "durationWeeks": null,
  "startingWeightKg": null,
  "targetWeeklyChangeKg": null,
  "dailyTargets": { "calories": null, "protein": null, "carbs": null, "fat": null },
  "trainingDayTargets": { "calories": null, "protein": null, "carbs": null, "fat": null },
  "restDayTargets": { "calories": null, "protein": null, "carbs": null, "fat": null },
  "notes": "Targets supplied by the user, not inferred."
}
```

**Units:** Calories = kcal/day. Protein, carbs, fat = grams/day. Starting weight = kg. Weekly change is a positive kg/week magnitude; `goal` sets direction. Set `phaseStartDate` to the real start date. Separate training/rest targets are optional and fall back to daily targets where null. Unknowns stay null.

**Readiness and outcomes:** This file is not a medical assessment and does not prescribe a caloric deficit. VANTAGE measures actual macro adherence and compares saved weight/performance trends. Missing logs are not treated as zero consumption.
