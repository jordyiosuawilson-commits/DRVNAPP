<div align="center">
<img src="assets/driven/driven-logo.svg" alt="DRIVEN" width="420">

**DRIVEN Performance training app.** Est. 2024. All heart.

[Try the app](https://jordyiosuawilson-commits.github.io/DRVNAPP/) · [Built on openGym](https://github.com/DuarteSantos8/openGym)
</div>

## What it is

A workout tracker for DRIVEN Performance members: the DRIVEN Performance program built in, a
library of over 5,600 exercises, guided sessions with a rest timer, weights pre-filled from last
time, PR detection, progress charts and streaks. It works offline and installs on a phone's home
screen.

The DRIVEN Performance program (the first starter plan):

| Day | Session | Work |
|---|---|---|
| Monday | DRIVEN Strength | Back squat 5×5, bench press 5×5, bent-over row 4×8, hip thrust 3×10, plank 3×45 s |
| Tuesday | DRIVEN Athletic | Hang clean 4×3, jump squat 4×6, Bulgarian split squat 3×8, kettlebell swing 3×15, farmer's walk 3×40 s |
| Thursday | DRIVEN Upper | Incline bench 4×8, pull-up 4×8, dumbbell overhead press 3×10, seated cable row 3×12, lateral raise 3×12, hammer curl 3×12 |
| Saturday | DRIVEN Engine | Deadlift 4×5, walking lunge 3×12, burpee 3×12, mountain climber 3×40 s, hanging leg raise 3×12 |

It lives in `api/coach/core/starter-plans.js` (`DRIVEN`).

## The trial version

The trial runs at https://jordyiosuawilson-commits.github.io/DRVNAPP/ with example training data,
and keeps everything on the device it is opened on. GitHub Pages serves the `gh-pages` branch;
every push to `main` that changes the app rebuilds it there (`.github/workflows/pages.yml`). To
rebuild by hand: Actions, "Deploy the DRIVEN trial to GitHub Pages", Run workflow.

## The real app, on your own server

Accounts, sync between devices, you as coach and your clients: [deploy/README.md](deploy/README.md)
walks through it, from buying a domain to the first client. On a fresh Ubuntu server it is one line:

```bash
curl -fsSL https://raw.githubusercontent.com/jordyiosuawilson-commits/DRVNAPP/main/deploy/install.sh | sudo bash
```

## Coaching 1:1 clients

On your server, with coaching on (`TRAINERS=on`, the server kit sets it), you are the coach and
each client connects to you with a code you make on the Trainer screen. Then:

- **Daily check-in**: every client gets a card on Home (sleep, energy, soreness, stress, "something
  hurts" and a note for you). You see today's and the last two weeks on their page, and the list
  flags a rough day or pain.
- **Messages**: one conversation per client (Home, the Trainer screen, or "Message" on their page),
  with a push to their phone. Your note on a workout shows up in the conversation too.
- **Their training**: sessions, PRs, plans (you can change them directly), body weight and notes,
  each only as far as the client allows.

How it works underneath: [docs/TRAINERS.md](docs/TRAINERS.md#daily-check-ins-and-coach-chat-driven).

## Club programming (Pro Club)

The club is a gym on your server: make it once in Settings, Admin, Gyms (call it "DRIVEN Pro
Club" and add yourself as its lead), then share its join code from the Trainer screen. Members
enter it in Settings, Trainer & gym. Then:

- **You program the day** (Home card, or Club and "Program this day"): warm-up; strength as lifts
  at sets × reps @ % of 1RM; the WOD (For Time with a cap, AMRAP, EMOM, Tabata, intervals or other,
  alone, in pairs or teams of up to 6), written at Rx+, Rx, Int and Sc, and marked as a benchmark
  if it is one; accessory and skill work. Save it as a draft, or let members see it (from the day
  before). "Start from another day" copies a day in.
- **You choose what members log**: for the WOD, their time (or reps when the cap stops them),
  rounds + reps, total reps, rounds or minutes completed (an EMOM), weight lifted, percent of 1RM,
  calories, distance, longest time (a hold), points, or nothing; a line like "total calories, all
  5 rounds" says exactly what to count. Each lift can be logged too, as the weight, percent of 1RM
  or total reps, on its own leaderboard. A member who types a weight against a percent lift sees
  the percent of their own 1RM worked out for them.
- **Members see their own numbers**: each lift shows the load from their own best estimated 1RM,
  rounded to 2.5 kg, and "Start the strength" opens it as a workout with those weights.
- **Results and the leaderboard**: a member logs their result at a level. Every Rx+ ranks above
  every Rx, then Int, then Sc; For Time ranks the fastest, then everyone the cap stopped by reps.
  A benchmark shows their best earlier try and a PR when they beat it.
- **The WOD timer**: "Start the clock" on the day's WOD sets it the way you wrote it: For Time
  counting up to the cap, AMRAP counting down with a round counter, EMOM rounds, Tabata and
  intervals with work and rest. A 10 second get ready, 3-2-1 beeps, the screen kept on, and when
  it ends, "Log your result" opens with the time or rounds already filled in. It is also in Tools
  (and the stopwatch on the club screen) for any workout.
- **Public or private, their choice**: a result is on the club's leaderboard only if the member
  leaves "Show it on the leaderboard" on, and the app remembers their choice. A private result is
  seen by them and the club's coaches only. 1:1 clients are never on a leaderboard: their
  training is shared with you alone, as in the section above.

How it works underneath: [docs/TRAINERS.md](docs/TRAINERS.md#club-programming-driven).

## What DRIVEN leaves out

Body measurements (tape-measure check-ins) are switched off; body weight and progress photos
stay. The switches are in `frontend/src/lib/brand.js`.

## Built on openGym

DRIVEN is a rebrand of [openGym](https://github.com/DuarteSantos8/openGym) by Duarte Santos,
used under the GNU AGPL v3.0 (`LICENSE`). Its original README is in `OPENGYM-README.md`, and
its guides are in `docs/`. What DRIVEN changes:

- The DRIVEN logo, app icon and red (#D63731) in place of openGym's, and the name DRIVEN in
  every language pack
- The DRIVEN Performance program as the first starter plan, and in the trial's example history
- A DRIVEN section in Settings (@drivenprogramming) in place of openGym's donation links
- Advent calendar door 24 is a thank-you from DRIVEN Performance

Because of the AGPL, anyone who uses DRIVEN over a network must be able to get its source code:
this repository, linked from Settings in the app.

## Exercise media

openGym's exercise stills and animations are licensed from Gym visual for openGym only and are
not in this repository (`catalogue/media/README.md`). To show them in DRIVEN, buy a licence at
[gymvisual.com](https://gymvisual.com/).
