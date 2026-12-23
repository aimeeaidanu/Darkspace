use reqwest::header::{COOKIE, HeaderValue};
use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::Url;
use tauri::webview::Cookie;

#[cfg(not(feature = "mock"))]
const ORIGINS: [&str; 2] = ["https://purdue.brightspace.com", "https://www.gradescope.com"];
/// One host for both: their paths don't overlap.
#[cfg(feature = "mock")]
const ORIGINS: [&str; 2] = ["http://localhost:4599", "http://localhost:4599"];

/// A website the app can hold a session for, and everything it may ask of it.
pub struct Site {
    pub name: &'static str,
    pub origin: &'static str,
    /// Where cookies for the whole domain are kept.
    pub parent: &'static str,
    /// Where the login window starts.
    pub login_page: &'static str,
    /// Where a finished login ends up.
    pub home: &'static str,
    /// Any signed-in user may read this, so it tells whether a session works.
    probe: &'static str,
    may_get: fn(&str) -> bool,
    /// Cookies apply if their path covers this.
    cookie_scope: &'static str,
    /// Leaves out cookies that page scripts can read. Those are analytics, not the session.
    http_only: bool,
}

pub static BRIGHTSPACE: Site = Site {
    name: "Brightspace",
    origin: ORIGINS[0],
    parent: "https://brightspace.com",
    login_page: "/d2l/home",
    home: "/d2l/home",
    probe: "/d2l/api/lp/1.65/enrollments/myenrollments/?orgUnitTypeId=3",
    may_get: is_api_path,
    cookie_scope: "/d2l/api/",
    http_only: false,
};

pub static GRADESCOPE: Site = Site {
    name: "Gradescope",
    origin: ORIGINS[1],
    parent: "https://gradescope.com",
    login_page: "/login",
    home: "/account",
    probe: "/account",
    may_get: is_gradescope_path,
    cookie_scope: "/",
    http_only: true,
};

#[derive(Serialize)]
pub struct ApiResponse {
    pub status: u16,
    pub body: String,
}

/// Holds one site's session cookies in memory. They are never written to disk by this
/// app, logged, or handed to the dashboard page. Deliberately not `Debug`.
pub struct Session {
    pub site: &'static Site,
    cookies: Mutex<Option<HeaderValue>>,
    http: reqwest::Client,
}

impl Session {
    pub fn new(site: &'static Site) -> Self {
        let http = reqwest::Client::builder()
            // A redirect means "log in again", and following one could carry cookies elsewhere.
            .redirect(reqwest::redirect::Policy::none())
            .https_only(!cfg!(feature = "mock"))
            .referer(false)
            .timeout(Duration::from_secs(30))
            .user_agent(concat!("darkspace/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("the HTTP client has a valid configuration");
        Self { site, cookies: Mutex::new(None), http }
    }

    pub fn adopt(&self, cookies: Option<HeaderValue>) {
        *self.cookies.lock().unwrap() = cookies;
    }

    pub async fn get(&self, path: &str) -> Result<ApiResponse, String> {
        let cookies = self.cookies.lock().unwrap().clone();
        self.request(path, cookies).await
    }

    /// The status the site gives these cookies. They aren't kept.
    pub async fn probe(&self, cookies: &HeaderValue) -> Result<u16, String> {
        Ok(self.request(self.site.probe, Some(cookies.clone())).await?.status)
    }

    async fn request(&self, path: &str, cookies: Option<HeaderValue>) -> Result<ApiResponse, String> {
        let url = self.site.url(path).ok_or_else(|| format!("Not a {} path this app reads", self.site.name))?;
        let mut request = self.http.get(url);
        if let Some(cookies) = cookies {
            request = request.header(COOKIE, cookies);
        }
        // Errors are reduced to fixed text, so no request detail can end up in a log.
        let response = request.send().await.map_err(|_| format!("Couldn't reach {}", self.site.name))?;
        let status = response.status().as_u16();
        let body = response.text().await.map_err(|_| "The connection dropped")?;
        Ok(ApiResponse { status, body })
    }
}

impl Site {
    /// Builds the full URL, or None unless the app may read it. This is the check that counts
    /// for the cookies.
    fn url(&self, path: &str) -> Option<Url> {
        if !(self.may_get)(path) {
            return None;
        }
        let url = Url::parse(&format!("{}{path}", self.origin)).ok()?;
        // Parsing must not have changed where the request goes.
        let same_path = path.split('?').next() == Some(url.path());
        (self.owns(&url) && same_path).then_some(url)
    }

    pub fn owns(&self, url: &Url) -> bool {
        Url::parse(self.origin).is_ok_and(|origin| origin.origin() == url.origin())
    }

    /// Joins cookies into one header. The first cookie of a given name wins.
    pub fn cookie_header(&self, cookies: &[Cookie<'_>]) -> Option<HeaderValue> {
        let mut names = Vec::new();
        let mut pairs = Vec::new();
        for cookie in cookies {
            let applies = cookie.path().is_none_or(|path| self.cookie_scope.starts_with(path));
            let wanted = !self.http_only || cookie.http_only() == Some(true);
            if applies && wanted && !names.contains(&cookie.name()) {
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
}

/// Only the account page and course pages. Mirrors `isGradescopePath` in packages/gradescope.
fn is_gradescope_path(path: &str) -> bool {
    let course = path.strip_prefix("/courses/");
    path == "/account" || course.is_some_and(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()))
}

/// Only paths under /d2l/api/. Mirrors `isApiPath` in packages/core.
fn is_api_path(path: &str) -> bool {
    let (pathname, query) = path.split_once('?').unwrap_or((path, ""));
    let path_ok = pathname.starts_with("/d2l/api/")
        && !pathname.contains("..")
        && !pathname.contains("//")
        && pathname.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-./".contains(&b));
    let query_ok = query.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-.~%=&".contains(&b));
    path_ok && query_ok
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
            assert_eq!(BRIGHTSPACE.url(path).unwrap().as_str(), format!("{}{path}", BRIGHTSPACE.origin));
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
            assert!(BRIGHTSPACE.url(path).is_none(), "{path:?}");
        }
    }

    #[test]
    fn gradescope_allows_two_pages_only() {
        for path in ["/account", "/courses/123456"] {
            assert_eq!(GRADESCOPE.url(path).unwrap().as_str(), format!("{}{path}", GRADESCOPE.origin));
        }
        for path in [
            "",
            "/",
            "/login",
            "/logout",
            "/account/",
            "/account/edit",
            "/account?x=1",
            "/courses/",
            "/courses/1/assignments/2",
            "/courses/1?x=1",
            "/courses/../logout",
            "/courses/1#x",
            "/courses/1\r\nX: y",
            "//evil.example/account",
            "@evil.example/account",
            "https://evil.example/account",
            "/d2l/api/versions/",
        ] {
            assert!(GRADESCOPE.url(path).is_none(), "{path:?}");
        }
        assert!(BRIGHTSPACE.url("/account").is_none());
    }

    #[test]
    fn gradescope_sends_only_the_session() {
        let cookies = [
            Cookie::build(("_gradescope_session", "made-up-1")).path("/").http_only(true).build(),
            Cookie::build(("analytics", "made-up-2")).path("/").http_only(false).build(),
            Cookie::build(("unknown", "made-up-3")).path("/").build(),
        ];
        let header = GRADESCOPE.cookie_header(&cookies).unwrap();
        assert_eq!(header.to_str().unwrap(), "_gradescope_session=made-up-1");
        assert!(header.is_sensitive());
        assert!(GRADESCOPE.cookie_header(&cookies[1..]).is_none());
    }

    #[test]
    fn recognises_only_the_exact_origin() {
        for site in [&BRIGHTSPACE, &GRADESCOPE] {
            let host = site.origin.split_once("//").unwrap().1;
            assert!(site.owns(&Url::parse(&format!("{}{}", site.origin, site.home)).unwrap()));
            for other in [
                format!("https://{host}.evil.example/"),
                format!("https://evil.example/{host}"),
                format!("https://{}:8443/", host.split(':').next().unwrap()),
                format!("https://{host}@evil.example/"),
            ] {
                assert!(!site.owns(&Url::parse(&other).unwrap()), "{other}");
            }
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
        let header = BRIGHTSPACE.cookie_header(&cookies).unwrap();
        assert_eq!(header.to_str().unwrap(), "d2lSessionVal=made-up-1; d2lSecureSessionVal=made-up-3");
        assert!(header.is_sensitive());
        assert!(!format!("{header:?}").contains("made-up"));
        assert!(BRIGHTSPACE.cookie_header(&[]).is_none());
    }
}
