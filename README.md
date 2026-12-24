# Darkspace

A faster, read-only way to use Purdue Brightspace, as a Chrome/Edge extension and a desktop app.

- **Dashboard:** your courses, and what's due next across all of them.
- **Grades:** every course at a glance. Open one for its categories and items.
- **What if?** Press it on a course's Grades tab to edit the grades and weights in place, pick the grade you want, and see what
  it takes on the final or anything else that isn't graded yet. You can add items Brightspace doesn't list.
- **Courses:** grades, assignments, announcements and content, including past courses.
- **Your own course names:** use the pencil next to a course.
- **Gradescope, if you want it:** deadlines, submission status and scores. [Off by default](#gradescope-optional).

Pages open with the last saved copy, then refresh in the background.

## What it doesn't show

- **Quiz and exam deadlines.** They aren't in the assignment list it reads. Each course links to its quizzes.
- **What you've submitted on Brightspace.** Submitted work stays listed until its due date.
- **An official-looking calculated grade.** Grades are the ones Brightspace reports. Scores like 45 / 50 also get a percentage.
  Only **What if?** calculates a course grade, and it's an estimate.
- **Images in announcements.** Open the announcement in Brightspace to see them.

## Setup

You need [Node.js](https://nodejs.org) 22.18 or newer and [pnpm](https://pnpm.io/installation) 10.

```sh
pnpm install
```

## Browser extension

```sh
pnpm build:extension
```

1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. Choose **Load unpacked** and select `apps/extension/dist`.
3. Click the extension's toolbar button to open the dashboard.

It uses the Brightspace login you already have in that browser. If you aren't logged in, it sends you there and picks up
when you come back. After rebuilding, press the reload icon on the extension's card.

If the browser won't send your Brightspace cookies from the dashboard page, the extension switches to making its requests
from an open Brightspace tab. In that case, keep one open.

## Desktop app

This also needs [Rust](https://rustup.rs) 1.92 or newer and
[Tauri's system packages](https://v2.tauri.app/start/prerequisites/) (on a Mac, `xcode-select --install`).

```sh
pnpm desktop                      # run it in development
pnpm build:desktop                # build the app and its installers
pnpm build:desktop --bundles app  # Mac: build only the .app
```

Results are in `apps/desktop/src-tauri/target/release/bundle/`. On a Mac, the installer (`.dmg`) step can fail with
`hdiutil: create failed - Resource busy`. Run it again, or build only the `.app`.

The build isn't signed. If you copy it to another Mac, macOS will block it until you allow it under
**System Settings > Privacy & Security**.

To log in, choose **Purdue West Lafayette / Indianapolis** in the login window and finish SSO and 2FA there. Expect to log
in again after restarting the app: it doesn't save your session, and the system webview normally drops it on quit.

Passkeys and security keys may not work in the login window. Use another 2FA method, or the extension.

## Gradescope (optional)

Connect it under **Settings > Gradescope**. It shows the courses of your latest Gradescope term, with everything labeled
"Gradescope". Link each Gradescope course to its Brightspace course there, and its work appears under that course's
Assignments. Within a linked pair, assignments whose names match (ignoring case, spaces and punctuation) are shown once.
An unlinked course only shows its upcoming deadlines, on the dashboard.

- **Extension:** it uses the Gradescope login in your browser, and the browser asks you to allow access to gradescope.com.
- **Desktop:** you log in to Gradescope in its own window, with a Gradescope password. Purdue's login doesn't work on
  gradescope.com. If you only ever opened Gradescope from Brightspace, use **Forgot your password?** there to set one.
  Expect to log in again after restarting the app.

Gradescope has no public API, so this reads its web pages and can break when they change. If it can't read a page, it says
so instead of showing an empty list. It uses the regular due date, not the late one.

## Privacy and safety

- The only requests are `GET`s to `https://purdue.brightspace.com/d2l/api/`, plus the login pages you open yourself. If you
  connect Gradescope, there are also `GET`s to `https://www.gradescope.com/account` and
  `https://www.gradescope.com/courses/{id}`, and nothing else on that site. There is no telemetry and no other server.
- **Extension:** the browser attaches its own cookies. The code never reads them, and has no permission to. It can't reach
  gradescope.com until you connect, and disconnecting gives that access back. You stay logged in to Gradescope in the browser.
- **Desktop:** you type your password into Purdue's or Gradescope's own page. The app doesn't read that page, and the page
  can't call the app. Session cookies are held in memory by the Rust side, separately for each site, used only for the
  requests above, and never logged.
- Announcement HTML is reduced to basic formatting and `http(s)` links before it is shown.
- **Saved course data, including grades, is stored unencrypted** in your browser profile or the app's data folder. On a
  shared computer, use **Delete saved data** (extension) or **Log out** (desktop) in Settings when you're done.
  Both also delete your course names and what-if grades, and disconnect Gradescope. **Disconnect Gradescope** deletes only
  the saved Gradescope data and links, and on desktop its login.

## Development

| Path | What it is |
| --- | --- |
| `packages/core` | API client, types, filtering and caching. No `fetch` and no Tauri: each app passes in `get(path)` and storage. |
| `packages/gradescope` | Reads Gradescope's pages, caches them, and merges them with Brightspace's assignments. |
| `packages/ui` | The Svelte dashboard both apps use. |
| `apps/extension` | Manifest V3 extension. |
| `apps/desktop` | Tauri 2 app. |
| `apps/site` | The website, with the dashboard running on invented courses as its demo. |
| `tools/mock-brightspace` | A local stand-in for Brightspace and Gradescope, used by the browser and desktop tests. |

```sh
pnpm check                                                              # types
pnpm test                                                               # unit tests (TypeScript)
pnpm --filter @darkspace/extension exec playwright install chromium   # once
pnpm test:extension                                                     # the built extension in Chromium
pnpm --filter @darkspace/desktop test:e2e                   # the desktop app in the system webview
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml            # Rust unit tests (build the desktop app once first)
```

The desktop test opens real windows for a few seconds and needs port 4599.

**Never commit real API responses, Gradescope pages, grades or cookies.** All test data is invented and lives in
`packages/core/fixtures` and `packages/gradescope/fixtures`.

### Website

```sh
pnpm site        # http://localhost:4320
pnpm build:site  # also builds the extension and packs it as the site's download
```

Vercel deploys `main`, and gives every pull request its own preview. The settings are in `vercel.json`. After changing how
the dashboard looks, retake the page's screenshots with `pnpm --filter @darkspace/site shots` while the site is running.

Once the extension is in the Chrome Web Store, put its address in `STORE_URL` in `apps/site/vite.config.ts`. The buttons
then become "Add to Chrome", and the manual install steps go away.

### Good to know

- Don't turn on Tauri's `freezePrototype`. It applies to the login window too and leaves Microsoft's sign-in page blank.
- The webview doesn't report failed page loads. If the last hop of a login stalls, the window would stay on the blank page
  between the two sites, so the app goes back to the site by itself after a few seconds.
- Grade rows don't name their category. The app asks `grades/categories/`, which students may not be allowed to read. If it
  can't, it matches items to categories by name and says so on the page. Unclear items go under "Other items".
- What-if weights start from Brightspace's, or from points if it shares none. Weights beyond 100 count as extra credit. A
  category's row may or may not include its ungraded items, so `packages/core/src/whatIf.ts` compares it with the items to
  tell. Items that aren't in the response, often an unposted final, have to be added by hand.
- Without a session, Brightspace answers 403 or an empty 404, the same as for a tool an instructor turned off. Core
  checks the enrollments call before deciding which one it was.
- The app uses LP 1.65 and LE 1.101 while the server supports them, and otherwise the newest version it lists.
- Gradescope's rows for closed assignments you never submitted have no link or id. They are shown, and link to the course.
- Term codes use the academic year's ending year: `202710` is Fall 2026.

## Credits

The look is inspired by [Chrisandyu/canvas](https://github.com/Chrisandyu/canvas); no code is shared with it. The font is
[Cascadia Code](https://github.com/microsoft/cascadia-code) (SIL Open Font License).
