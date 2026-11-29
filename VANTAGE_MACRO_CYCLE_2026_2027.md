# VANTAGE | Macro Cycle Baselines 2026–2027

Source: **VANTAGE | Macro Goal Baselines & Cycle Logic · 2026-11-29**.
This is a compact app-readable companion to the user-supplied source document, preserving its numerical targets and schedule. It is not a food diary.

The **active goal** selects the phase block. Planned resistance days use training targets; explicit rest/recovery/LISS days use rest targets; unknown days use neutral targets. No missing meal logs count as zero intake.

## Maintenance (2026-11-29 – 2026-12-06)

```vantage-phase-baseline
{
  "schema": "vantage-phase-baseline-v1",
  "programmeName": "Extended Hybrid Heavy Duty — Maintenance to Lean Mass",
  "goal": "maintain",
  "phaseStartDate": "2026-11-29",
  "durationWeeks": 1,
  "startingWeightKg": 90.2,
  "targetWeeklyChangeKg": null,
  "dailyTargets": {
    "calories": 2600,
    "protein": 195,
    "carbs": 295,
    "fat": 70
  },
  "trainingDayTargets": {
    "calories": 2800,
    "protein": 200,
    "carbs": 340,
    "fat": 70
  },
  "restDayTargets": {
    "calories": 2400,
    "protein": 195,
    "carbs": 250,
    "fat": 70
  },
  "notes": "Maintenance calibration. Stable weekly weight, good recovery and hard-training capacity. Calibrate from reliable weight, waist, activity and food data."
}
```

---

## Lean mass (2026-12-07 – 2027-03-21)

```vantage-phase-baseline
{
  "schema": "vantage-phase-baseline-v1",
  "programmeName": "Extended Hybrid Heavy Duty — Maintenance to Lean Mass",
  "goal": "lean",
  "phaseStartDate": "2026-12-07",
  "durationWeeks": 15,
  "startingWeightKg": null,
  "targetWeeklyChangeKg": 0.12,
  "dailyTargets": {
    "calories": 2800,
    "protein": 195,
    "carbs": 330,
    "fat": 75
  },
  "trainingDayTargets": {
    "calories": 3000,
    "protein": 200,
    "carbs": 380,
    "fat": 75
  },
  "restDayTargets": {
    "calories": 2600,
    "protein": 195,
    "carbs": 285,
    "fat": 75
  },
  "notes": "Performance-led lean mass. Gain around 0.12 kg/week and improve comparable lifts without excessive waist gain."
}
```

---

## Cut / recomp (2027-03-22 – 2027-07-11)

```vantage-phase-baseline
{
  "schema": "vantage-phase-baseline-v1",
  "programmeName": "Extended Hybrid Heavy Duty — Maintenance to Lean Mass",
  "goal": "cut",
  "phaseStartDate": "2027-03-22",
  "durationWeeks": 16,
  "startingWeightKg": null,
  "targetWeeklyChangeKg": 0.3,
  "dailyTargets": {
    "calories": 2250,
    "protein": 195,
    "carbs": 225,
    "fat": 65
  },
  "trainingDayTargets": {
    "calories": 2400,
    "protein": 200,
    "carbs": 265,
    "fat": 60
  },
  "restDayTargets": {
    "calories": 2100,
    "protein": 195,
    "carbs": 185,
    "fat": 65
  },
  "notes": "Slow cut of approximately 0.30 kg/week. Defend lean mass and comparable lift performance; review repeated >5% regressions before deepening any deficit."
}
```

---

**Roadmap:** Maintenance 29 Nov–6 Dec 2026; Lean mass 7 Dec 2026–21 Mar 2027; Cut/recomp 22 Mar–11 Jul 2027.
**Decision rules:** Protein remains stable; prioritise carbs around legs/back and high-output training. If a rest day reaches around 15,000+ steps, consider +25–50 g carbohydrate as a reviewed recommendation, not an automatic target. Review at least 7 days and generally 10–14 days before baseline changes. If matched key lifts repeatedly deteriorate by >5% across two comparable exposures during a cut, investigate recovery, carbohydrate availability and setup before deepening the deficit.
