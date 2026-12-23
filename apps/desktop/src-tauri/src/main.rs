#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod login;
#[cfg(feature = "mock")]
mod mock;
mod session;

use session::{ApiResponse, BRIGHTSPACE, GRADESCOPE, Session};
use std::sync::Arc;
use tauri::{AppHandle, Manager, State, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

/// The window that shows the dashboard, and the only one allowed to call commands.
const MAIN: &str = "main";

/// Separate, so nothing done with one site's cookies can reach the other.
struct Sessions {
    brightspace: Arc<Session>,
    gradescope: Arc<Session>,
}

/// The app's only route to Brightspace: a GET under /d2l/api/.
#[tauri::command]
async fn api_get(sessions: State<'_, Sessions>, path: String) -> Result<ApiResponse, String> {
    sessions.brightspace.get(&path).await
}

/// The app's only route to Gradescope: a GET of /account or /courses/{id}.
#[tauri::command]
async fn gradescope_get(sessions: State<'_, Sessions>, path: String) -> Result<ApiResponse, String> {
    sessions.gradescope.get(&path).await
}

/// Picks up a session the webview still holds from an earlier login.
#[tauri::command]
async fn restore_session(app: AppHandle, sessions: State<'_, Sessions>) -> Result<(), String> {
    restore(&app, &sessions.brightspace)
}

/// Only called while Gradescope is connected.
#[tauri::command]
async fn gradescope_restore_session(app: AppHandle, sessions: State<'_, Sessions>) -> Result<(), String> {
    restore(&app, &sessions.gradescope)
}

fn restore(app: &AppHandle, session: &Session) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(MAIN) {
        session.adopt(login::session_cookies(&window, session.site)?);
    }
    Ok(())
}

#[tauri::command]
async fn log_in(app: AppHandle, sessions: State<'_, Sessions>) -> Result<(), String> {
    login::open(&app, sessions.brightspace.clone())
}

#[tauri::command]
async fn gradescope_log_in(app: AppHandle, sessions: State<'_, Sessions>) -> Result<(), String> {
    login::open(&app, sessions.gradescope.clone())
}

/// Forgets the Gradescope session and its cookies. Brightspace stays logged in.
#[tauri::command]
async fn gradescope_log_out(app: AppHandle, sessions: State<'_, Sessions>) -> Result<(), String> {
    sessions.gradescope.adopt(None);
    login::close(&app, &GRADESCOPE);
    let window = app.get_webview_window(MAIN).ok_or("The dashboard window is gone")?;
    login::forget_cookies(&window, &GRADESCOPE)
}

/// Forgets both sessions and wipes everything the webviews stored, SSO cookies included.
#[tauri::command]
async fn log_out(app: AppHandle, sessions: State<'_, Sessions>) -> Result<(), String> {
    for session in [&sessions.brightspace, &sessions.gradescope] {
        session.adopt(None);
        login::close(&app, session.site);
    }
    let window = app.get_webview_window(MAIN).ok_or("The dashboard window is gone")?;
    window.clear_all_browsing_data().map_err(|error| error.to_string())
}

#[tauri::command]
async fn open_external(app: AppHandle, url: String) -> Result<(), String> {
    let url = Url::parse(&url).map_err(|_| "Not a valid link")?;
    if !is_web_link(&url) {
        return Err("Only web links can be opened".into());
    }
    app.opener().open_url(url.as_str(), None::<&str>).map_err(|error| error.to_string())
}

fn is_web_link(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https")
}

/// Keeps the dashboard window on the dashboard, whatever a page tries.
fn is_app_page(url: &Url) -> bool {
    let bundled = url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost");
    bundled || (cfg!(dev) && url.host_str() == Some("localhost") && url.port() == Some(4310))
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(Sessions {
            brightspace: Arc::new(Session::new(&BRIGHTSPACE)),
            gradescope: Arc::new(Session::new(&GRADESCOPE)),
        })
        .invoke_handler(tauri::generate_handler![
            api_get,
            gradescope_get,
            gradescope_log_in,
            gradescope_log_out,
            gradescope_restore_session,
            log_in,
            log_out,
            open_external,
            restore_session
        ])
        .setup(|app| {
            let window = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::default())
                .title("Darkspace")
                .inner_size(1180.0, 820.0)
                .min_inner_size(420.0, 480.0)
                .on_navigation(is_app_page);
            #[cfg(feature = "mock")]
            let window = window.initialization_script(mock::main_script());
            window.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to start the app");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(value: &str) -> Url {
        Url::parse(value).unwrap()
    }

    #[test]
    fn only_web_links_open() {
        assert!(is_web_link(&url("https://example.com/")));
        assert!(is_web_link(&url("http://example.com/")));
        for bad in ["file:///etc/passwd", "javascript:alert(1)", "mailto:a@example.com", "vscode://x", "smb://host/x"] {
            assert!(!is_web_link(&url(bad)), "{bad}");
        }
    }

    #[test]
    fn dashboard_window_stays_on_the_dashboard() {
        assert!(is_app_page(&url("tauri://localhost/index.html")));
        assert!(is_app_page(&url("http://tauri.localhost/")));
        assert!(!is_app_page(&url("https://purdue.brightspace.com/d2l/home")));
        assert!(!is_app_page(&url("https://example.com/")));
    }
}
