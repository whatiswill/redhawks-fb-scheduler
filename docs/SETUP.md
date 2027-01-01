# RedHawks F&B Scheduler: setup and demo

The app runs on Google Sheets. The sheet is the database; a web page on top of it is what you and your staff use.

Sheet: https://docs.google.com/spreadsheets/d/1g__pB_WyjE1m87DZCNbBPAfpec0wlyEHbABRBUwLDFE/edit

## One-time setup (about 10 minutes, on a computer)

The three files are in the repo's `src/` folder: `Code.gs`, `App.html` and `appsscript.json`.

1. Open the sheet. Go to **Extensions > Apps Script**. (If that makes a second empty project, use one and delete the other from script.google.com.)
2. In the editor, replace everything in `Code.gs` with the contents of **src/Code.gs**. Click Save.
3. Click the **+** next to Files, choose **HTML**, and name it exactly `App`. Replace its contents with **src/App.html**. Save.
4. Paste the settings file, `appsscript.json`. The editor hides it at first:
   - Click **Project Settings** (the gear on the left) and tick **Show "appsscript.json" manifest file in editor**.
   - Go back to **Editor** (the `< >` icon). Open `appsscript.json`, replace everything in it with **src/appsscript.json**, and Save.
   - This sets the time zone to Central (game dates and "today" depend on it), the V8 script engine the code is written for, and the web app settings below. If you skip it, the script runs in whatever time zone the new project picked.
5. Click **Deploy > New deployment**. Click the gear next to "Select type" and choose **Web app**.
   - Description: RedHawks Scheduler
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click Deploy, then **Authorize access**. Google warns that the app isn't verified because it's your own script: click **Advanced > Go to RedHawks F&B Scheduler (unsafe) > Allow**.
6. Copy the **Web app URL**. That link is the app.
   - Manager screens: the link as is.
   - Staff phone page: the same link with `?page=staff` on the end. The Staff screen in the app shows it with a Copy button.
7. Back in the sheet, reload the page. A **RedHawks Scheduler** menu appears. Choose **Set admin PIN for the web app** and pick a PIN. Until you do, the manager screens stay closed (there is no default PIN). Staff pages work either way. After 10 wrong PINs in a row the manager screens close for 15 minutes, even for the right PIN; running **Set admin PIN** again opens them at once.

After changing the code later, use **Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy** so the same link picks up the change.

## What's in the sheet

| Tab | What it holds |
|---|---|
| Schedule | Your grid: one row per person, one column per home game. Same colors as your old sheet. Rows 6-8 are the party decks: type the group's name when a deck sells. |
| Availability | Y or N per person per game. Staff fill this in from their phones. |
| Staff | Home spot, "only works home spot" (grandfathered), roles they can work, spots they won't work, spots they prefer, phone. Column K "Former staff": `Yes` for someone who left (see below). |
| Call-outs | Made the first time someone drops through the app: when it was logged, the game, who, the spot they were in, and why (Sick, Called out, No-show). |
| Spots | Every stand and how many people it needs. "Party deck" spots only count when the deck is sold. |
| Games | Home schedule. Don't paste a new season over it: use **Start a new season** below, so old marks don't slide onto new dates. |

Rows on Schedule, Availability and Staff line up by position. Add new people at the bottom of Staff, then run **RedHawks Scheduler > Add rows for new staff**.

**Don't sort Staff or Games, or delete rows in the middle.** That would move everyone's marks onto the wrong person or date. Two guards:
- **RedHawks Scheduler > Warn before anyone sorts or deletes rows** (run it once): Sheets then asks before anyone changes the name columns of Staff, Schedule and Availability or the date column of Games. It's a warning, not a lock. Adding someone at the bottom shows it once too: press OK.
- The app remembers which name was on which row. If names or games turn up in different rows later, it stops saving (manager screens, staff page and menu), shows why, and Check for problems lists it first. Undo the sort (Edit > Undo, or File > Version history). If you really did line Schedule and Availability back up by hand, choose **Rows are lined up: clear the warning**.
- It also checks that the names in Schedule column B and Availability column A sit on the same rows as on Staff. If they don't (Schedule or Availability sorted on its own, or a "Party deck rows on Schedule" setting that doesn't match the Schedule tab), it stops saving the same way and says which rows are off. Fixing the cause clears it by itself.

**Someone quits:** don't delete their row (every row below would slide onto someone else's schedule). Type `Yes` in column K ("Former staff") on the Staff tab, or tick **Former staff** when you edit them on the app's Staff screen. They are never auto-filled or offered as a replacement, drop off the staff page's name list and the availability form, and are hidden from the Season grid and the bench lists. Their past shifts stay. If they still have upcoming shifts, the app offers to clear them when you tick **Former staff** on the Staff screen (or run **RedHawks Scheduler > Clear upcoming shifts of former staff** after typing `Yes` in the sheet). It asks first, leaves past games as they were, shows which spots that opens, and notes each cleared shift on the Call-outs tab. Until then, **Check for problems** lists them.

**A rainout made up as a doubleheader:** add the makeup game as a new row at the bottom of Games, even though it's out of date order (a row in the middle would slide every mark after it onto the wrong date). The app adds its column to Schedule and Availability and writes its date and times on top. Nobody has answered for it yet: on **Game day** it lists everyone who hasn't said whether they can work it, and **Ask them** gives a ready text for each person (or one for a group text) asking them to mark it on the phone page. Their answers then show on Availability, and auto-fill can use them. The app doesn't copy anyone's answer from the original date, since the makeup date may not suit them. Clear the rained-out game's column with **Clear game** so nobody thinks it's still on.

**Someone says they can't work a game they're already on:** changing it on the phone page doesn't take them off, and the page tells them to text you. On **Game day** their name turns red with "(said can't)", and on **Season** their cell gets a red outline, so you can drop them and find cover.

**Typos on the Staff tab:** Home spot, Won't work and Prefers must be spelled like a name on the Spots tab, and Can work like a "Role needed" on the Spots tab. A typo there used to fail silently (the person was just never placed, or their no-go was ignored). **Check for problems** now lists each one at the top with the closest real name, for example `home spot "Leine Lodge" is not on the Spots tab... Did you mean "Leines"?`. Saving a person on the app's Staff screen shows the same warnings for that person.

## Setting up another team (no code changes)

Nothing about the RedHawks is written into the code any more except as the fallback: names, color, who staff should ask, time zone and layout come from an optional **Settings** tab. The RedHawks sheet has no Settings tab, so it keeps the RedHawks values and looks and works exactly as before.

For a new team, starting from a blank Google Sheet:

1. Paste `Code.gs`, `App.html` and `appsscript.json` into **Extensions > Apps Script** as in the one-time setup above (the file and the web app steps are the same). Reload the sheet; a **Scheduler** menu appears.
2. Choose **Scheduler > Set up this sheet for a new team**. It adds four tabs with their headings: **Settings**, **Staff**, **Spots**, **Games**.
3. Fill in **Settings**:

| Setting | What it does | Blank means |
|---|---|---|
| Team name | Titles ("Lakeport Herons F&B Scheduler") and the ready-made texts ("at the Lakeport Herons game") | no team name in titles or texts |
| App name | Title of the manager screens | team name + "F&B Scheduler" |
| Staff page title | Title of the staff phone page and the availability form | team name + "Food & Beverage" |
| Sheet menu name | This menu's name (reload the sheet after changing it) | team name + "Scheduler" |
| Manager first name | "Ask Casey to add you", and signs the texts | "your manager", texts unsigned |
| Main color | Top bar and main buttons, a hex code like `#12627a` | RedHawks red |
| Time zone | Like `America/New_York`: call-out log times, "today" | the sheet's own time zone (File > Settings) |
| Staff report (minutes before first pitch) | Fills in report times left blank on Games, like `120` | type report times on Games |
| Party deck rows on Schedule | How many party deck rows Schedule has, 1 to 12. Set it before step 5: it decides which row the staff list starts on (3 rows = staff from row 11, 4 rows = from row 12) | 3 |

4. Fill in **Spots** (one row per stand; type `Party deck` under When for decks), **Staff** (one row per person) and **Games** (Date like `Fri 5/7/2027`, First pitch, Staff report, Opponent / promotion).
5. Run **Set up this sheet for a new team** again. It builds **Schedule** (dates across the top, one party deck row per deck, open spots, one row per person) and **Availability**. If Spots lists more party decks than the Settings row allows, it says so and builds nothing until you raise the number.
6. Set an admin PIN, publish the web app and share the staff link, as above.

The setup only ever adds tabs that are missing; it never changes a tab that's already there. Run on the RedHawks sheet, it adds only a Settings tab filled with the RedHawks values, which changes nothing.

Still the same for every team: the column layout of each tab, the colors of the Schedule tab itself (set them with Format > Conditional formatting if you want them), and the built-in RedHawks shorthand for cells (`Leine Lodge`, `UND`...). Another team teaches the app its own short forms in column F ("Also called") on Spots.

## Starting a new season

Schedule and Availability line up with Games by position: column D is the first game on Games, column E the second, and so on. If you paste next year's games over this year's, every old mark slides onto a different date. So do it in one step:

1. Add a tab named exactly **New games**. Paste next season's games into it from A1, in the same four columns as Games (Date, First pitch, Staff report, Opponent / promotion), one game per row. A header row is fine. The 2027 list is ready to paste.
2. Choose **RedHawks Scheduler > Start a new season (saves a copy first)**. It checks the new games (real dates, in order, and later than this season), then shows what will happen.
3. Type `NEW SEASON` and press OK.

What it does, in this order:
- Saves every tab of the current season into a new Google Sheet in your Drive, named like "RedHawks F&B Scheduler - 2026 season (saved 2026-12-25)", and checks the copy matches. If it doesn't, nothing is emptied.
- Empties the game columns of Schedule (shifts, party deck sales, open spots) and Availability (every Y/N). Names in columns A to C stay.
- Puts the new games on Games, writes the new dates across the top of Schedule and Availability, and refreshes the open-spots row.
- Closes the old availability form and renames its answers tab (for example "2026 answers (old) 1"), because its game numbers point at the old dates. Make a new form afterwards.
- Adds a line to a **Past seasons** tab with a link to the saved copy, and removes the New games tab.

Staff and Spots are not touched: names, home spots, locked stands, no-gos, preferences and phones carry over. This only runs from the sheet menu, never from the web app or the staff link.

## Paper backup for game day
If the app or the ballpark's internet goes down, you still need the crew list. On **Game day**, pick the game and tap **Crew sheet to print**, then **Print or save as PDF**. Do it the day before (and again if you make late changes; the sheet says when it was printed).

- One letter page for a normal game: each stand, who works it, role, report time, and a blank line for each open spot. A time written in a cell ("Start 7:30") shows as that person's report time.
- A box to check as each person arrives. People asked but not confirmed are marked. People working a spot that isn't on the Spots tab (or an unsold deck) are listed under "Also working".
- Phone numbers are left off, because the paper sits at the stands. Tick **Add phone numbers** for a copy a lead keeps; it says to shred it after the game.
- Saving as a PDF on your phone works too (Print, then share or save the PDF), so the list is there with no signal.

## What you can type in a Schedule cell

The app reads the same shorthand as your 2026 sheets:

| You type | The app reads it as |
|---|---|
| `OFF`, `N/A` | Off for that game |
| `Sick`, `Called out`, `No-show`, `Dropped` | Off for that game, and counted as a call-out on the Staff screen |
| `X` | Working their home spot |
| A spot name, or a short form: `Conc. 6`, `Till 7`, `Leine Lodge`, `Captain`, `DD 3rdB`, `UND`, `Surfside` | Working that spot |
| Anything ending in `?` (or starting with `? `) | Asked, not confirmed yet (blue) |
| A note: `Start 7:30`, `w/ Bud`, `at 1pm`, `12 arrival` | Working their home spot, with the note kept |
| A spot plus a note: `IceCream(to7:30)`, `Picnic LN` | That spot, with the note kept |
| A role: `Beer`, `Alternate`, `Concessions` | Working, spot not set yet |

Anything else shows up under **Check for problems** so you can fix it. To teach the app another short form for a spot, type it in column F ("Also called") on the Spots tab, separated by commas.

## How auto-fill decides

1. People locked to their stand get it whenever they're available.
2. Everyone else with a home spot gets it if they're available and it has room. When more people share a home spot than it needs (for example Food Runners), whoever has worked the fewest games so far goes first.
3. Remaining open spots are filled hardest-first (the spot with the fewest people who could work it), picking whoever prefers that spot, then alternates, then whoever has worked the fewest games so far.
4. Nobody is ever placed where they said they won't work, on a game they marked N, or in a role they can't do.
5. Anything you've already typed in a cell (including OFF) is left alone.

## Demo script for Thursday

1. **Game day:** pick Fri 5/22 (home opener). Show the yellow "available" people, then press **Auto-fill this game**. Point out the badge showing what's still open and why.
2. **Someone drops:** tap a name > **Dropped: find a replacement** > pick why (Sick, Called out, No-show). Their cell keeps the reason, so the season has a record, and a line goes on the Call-outs tab. The list shows only people who are free, qualified and willing, ranked. Tap **Text & ask** (opens a pre-written text on your phone and marks them blue once the texting app opens) or **Assign**. On a Windows or Linux computer, which can't send texts, the buttons are **Copy text** and **Mark asked** instead, so nobody turns blue until you've actually asked them. If nobody is free, it lists people already working another spot in that game who could move over, marked **Move**: it says who is free to take their old spot, or flags **Move, leaves a gap** when nobody is. Nothing moves until you tap **Move here**; then it asks who should cover the spot they left. It never suggests a no-go spot, a role someone can't do, or moving a stand owner off their own stand.
3. **Party deck sells:** tap **Deck sold**, type the group, and let it fill the pourers. Only that deck is filled; the rest of the game stays as it is. If it can't fill every pourer, the same cover list (with moves) opens for the deck.
4. **Season:** the whole grid in your colors. **Auto-fill every game** builds the season in seconds.
5. **Staff phone page:** open the `?page=staff` link on a phone, pick a name, enter the last 4 of their phone (demo: Taylor Brekke, 6568). Show availability, preferred and no-go spots, and their shifts.
6. **Problems:** checks for anyone scheduled while unavailable, in a no-go spot, or outside their locked stand.

## Demo data

Games are your real 2026 home schedule. Staff names and phone numbers are made up (701-555 numbers), and availability is random. Replace the Staff and Games tabs with real data when you're ready.

## Working with ChatGPT and Gemini

- **ChatGPT:** Settings > Connectors > Google Drive, then point it at this sheet.
- **Gemini** (formerly Duet AI) works inside Google Sheets directly.
- Everyone works in the same sheet, so there's one file of record.

## Later, not needed for Thursday

- Automatic texts (needs a Twilio account, a few cents per text).
- GPT inside the app, such as drafting shift messages (needs an OpenAI API key).
- Separate data per team for other clubs.
