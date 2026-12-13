# ⚡ Momentum — School-First Academic Planner

A friendly planner for middle school students to keep track of homework, classes, tests, activities, home responsibilities, and study goals. Momentum gives each day a clear next step, a quiet Study Studio, and one place for the things you need to remember. **Zero runtime dependencies** — plain HTML/CSS/JS with localStorage persistence.

## Run it

```bash
npm start          # serves at http://localhost:4173 (zero-dep Node server)
```

…or open `index.html` directly in a browser, or host the folder statically (works on GitHub Pages).

```bash
npm test           # run the 535-test suite (Vitest + jsdom)
npm run test:watch
```

## Feature map

| Area | What's included |
|---|---|
| **Brand identity** | An original SVG lightning-bolt mark (indigo gradient tile) used consistently in the sidebar, login screen, favicon, PWA icons and desktop app, with dedicated maskable PWA icons for round Android launchers — recognizable anywhere it's installed |
| **Calm visuals** | The animated aurora background and cursor-following lighting are off by default and can be turned on in Settings → Appearance; button glows, card shadows and borders are dialed down for a focused, professional look |
| **Premium design system** | Centralized CSS design tokens (spacing, radii, shadows, z-index scale, focus rings), self-hosted variable fonts (Plus Jakarta Sans headings, Inter interface, tabular numerals for dates/timers), a Lucide-style inline SVG icon system that replaces interface emoji, a refined app shell with grouped & collapsible navigation and a compact icon-only sidebar, WCAG AA-verified light & dark themes, and CSS-only tooltips |
| **Dashboard** | A calm home with a smart quick add box that understands natural language (type "math test friday !!" or "read ch 4 tomorrow at 5pm" and it fills in the date, time and priority), a daily rotating quote, a one-click "Today's game plan" AI briefing, an AI day summary, clear next step, due-today and upcoming counts, review cards, today’s checklist and study sessions, class schedule, important dates, clubs and events, and a small calendar. AI help, Settings and study music stay in the top bar on every screen |
| **Move between devices** | A transfer code in Settings packs your entire planner into one text code: create it on your laptop, paste it into your phone (or any other browser/computer) and everything comes along — no account server needed |
| **My Classes** | Subject workspaces with teacher, room, icon & color, recurring class schedule slots; per-class view of assignments, upcoming tests, completed work, related notes and auto-calculated progress |
| **Assignments & study sessions** | Tasks support class, assignment type (homework / essay / project / lab / reading / revision / test-prep / quiz / test) and submission status (not started / working / ready / submitted — filterable); each assignment can carry multiple planned **study sessions** with date, time, duration and objective, toggleable from the dashboard, daily planner and task viewer |
| **Assignment templates** | One-click templates (homework, essay, lab report, project, exam prep, reading) that pre-fill type, checklist and a realistic session plan spread before the due date, skipping breaks |
| **Exams & Quizzes** | Dedicated view: every upcoming assessment grouped per class with countdown, revision sessions and minutes-revised tracking, one-click “＋ Revision session”, past/missed and recently completed sections |
| **Study timer** | Floating ⏱ timer (refresh-safe) started from any task; on finish it logs real minutes into the task's “time spent” |
| **Built-in AI helper** | Ask for a day or week summary, draft tasks from plain language, create classes and events, or break a task into smaller steps with the global chat helper. Quick task and class shortcuts are parsed on this device and previewed before saving; open-ended questions, task details needed to answer them, document text, screenshots and voice transcripts are sent to Velocity's external AI provider for a reply — see **AI privacy controls** below. Task breakdowns, study kits, estimates, writing feedback, weekly insights and suggested study plans are also available in the parts of the planner where they help |
| **Velocity, the AI coach** | The ⚡ **Ask Velocity** button (top bar, dashboard and Study Studio) opens the AI coach: it plans your day, answers "what’s due", breaks down tasks into steps and answers study questions, with quick-add shortcuts that stay on-device, and a 📷 **From a screenshot** button that reads a Google Classroom screenshot with a vision model and turns the assignments it finds into an editable preview list (untick or fix anything before adding) — pick one or several screenshots, or just drag them onto the chat or paste one with Ctrl+V; if the student named the old practice coach, that name and avatar carry over to Velocity |
| **Notes & docs** | Rich-text documents with autosave, colors, pinning and class links: font size, text color, highlight, bullet & numbered lists, insert links, page breaks, clear formatting, undo/redo |
| **Voice coach** | A 🎤 **Talk to Velocity** button in Study Studio opens hands-free voice mode: tap the mic and just talk ("What’s due this week?", "Add a task: read chapter 4 for science due Friday", "Break down my essay") — Velocity listens with the browser’s speech recognition, answers out loud in a human-sounding voice (natural/neural system voices are picked first), keeps spoken replies under 12 seconds, never records over its own speech, never reads emojis or symbols aloud, waits a full second after speaking before it listens again so it never cuts you off, and recovers from mic hiccups instead of saying the mic is unavailable; every planner change still shows a tap-to-confirm preview card first, and typing works as a fallback |
| **Study Studio** | A quiet study space with a focus timer, planned sessions, a six-step get-ready checklist, simple study tips, active-recall cards, spaced review, six original subject-tuned music styles, and optional gentle sounds for finishing tasks and reviewing cards. Music and sound effects have separate controls in Settings; music starts only when the student presses play |
| **Attachments** | Attach worksheets and instruction files (up to 2 MB each, stored locally in your browser) to any task; download from the task viewer |
| **School breaks** | Define holiday ranges in Settings; they are shaded in the calendar, flagged in the daily planner and skipped by workload balancing and smart rescheduling |
| **Task management** | Create / edit / duplicate / delete / complete; description, start & due dates, scheduled time, duration, priority (Low→Urgent), status, category, tags, estimate vs. actual time, subtask checklists, recurrence (daily / weekdays / weekly / biweekly / monthly — every option respects its interval), reminders, reference links, dependencies, notes; search, 5 sort orders, combined filters (incl. class & type); completed tasks move to a collapsible history |
| **Important Dates/Calendar** | Sidebar page embedding the full month calendar (replaces the standalone Calendar item) with your own custom important dates (add/edit/delete, shown on the calendar, dashboard and agenda), plus upcoming deadlines, tests & quizzes, activities and school breaks. Assignments you schedule on the Assignment board show up on their work day (✏️) in the calendar, My day and the agenda — with an optional start time that places them in the day's hour grid — and repeating assignments show their full repeat schedule (🔁 every week/day/month) on every future date |
| **Planning views** | Daily (hour-by-hour grid with timed sessions, drag to reschedule, 🏫 class-schedule chips with live “now” highlight, ⚖ Balance workload), Monthly calendar (overdue vs. deadline highlighting, events + break shading in cells, day dialog), Agenda (chronological groups incl. events, overdue & undated) — all synchronized through a single store |
| **Smart scheduling** | ⚖ Balance workload: moves study sessions off overloaded days to the lightest feasible day (before the due date, skipping breaks) with an approve/reject dialog; ⚖ Smart reschedule: relocates overdue work and missed sessions to realistic new days; both never change anything without your approval |
| **Conflict fixing** | Overlapping days show a **Fix with Velocity** button: the AI rearranges the day's movable study sessions and timed tasks into a chronological order with short breaks between blocks, always working around fixed classes and events. Every AI plan is validated locally before you see it, shown as a before/after diff, applied only on your approval, and reversible with one tap (an offline built-in packer takes over whenever Velocity is unreachable) |
| **Activities & events** | Dedicated events view for extracurriculars: icon, time range, location, category, notes; upcoming 30 days grouped by date with collapsible history; events appear alongside tasks in the calendar but behave differently (no completion, no priority) |
| **Recurring events** | Events can repeat daily / weekdays / weekly / biweekly / monthly (with interval) — shown with a 🔁 badge, expanded automatically across the calendar, daily planner, agenda and dashboard |
| **Weekly academic review** | One-click 📋 Weekly review on the dashboard: overdue work, deadlines and tests ahead, per-day workload bars vs. your limit, activities, and completed-this-week summary |
| **Streak tracking** | A 🔥 streak chip on the dashboard counts the days in a row you finished a task or a planned study session — visible motivation to keep momentum going; the chip disappears when the streak breaks |
| **Conflict detection** | The daily planner warns when timed events, study sessions or timed tasks overlap |
| **Storage meter** | Settings shows how much of the ~5 MB browser storage is in use and counts attachments, warning near the limit |
| **Real Mac app (.app)** | A genuine macOS application is built automatically by GitHub Actions (Electron, universal Apple Silicon + Intel) and published to [Releases](../../releases) as a .dmg/.zip. Drag to Applications; first open needs a one-time right-click → Open (unsigned free app). The app loads the live planner from the web, so content updates itself automatically — it needs an internet connection, and shows a local "Momentum needs internet" page when it can't connect. Windows gets an .exe installer in the same releases |
| **Installable app (PWA)** | Install Momentum from the live site with its own icon and window: Mac Safari → Share → **Add to Dock**; Chrome/Edge → install icon in the address bar; iPhone/iPad → Share → **Add to Home Screen**. Works offline once installed (service worker with network-first updates). Instructions are also in Settings → Install as an app |
| **Login / accounts** | Built-in per-person accounts (no third-party logins): sign up with a name, username and password (min 8 characters; email optional — collected only for password recovery and never sent anywhere), then sign in with your username **or** email + password. New accounts start completely fresh (no sample data — only the owner account keeps the built-in class schedule; sample data removed from other accounts on login, and "Load sample data" in the Danger zone keeps samples if you want them). Profiles created in earlier versions get a one-time "Finish setting up your account" prompt to pick a username + email (they can still sign in with their display name until then). Each account has fully separate data, and a 🔒 Lock button / Settings → Account details & change password controls access. Accounts can be deleted in Settings → Danger zone → Delete account (requires typing the name). Passwords are verified with standard Web Crypto PBKDF2-SHA256 (150,000 iterations, unique salt per profile); older profiles are upgraded to it automatically on their next sign-in. Note: profiles are local to this browser — they are not online accounts, there's no server, no cross-device sync; it's a lock, not bank-grade security |
| **Save health** | Boot-time storage probe: a red banner explains how to fix blocked storage (private mode / cookies), a file:// banner points to the live site, and a "Saved HH:MM" indicator in the sidebar proves saving works |
| **Categories** | 9 seeded categories; full CRUD with icon + color picker |
| **Smart prioritization** | Weighted scoring: deadline proximity, overdue boost, assigned priority, in-progress momentum, quick-win bonus, long-task drag for far-out work, dependency blocking (blocked tasks are never recommended) |
| **Analytics** | 14-day completion trend (line), overall completion (donut), category & project progress (bars), per-class progress, study time trend (hours of completed sessions), 7-day workload chart with over-limit warnings, submission pipeline, completion-by-weekday history, open-tasks-by-priority — all computed from real saved data |
| **Reminders** | Per-task reminder times + app-wide default; in-app toasts always; real device notifications only after explicit browser permission (status shown honestly in Settings) |
| **To-do list** | One place for schoolwork, home tasks and everything else, with filters for dates, classes and progress |
| **Data reliability** | Autosave to localStorage on every change, schema validation on load, 5 rolling automatic snapshots with one-click restore, JSON export/import, trash with restore for every item type, "delete all" behind confirmation |
| **AI privacy controls** | Settings → AI privacy states plainly what can be sent to the external AI provider (chat text, task and class details, document text, study content, screenshots, voice transcripts) and lets the student require a confirmation before a screenshot or a document is uploaded — both default to "always ask". The conflict fixer is deliberately minimal: it sends only opaque work tokens (w1, w2, …) with their times and durations — task titles, class names and event names never leave the device, and the AI’s reply is validated locally before anything changes |
| **Typography** | A consistent type system across every page: self-hosted **Inter Variable** for all interface text (buttons, navigation, forms, tables, cards) and **Plus Jakarta Sans Variable** for page titles, headings and section labels — both variable-weight, loaded from the app itself so nothing depends on an external font service, with system-font fallbacks. Dates, times, countdowns and statistics use tabular numerals so numbers line up in columns, and nothing renders below 11px |
| **Encrypted backups** | JSON export/import and transfer codes can be locked with a passphrase: AES-GCM 256 encryption (Web Crypto, PBKDF2 key derivation), detected automatically on import and decrypted only with the right passphrase — so a lost backup file or shared transfer code reveals nothing without the password |
| **Live Now / Next card** | Dashboard and My Day show one prominent, auto-refreshing card for what matters right now: NOW / NEXT / UPCOMING / OVERDUE / ANYTIME status, planned duration vs real tracked time and time remaining, plus Start focus, Pause, Resume, Done, Snooze and Reschedule actions — a running focus timer is always shown distinctly from a merely scheduled item, and the existing class Up-Next indicator is untouched |
| **Live homepage** | The Dashboard is a real overview, not a menu — and it fits on one screen: the week-in-numbers chart and today's plan-vs-actual timeline sit beside the to-do list in a two-column layout with compact spacing, completion percentages (today, this week, focus time vs plan) and a 7-day planned-vs-actual bar chart are visible without pressing anything, carryover only takes space when there is something to carry over, and the live cards refresh themselves as time passes |
| **Screenshot → tasks** | Velocity reads a Google Classroom screenshot and drafts the assignments it finds — anything already in the planner (even with slightly different wording, an off-by-one-day date, or no date at all) is recognized and ignored instead of duplicated, and a final duplicate check runs after edits before anything is saved |
| **Planned vs actual timeline** | A per-day timeline (from Dashboard or My Day) with two lanes: what was planned and what actually happened. Actual time comes from real focus-timer recordings and correctable manual logs, overlapping recordings are merged so time is never double-counted, and missed / delayed / completed / longer-than-estimated work is highlighted from evidence — marking a task complete never invents time. Historical days stay preserved |
| **Daily carryover** | Unfinished work from yesterday surfaces in a calm "Needs attention" section: keep it today, pick another work date (original due date preserved), leave it unscheduled, mark it done, or send it to the trash — every decision is logged in a reviewable carryover history and nothing is ever rescheduled without approval |

## Keyboard shortcuts

- `Ctrl/Cmd + K` — global search (tasks, events, categories)
- `Ctrl/Cmd + N` — quick add task
- `Esc` — close search / modal

## Architecture

```
index.html            app shell
css/styles.css        friendly design system, themes, responsive layouts
js/utils.js           date math, formatting, escaping (tested)
js/storage.js         persistence, validation, backups, trash, import/export (tested)
js/store.js           central state + actions + pub/sub, recurrence engine (tested)
js/priority.js        smart scoring, recommended-next-task, shared selectors (tested)
js/planner.js         workload distribution, smart rescheduling, templates, breaks (tested)
js/timer.js           refresh-safe study timer
js/music.js           gentle browser-generated study soundscapes
js/charts.js          dependency-free canvas charts
js/reminders.js       in-app + device notification scheduler
js/ui.js              toasts, modals, task editor, shared task item renderer
js/views/*.js         one module per planner area
                      tasks, daily, monthly, agenda,
                      activities, analytics, settings)
js/app.js             app navigation, global search, and startup
tests/                Vitest + jsdom unit and app smoke tests
```

Where your data lives: every planner item (tasks, classes, notes, study sessions,
accounts, settings) is stored only in your browser's localStorage on this device —
there is no Momentum server and no sync. The only data that ever leaves the device
is what Velocity's AI features explicitly send to the configured external AI
provider to answer a request (open-ended chat text, task and class details needed
to answer, document text, screenshots and voice transcripts — see **AI privacy
controls** above, with optional always-ask confirmations).
