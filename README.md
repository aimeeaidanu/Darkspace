# Darkspace

A faster, read-only way to use Purdue Brightspace, as a Chrome/Edge extension and a desktop app.

- **Dashboard:** your courses, and what's due next across all of them.
- **Grades:** every course at a glance. Open one for its categories and items.
- **Courses:** grades, assignments, announcements and content, including past courses.
- **Your own course names:** use the pencil next to a course.

Pages open with the last saved copy, then refresh in the background.

## What it doesn't show

- **Quiz and exam deadlines.** They aren't in the assignment list it reads. Each course links to its quizzes.
- **What you've submitted.** Submitted work stays listed until its due date.
- **A calculated course grade.** Grades are the ones Brightspace reports. Scores like 45 / 50 also get a percentage.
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

## Privacy and safety

- The only requests are `GET`s to `https://purdue.brightspace.com/d2l/api/`, plus the login pages you open yourself. There
  is no telemetry and no other server.
- **Extension:** the browser attaches its own cookies. The code never reads them, and has no permission to.
- **Desktop:** you type your password into Purdue's page. The app doesn't read that page, and the page can't call the app.
  Brightspace's cookies are held in memory by the Rust side, used only for the requests above, and never logged.
- Announcement HTML is reduced to basic formatting and `http(s)` links before it is shown.
- **Saved course data, including grades, is stored unencrypted** in your browser profile or the app's data folder. On a
  shared computer, use **Delete saved data** (extension) or **Log out** (desktop) in Settings when you're done.
  Both also delete your course names.

## Development

| Path | What it is |
| --- | --- |
| `packages/core` | API client, types, filtering and caching. No `fetch` and no Tauri: each app passes in `get(path)` and storage. |
| `packages/ui` | The Svelte dashboard both apps use. |
| `apps/extension` | Manifest V3 extension. |
| `apps/desktop` | Tauri 2 app. |
| `tools/mock-brightspace` | A local stand-in for Brightspace, used by the browser and desktop tests. |

```sh
pnpm check                                                              # types
pnpm test                                                               # unit tests (TypeScript)
pnpm --filter @darkspace/extension exec playwright install chromium   # once
pnpm test:extension                                                     # the built extension in Chromium
pnpm --filter @darkspace/desktop test:e2e                   # the desktop app in the system webview
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml            # Rust unit tests (build the desktop app once first)
```

The desktop test opens real windows for a few seconds and needs port 4599.

**Never commit real API responses, grades or cookies.** All test data is invented and lives in `packages/core/fixtures`.

### Good to know

- Don't turn on Tauri's `freezePrototype`. It applies to the login window too and leaves Microsoft's sign-in page blank.
- Grade rows don't name their category. The app asks `grades/categories/`, which students may not be allowed to read. If it
  can't, it matches items to categories by name and says so on the page. Unclear items go under "Other items".
- Without a session, Brightspace answers 403 or an empty 404, the same as for a tool an instructor turned off. Core
  checks the enrollments call before deciding which one it was.
- The app uses LP 1.65 and LE 1.101 while the server supports them, and otherwise the newest version it lists.
- Term codes use the academic year's ending year: `202710` is Fall 2026.

## Credits

The look is inspired by [Chrisandyu/canvas](https://github.com/Chrisandyu/canvas); no code is shared with it. The font is
[Cascadia Code](https://github.com/microsoft/cascadia-code) (SIL Open Font License).
