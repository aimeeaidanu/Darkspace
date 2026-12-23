//! Logging in through a site's real login page in its own window.
//!
//! The app never sees what is typed there. It only looks at which address finished
//! loading and, on the site itself, asks the webview for that site's cookies.

use crate::MAIN;
use crate::session::{Session, Site};
use reqwest::header::HeaderValue;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::webview::{Cookie, PageLoadEvent};
use tauri::{AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// Tells the dashboard a login worked. Carries the site's name.
const LOGGED_IN: &str = "logged-in";
/// Tells the dashboard that the site opened but refused the session elsewhere. Carries the
/// site's name and the HTTP status.
const LOGIN_REFUSED: &str = "login-refused";

/// Tells the dashboard that the login window couldn't get back to the site. Carries its name.
const LOGIN_STALLED: &str = "login-stalled";

/// How long the site may take to answer before the login window tries again.
const PATIENCE: Duration = Duration::from_secs(if cfg!(feature = "mock") { 2 } else { 8 });
const MAX_RETRIES: u32 = 3;

/// What a login window is doing. The webview doesn't report failed loads: after a dropped
/// connection it stays on the page before, and at the end of single sign-on that is a blank one.
#[derive(Default)]
struct Progress {
    /// Whether the page on screen is the site's own. Those are never blank steps in between.
    on_site: bool,
    /// Counts requests to the site and pages shown, to tell whether anything happened since.
    events: u32,
    retries: u32,
}

/// Deliberately matches nothing in capabilities/, so these windows can't call the app.
fn label(site: &Site) -> String {
    format!("login-{}", site.name.to_ascii_lowercase())
}

pub fn open(app: &AppHandle, session: Arc<Session>) -> Result<(), String> {
    let site = session.site;
    if let Some(window) = app.get_webview_window(&label(site)) {
        return window.set_focus().map_err(|error| error.to_string());
    }

    let start = Url::parse(&format!("{}{}", site.origin, site.login_page)).map_err(|error| error.to_string())?;
    let progress = Arc::new(Mutex::new(Progress::default()));
    let (watched, handle) = (progress.clone(), app.clone());
    let window = WebviewWindowBuilder::new(app, label(site), WebviewUrl::External(start))
        .title(format!("Log in to {}", site.name))
        .inner_size(520.0, 760.0)
        .on_navigation(move |url| {
            if site.owns(url) {
                tauri::async_runtime::spawn(retry_if_stalled(handle.clone(), site, watched.clone()));
            }
            may_load(site, url)
        })
        .on_page_load(move |window, page| {
            // There is no address bar, so the title says whose page is asking for a password.
            let host = page.url().host_str().unwrap_or("loading").to_owned();
            let _ = window.set_title(&format!("{host} · Log in to {}", site.name));

            if page.event() == PageLoadEvent::Started {
                let mut progress = progress.lock().unwrap();
                progress.on_site = site.owns(page.url());
                progress.events += 1;
            }
            if page.event() == PageLoadEvent::Finished && site.owns(page.url()) {
                tauri::async_runtime::spawn(finish(window, session.clone(), page.url().clone()));
            }
        });
    #[cfg(feature = "mock")]
    let window = window.initialization_script(crate::mock::login_script());
    window.build().map(|_| ()).map_err(|error| error.to_string())
}

pub fn close(app: &AppHandle, site: &Site) {
    if let Some(window) = app.get_webview_window(&label(site)) {
        let _ = window.close();
    }
}

/// Goes back to the site if a request to it hasn't led anywhere. Nothing typed is lost: this
/// only happens on the way back to the site, and single sign-on remembers a finished login.
async fn retry_if_stalled(app: AppHandle, site: &'static Site, progress: Arc<Mutex<Progress>>) {
    let request = {
        let mut progress = progress.lock().unwrap();
        if progress.on_site {
            return;
        }
        progress.events += 1;
        progress.events
    };
    tokio::time::sleep(PATIENCE).await;

    let Some(window) = app.get_webview_window(&label(site)) else { return };
    let give_up = {
        let mut progress = progress.lock().unwrap();
        if progress.events != request {
            return;
        }
        progress.retries += 1;
        progress.retries > MAX_RETRIES
    };
    if give_up {
        let _ = app.emit_to(MAIN, LOGIN_STALLED, site.name);
    } else if let Ok(home) = Url::parse(&format!("{}{}", site.origin, site.home)) {
        let _ = window.navigate(home);
    }
}

/// Tries the session after each of the site's pages. Until the login is complete the site
/// says no, and the window just stays open.
async fn finish(window: WebviewWindow, session: Arc<Session>, page: Url) {
    let app = window.app_handle();
    let site = session.site;

    let status = match session_cookies(&window, site) {
        Ok(Some(cookies)) => {
            let status = session.probe(&cookies).await.ok();
            if status == Some(200) {
                session.adopt(Some(cookies));
                let _ = app.emit_to(MAIN, LOGGED_IN, site.name);
                let _ = window.close();
                return;
            }
            status
        }
        _ => None,
    };

    // A signed-out home page moves on to the login page by itself. Staying there means
    // the login worked in the window but not for the app, which needs explaining.
    if page.path() == site.home {
        tokio::time::sleep(Duration::from_secs(4)).await;
        if window.url().is_ok_and(|now| now == page) {
            let _ = app.emit_to(MAIN, LOGIN_REFUSED, (site.name, status));
        }
    }
}

pub fn session_cookies(window: &WebviewWindow, site: &Site) -> Result<Option<HeaderValue>, String> {
    Ok(site.cookie_header(&stored_cookies(window, site)?))
}

/// Logs out of one site only, leaving the other session alone.
pub fn forget_cookies(window: &WebviewWindow, site: &Site) -> Result<(), String> {
    for cookie in stored_cookies(window, site)? {
        window.delete_cookie(cookie).map_err(|_| "Couldn't delete the login session")?;
    }
    Ok(())
}

/// Must run off the main thread, which has to be free to answer.
fn stored_cookies(window: &WebviewWindow, site: &Site) -> Result<Vec<Cookie<'static>>, String> {
    let origin = Url::parse(site.origin).map_err(|error| error.to_string())?;
    let mut cookies = window.cookies_for_url(origin).map_err(|_| "Couldn't read the login session")?;

    // macOS only returns exact host matches, so ask for the parent domain's cookies as well.
    let parent = Url::parse(site.parent).map_err(|error| error.to_string())?;
    cookies.extend(window.cookies_for_url(parent).unwrap_or_default());
    Ok(cookies)
}

/// Single sign-on hops across several hosts, so any HTTPS page may load, but nothing that
/// would launch another app or open a local file. The rest are used by embedded frames.
fn may_load(site: &Site, url: &Url) -> bool {
    matches!(url.scheme(), "https" | "about" | "blob" | "data") || site.owns(url)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::session::GRADESCOPE;

    fn url(value: &str) -> Url {
        Url::parse(value).unwrap()
    }

    #[test]
    fn login_window_loads_only_web_pages() {
        assert!(may_load(&GRADESCOPE, &url("https://login.example.edu/")));
        assert!(may_load(&GRADESCOPE, &url("about:blank")));
        for bad in ["http://login.example.edu/", "file:///etc/passwd", "msauth://x", "tauri://localhost/"] {
            assert!(!may_load(&GRADESCOPE, &url(bad)), "{bad}");
        }
    }
}
