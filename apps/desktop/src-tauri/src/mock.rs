//! Lets e2e/run.ts drive the real windows against the mock server. Compiled only with
//! `--features mock`, which also takes the app off the real Brightspace address.

fn script(variable: &str) -> String {
    std::env::var(variable).unwrap_or_default()
}

pub fn main_script() -> String {
    script("MOCK_MAIN_SCRIPT")
}

pub fn login_script() -> String {
    script("MOCK_LOGIN_SCRIPT")
}
