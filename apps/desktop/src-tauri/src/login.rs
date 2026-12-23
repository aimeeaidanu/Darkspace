//! Logging in through a real Brightspace page in its own window.
//!
//! The app never sees what is typed there. It only looks at which address finished
//! loading and, on Brightspace itself, asks the webview for Brightspace's cookies.

use crate::MAIN;
use crate::session::{ORIGIN, Session, cookie_header};
use reqwest::header::HeaderValue;
use std::time::Duration;
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Emitter, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const LOGIN: &str = "login";

/// Tells the dashboard a login worked.
const LOGGED_IN: &str = "logged-in";
/// Tells the dashboard that Brightspace opened but its API refused the session.
const LOGIN_REFUSED: &str = "login-refused";

pub fn open(app: &AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(LOGIN) {
        return window.set_focus().map_err(|error| error.to_string());
    }

    let home = Url::parse(&format!("{ORIGIN}/d2l/home")).map_err(|error| error.to_string())?;
    let window = WebviewWindowBuilder::new(app, LOGIN, WebviewUrl::External(home))
        .title("Log in to Brightspace")
        .inner_size(520.0, 760.0)
        .on_navigation(may_load)
        .on_page_load(|window, page| {
            // There is no address bar, so the title says whose page is asking for a password.
            let host = page.url().host_str().unwrap_or("loading").to_owned();
            let _ = window.set_title(&format!("{host} · Log in to Brightspace"));

            if page.event() == PageLoadEvent::Finished && is_brightspace(page.url()) {
                tauri::async_runtime::spawn(finish(window, page.url().clone()));
            }
        });
    #[cfg(feature = "mock")]
    let window = window.initialization_script(crate::mock::login_script());
    window.build().map(|_| ()).map_err(|error| error.to_string())
}

pub fn close(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(LOGIN) {
        let _ = window.close();
    }
}

/// Tries the session after each Brightspace page. Until the login is complete the API
/// says no, and the window just stays open.
async fn finish(window: WebviewWindow, page: Url) {
    let app = window.app_handle();
    let session = app.state::<Session>();

    let status = match brightspace_cookies(&window) {
        Ok(Some(cookies)) => {
            let status = session.probe(&cookies).await.ok();
            if status == Some(200) {
                session.adopt(Some(cookies));
                let _ = app.emit_to(MAIN, LOGGED_IN, ());
                let _ = window.close();
                return;
            }
            status
        }
        _ => None,
    };

    // A signed-out home page moves on to the login page by itself. Staying there means
    // the login worked in the window but not for the API, which needs explaining.
    if page.path() == "/d2l/home" {
        tokio::time::sleep(Duration::from_secs(4)).await;
        if window.url().is_ok_and(|now| now == page) {
            let _ = app.emit_to(MAIN, LOGIN_REFUSED, status);
        }
    }
}

/// Must run off the main thread, which has to be free to answer.
pub fn brightspace_cookies(window: &WebviewWindow) -> Result<Option<HeaderValue>, String> {
    let origin = Url::parse(ORIGIN).map_err(|error| error.to_string())?;
    let mut cookies = window.cookies_for_url(origin).map_err(|_| "Couldn't read the login session")?;

    // macOS only returns exact host matches, so ask for ".brightspace.com" cookies as well.
    let parent = Url::parse("https://brightspace.com").map_err(|error| error.to_string())?;
    cookies.extend(window.cookies_for_url(parent).unwrap_or_default());
    Ok(cookie_header(&cookies))
}

fn is_brightspace(url: &Url) -> bool {
    Url::parse(ORIGIN).is_ok_and(|origin| origin.origin() == url.origin())
}

/// Single sign-on hops across several hosts, so any HTTPS page may load, but nothing that
/// would launch another app or open a local file. The rest are used by embedded frames.
fn may_load(url: &Url) -> bool {
    matches!(url.scheme(), "https" | "about" | "blob" | "data") || is_brightspace(url)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(value: &str) -> Url {
        Url::parse(value).unwrap()
    }

    #[test]
    fn recognises_only_the_exact_origin() {
        assert!(is_brightspace(&url(&format!("{ORIGIN}/d2l/home"))));
        for other in [
            "https://purdue.brightspace.com.evil.example/d2l/home",
            "https://evil.example/purdue.brightspace.com",
            "https://purdue.brightspace.com:8443/d2l/home",
            "https://purdue.brightspace.com@evil.example/d2l/home",
        ] {
            assert!(!is_brightspace(&url(other)), "{other}");
        }
    }

    #[test]
    fn login_window_loads_only_web_pages() {
        assert!(may_load(&url("https://login.example.edu/")));
        assert!(may_load(&url("about:blank")));
        for bad in ["http://login.example.edu/", "file:///etc/passwd", "msauth://x", "tauri://localhost/"] {
            assert!(!may_load(&url(bad)), "{bad}");
        }
    }
}
