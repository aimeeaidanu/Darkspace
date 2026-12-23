use reqwest::header::{COOKIE, HeaderValue};
use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::Url;
use tauri::webview::Cookie;

#[cfg(not(feature = "mock"))]
pub const ORIGIN: &str = "https://purdue.brightspace.com";
#[cfg(feature = "mock")]
pub const ORIGIN: &str = "http://localhost:4599";

/// Any signed-in user may list their own enrollments, so this tells whether a session works.
const PROBE: &str = "/d2l/api/lp/1.65/enrollments/myenrollments/?orgUnitTypeId=3";

#[derive(Serialize)]
pub struct ApiResponse {
    pub status: u16,
    pub body: String,
}

/// Holds the Brightspace session cookies in memory. They are never written to disk by this
/// app, logged, or handed to the dashboard page. Deliberately not `Debug`.
pub struct Session {
    cookies: Mutex<Option<HeaderValue>>,
    http: reqwest::Client,
}

impl Session {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            // A redirect means "log in again", and following one could carry cookies elsewhere.
            .redirect(reqwest::redirect::Policy::none())
            .https_only(!cfg!(feature = "mock"))
            .referer(false)
            .timeout(Duration::from_secs(30))
            .user_agent(concat!("darkspace/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("the HTTP client has a valid configuration");
        Self { cookies: Mutex::new(None), http }
    }

    pub fn adopt(&self, cookies: Option<HeaderValue>) {
        *self.cookies.lock().unwrap() = cookies;
    }

    pub async fn get(&self, path: &str) -> Result<ApiResponse, String> {
        let cookies = self.cookies.lock().unwrap().clone();
        self.request(path, cookies).await
    }

    /// The status Brightspace gives these cookies. They aren't kept.
    pub async fn probe(&self, cookies: &HeaderValue) -> Result<u16, String> {
        Ok(self.request(PROBE, Some(cookies.clone())).await?.status)
    }

    async fn request(&self, path: &str, cookies: Option<HeaderValue>) -> Result<ApiResponse, String> {
        let url = api_url(path).ok_or("Not a Brightspace API path")?;
        let mut request = self.http.get(url);
        if let Some(cookies) = cookies {
            request = request.header(COOKIE, cookies);
        }
        // Errors are reduced to fixed text, so no request detail can end up in a log.
        let response = request.send().await.map_err(|_| "Couldn't reach Brightspace")?;
        let status = response.status().as_u16();
        let body = response.text().await.map_err(|_| "The connection dropped")?;
        Ok(ApiResponse { status, body })
    }
}

/// Builds the full URL, or None unless it stays under /d2l/api/ on Brightspace. Mirrors
/// `isApiPath` in packages/core, and is the check that counts for the cookies.
fn api_url(path: &str) -> Option<Url> {
    let (pathname, query) = path.split_once('?').unwrap_or((path, ""));
    let path_ok = pathname.starts_with("/d2l/api/")
        && !pathname.contains("..")
        && !pathname.contains("//")
        && pathname.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-./".contains(&b));
    let query_ok = query.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-.~%=&".contains(&b));
    if !path_ok || !query_ok {
        return None;
    }
    let url = Url::parse(&format!("{ORIGIN}{path}")).ok()?;
    let origin = Url::parse(ORIGIN).ok()?;
    (url.origin() == origin.origin() && url.path().starts_with("/d2l/api/")).then_some(url)
}

/// Joins cookies into one header. The first cookie of a given name wins.
pub fn cookie_header(cookies: &[Cookie<'_>]) -> Option<HeaderValue> {
    let mut names = Vec::new();
    let mut pairs = Vec::new();
    for cookie in cookies {
        let applies = cookie.path().is_none_or(|path| "/d2l/api/".starts_with(path));
        if applies && !names.contains(&cookie.name()) {
            names.push(cookie.name());
            pairs.push(format!("{}={}", cookie.name(), cookie.value()));
        }
    }
    if pairs.is_empty() {
        return None;
    }
    let mut header = HeaderValue::from_str(&pairs.join("; ")).ok()?;
    header.set_sensitive(true);
    Some(header)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_api_paths() {
        for path in [
            "/d2l/api/versions/",
            "/d2l/api/le/1.101/9001/content/toc",
            "/d2l/api/lp/1.65/enrollments/myenrollments/?orgUnitTypeId=3&bookmark=a%2Bb",
        ] {
            assert_eq!(api_url(path).unwrap().as_str(), format!("{ORIGIN}{path}"));
        }
    }

    #[test]
    fn rejects_everything_else() {
        for path in [
            "",
            "/d2l/home",
            "/d2l/apiary/",
            "https://evil.example/d2l/api/",
            "//evil.example/d2l/api/",
            "@evil.example/d2l/api/",
            ".evil.example/d2l/api/",
            "/d2l/api/../lms/logout",
            "/d2l/api/%2e%2e/lms/logout",
            "/d2l/api//evil.example",
            "/d2l/api\\..\\home",
            "/d2l/api/versions/#x",
            "/d2l/api/versions/\r\nX: y",
            "/d2l/api/?next=https://evil.example",
        ] {
            assert!(api_url(path).is_none(), "{path:?}");
        }
    }

    #[test]
    fn cookie_header_is_marked_sensitive_and_hides_its_value() {
        let cookies = [
            Cookie::build(("d2lSessionVal", "made-up-1")).path("/").build(),
            Cookie::build(("d2lSessionVal", "made-up-parent-domain")).path("/").build(),
            Cookie::build(("elsewhere", "made-up-2")).path("/other").build(),
            Cookie::new("d2lSecureSessionVal", "made-up-3"),
        ];
        let header = cookie_header(&cookies).unwrap();
        assert_eq!(header.to_str().unwrap(), "d2lSessionVal=made-up-1; d2lSecureSessionVal=made-up-3");
        assert!(header.is_sensitive());
        assert!(!format!("{header:?}").contains("made-up"));
        assert!(cookie_header(&[]).is_none());
    }
}
