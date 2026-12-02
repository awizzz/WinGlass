//! Developer and analytics tiles: Plausible and Dub (14 days of visitors / clicks), Resend (emails
//! this week), Linear (issues assigned to you), Supabase (API requests and service health), a
//! GitHub overview (notifications, open pull requests, review requests, stars) and OpenCode usage
//! read from its local history. Every key is the user's own, kept with DPAPI.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use chrono::{DateTime, Duration as ChronoDuration, Local, NaiveDate, Utc};
use serde_json::{Value, json};

use super::api_poller::{CLIENT, local_iana_zone};

fn number(v: &Value) -> Option<f64> {
    match v {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.parse().ok(),
        _ => None,
    }
}

async fn send(req: reqwest::RequestBuilder) -> Result<Value, String> {
    let resp = req.send().await.map_err(|e| format!("network error: {e}"))?;
    match resp.status().as_u16() {
        401 | 403 => Err("the service refused the key".into()),
        404 => Err("not found: check the site or project name".into()),
        code if !(200..300).contains(&code) => Err(format!("HTTP {code}")),
        _ => resp.json().await.map_err(|e| format!("invalid JSON: {e}")),
    }
}

/// The last 14 days, oldest first, ending today.
fn last_14_days() -> Vec<NaiveDate> {
    let today = Local::now().date_naive();
    (0..14).rev().map(|i| today - ChronoDuration::days(i)).collect()
}

/// `{ daily: [14], week, previousWeek, change }` from per-day counts.
pub fn fortnight(counts: &HashMap<NaiveDate, f64>, label: &str) -> Value {
    let daily: Vec<f64> = last_14_days().iter().map(|d| counts.get(d).copied().unwrap_or(0.0)).collect();
    let week: f64 = daily[7..].iter().sum();
    let previous: f64 = daily[..7].iter().sum();
    let change = if previous > 0.0 { (week - previous) / previous * 100.0 } else { 0.0 };
    json!({ "label": label, "daily": daily, "week": week, "previousWeek": previous, "change": change })
}

// ---------------------------------------------------------------- Plausible

pub fn plausible_counts(v: &Value) -> HashMap<NaiveDate, f64> {
    v["results"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|row| {
            let day = NaiveDate::parse_from_str(row["dimensions"][0].as_str()?.get(..10)?, "%Y-%m-%d").ok()?;
            Some((day, number(&row["metrics"][0])?))
        })
        .collect()
}

pub async fn plausible(base: &str, site: &str, key: &str) -> Result<Value, String> {
    let days = last_14_days();
    let base = if base.trim().is_empty() { "https://plausible.io" } else { base.trim().trim_end_matches('/') };
    let body = json!({
        "site_id": site.trim(),
        "metrics": ["visitors"],
        "date_range": [days[0].to_string(), days[13].to_string()],
        "dimensions": ["time:day"],
    });
    let v = send(CLIENT.post(format!("{base}/api/v2/query")).bearer_auth(key).json(&body)).await?;
    Ok(fortnight(&plausible_counts(&v), site.trim()))
}

// ---------------------------------------------------------------- Dub

pub fn dub_counts(v: &Value) -> HashMap<NaiveDate, f64> {
    v.as_array()
        .into_iter()
        .flatten()
        .filter_map(|row| {
            let day = DateTime::parse_from_rfc3339(row["start"].as_str()?).ok()?.with_timezone(&Local).date_naive();
            Some((day, number(&row["clicks"])?))
        })
        .collect()
}

pub async fn dub(key: &str) -> Result<Value, String> {
    let zone = local_iana_zone();
    let v = send(CLIENT.get("https://api.dub.co/analytics").bearer_auth(key).query(&[
        ("event", "clicks"),
        ("groupBy", "timeseries"),
        ("interval", "30d"),
        ("timezone", zone.as_str()),
    ]))
    .await?;
    Ok(fortnight(&dub_counts(&v), "Dub"))
}

// ---------------------------------------------------------------- Resend

/// Resend writes `2026-12-01 10:00:00.123456+00`.
pub fn resend_time(text: &str) -> Option<DateTime<Utc>> {
    let iso = text.replacen(' ', "T", 1);
    let iso = if iso.ends_with("+00") { format!("{iso}:00") } else { iso };
    DateTime::parse_from_rfc3339(&iso).ok().map(|d| d.with_timezone(&Utc))
}

pub async fn resend(key: &str) -> Result<Value, String> {
    let since = Utc::now() - ChronoDuration::days(7);
    let (mut sent, mut delivered, mut bounced) = (0u32, 0u32, 0u32);
    let mut after: Option<String> = None;
    'pages: for _ in 0..20 {
        let mut query = vec![("limit", "100".to_string())];
        if let Some(a) = &after {
            query.push(("after", a.clone()));
        }
        let page = send(CLIENT.get("https://api.resend.com/emails").bearer_auth(key).query(&query)).await?;
        let items = page["data"].as_array().cloned().unwrap_or_default();
        for email in &items {
            let Some(at) = email["created_at"].as_str().and_then(resend_time) else { continue };
            if at < since {
                break 'pages;
            }
            sent += 1;
            match email["last_event"].as_str().unwrap_or_default() {
                "delivered" | "opened" | "clicked" => delivered += 1,
                "bounced" | "complained" => bounced += 1,
                _ => {}
            }
        }
        if page["has_more"].as_bool() != Some(true) {
            break;
        }
        after = items.last().and_then(|e| e["id"].as_str()).map(str::to_string);
        if after.is_none() {
            break;
        }
    }
    Ok(json!({ "sent": sent, "delivered": delivered, "bounced": bounced }))
}

// ---------------------------------------------------------------- Linear

const LINEAR_QUERY: &str = "query { viewer { assignedIssues(first: 50, filter: { state: { type: { nin: [\"completed\", \"canceled\"] } } }) { nodes { identifier title url priority state { name type } } } } }";

pub fn linear_issues(v: &Value) -> Value {
    let mut issues: Vec<Value> = v["data"]["viewer"]["assignedIssues"]["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|n| {
            json!({
                "id": n["identifier"],
                "title": n["title"],
                "url": n["url"],
                "state": n["state"]["name"],
                "started": n["state"]["type"].as_str() == Some("started"),
                // Linear: 1 urgent … 4 low, 0 none.
                "priority": n["priority"].as_u64().unwrap_or(0),
            })
        })
        .collect();
    let rank = |i: &Value| (!i["started"].as_bool().unwrap_or(false), i["priority"].as_u64().filter(|p| *p > 0).unwrap_or(9));
    issues.sort_by_key(rank);
    let in_progress = issues.iter().filter(|i| i["started"].as_bool() == Some(true)).count();
    json!({ "assigned": issues.len(), "inProgress": in_progress, "issues": issues.into_iter().take(8).collect::<Vec<_>>() })
}

pub async fn linear(key: &str) -> Result<Value, String> {
    // Personal API keys go in Authorization as they are, without "Bearer".
    let v = send(CLIENT.post("https://api.linear.app/graphql").header("Authorization", key).json(&json!({ "query": LINEAR_QUERY }))).await?;
    if let Some(err) = v["errors"][0]["message"].as_str() {
        return Err(err.to_string());
    }
    Ok(linear_issues(&v))
}

// ---------------------------------------------------------------- Supabase

/// Every `total_*_requests` field of every bucket, added up.
pub fn supabase_requests(v: &Value) -> f64 {
    v["result"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_object)
        .flat_map(|row| row.iter().filter(|(k, _)| k.starts_with("total_")).filter_map(|(_, n)| number(n)))
        .sum()
}

pub async fn supabase(project: &str, token: &str) -> Result<Value, String> {
    let project = project.trim();
    if project.is_empty() || !project.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("set the project reference (the id in your project's URL)".into());
    }
    let base = format!("https://api.supabase.com/v1/projects/{project}");
    let health = send(CLIENT.get(format!("{base}/health")).bearer_auth(token).query(&[
        ("services", "auth"),
        ("services", "db"),
        ("services", "rest"),
        ("services", "storage"),
        ("services", "realtime"),
    ]))
    .await?;
    let services: Vec<Value> = health
        .as_array()
        .into_iter()
        .flatten()
        .map(|s| json!({ "name": s["name"], "healthy": s["healthy"].as_bool().unwrap_or(false), "status": s["status"] }))
        .collect();
    let usage = send(CLIENT.get(format!("{base}/analytics/endpoints/usage.api-counts")).bearer_auth(token).query(&[("interval", "7day")])).await;
    Ok(json!({
        "project": project,
        "healthy": services.iter().all(|s| s["healthy"].as_bool() == Some(true)),
        "services": services,
        "requests": usage.as_ref().map(supabase_requests).ok(),
    }))
}

// ---------------------------------------------------------------- GitHub overview

const GITHUB_QUERY: &str = "query { viewer { login pullRequests(states: OPEN) { totalCount } repositories(ownerAffiliations: OWNER, first: 100, orderBy: { field: STARGAZERS, direction: DESC }) { nodes { stargazerCount } } } reviews: search(query: \"is:open is:pr review-requested:@me archived:false\", type: ISSUE) { issueCount } }";

pub fn github_counts(v: &Value) -> Option<Value> {
    let viewer = &v["data"]["viewer"];
    let stars: f64 = viewer["repositories"]["nodes"].as_array()?.iter().filter_map(|r| number(&r["stargazerCount"])).sum();
    Some(json!({
        "login": viewer["login"].as_str()?,
        "openPrs": viewer["pullRequests"]["totalCount"].as_u64().unwrap_or(0),
        "reviewRequests": v["data"]["reviews"]["issueCount"].as_u64().unwrap_or(0),
        "stars": stars,
    }))
}

pub async fn github_overview(token: &str) -> Result<Value, String> {
    let v = send(CLIENT.post("https://api.github.com/graphql").bearer_auth(token).json(&json!({ "query": GITHUB_QUERY }))).await?;
    if let Some(err) = v["errors"][0]["message"].as_str() {
        return Err(err.to_string());
    }
    let mut out = github_counts(&v).ok_or("no GitHub user in the answer")?;
    let notifications = send(CLIENT.get("https://api.github.com/notifications").bearer_auth(token).header("Accept", "application/vnd.github+json").query(&[("per_page", "50")])).await;
    out["notifications"] = json!(notifications.ok().and_then(|n| n.as_array().map(Vec::len)));
    Ok(out)
}

// ---------------------------------------------------------------- OpenCode (local)

/// Where OpenCode keeps its message history (it follows XDG paths, also on Windows).
fn opencode_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) {
        dirs.push(PathBuf::from(&home).join(".local/share/opencode/storage/message"));
    }
    if let Some(data) = std::env::var_os("XDG_DATA_HOME") {
        dirs.push(PathBuf::from(data).join("opencode/storage/message"));
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        dirs.push(PathBuf::from(local).join("opencode/storage/message"));
    }
    dirs
}

/// One assistant message: `(session, created ms, tokens, cost, model)`.
pub fn opencode_message(v: &Value) -> Option<(String, i64, f64, f64, String)> {
    if v["role"].as_str() != Some("assistant") {
        return None;
    }
    let t = &v["tokens"];
    let tokens = [&t["input"], &t["output"], &t["reasoning"], &t["cache"]["read"], &t["cache"]["write"]].iter().filter_map(|n| number(n)).sum();
    Some((
        v["sessionID"].as_str()?.to_string(),
        v["time"]["created"].as_i64()?,
        tokens,
        number(&v["cost"]).unwrap_or(0.0),
        v["modelID"].as_str().unwrap_or("unknown").to_string(),
    ))
}

const OPENCODE_MAX_FILES: usize = 20_000;

fn recent_json_files(dir: &Path, since: SystemTime, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        if out.len() >= OPENCODE_MAX_FILES {
            return;
        }
        let path = entry.path();
        let Ok(meta) = entry.metadata() else { continue };
        if meta.is_dir() {
            // Session folders untouched for a week hold nothing of this week.
            if meta.modified().is_ok_and(|m| m >= since) {
                recent_json_files(&path, since, out);
            }
        } else if path.extension().is_some_and(|e| e == "json") && meta.modified().is_ok_and(|m| m >= since) {
            out.push(path);
        }
    }
}

pub fn opencode() -> Result<Value, String> {
    let since = SystemTime::now() - Duration::from_secs(7 * 86_400);
    let since_ms = (Utc::now() - ChronoDuration::days(7)).timestamp_millis();
    let mut files = Vec::new();
    for dir in opencode_dirs().iter().filter(|d| d.is_dir()) {
        recent_json_files(dir, since, &mut files);
    }
    let messages: Vec<_> = files
        .iter()
        .filter_map(|p| std::fs::read(p).ok())
        .filter_map(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
        .filter_map(|v| opencode_message(&v))
        .filter(|m| m.1 >= since_ms)
        .collect();
    if messages.is_empty() {
        return Err("no OpenCode history from the last 7 days on this PC".into());
    }
    let latest = messages.iter().max_by_key(|m| m.1).map(|m| m.0.clone()).unwrap_or_default();
    let mut by_model: HashMap<&str, f64> = HashMap::new();
    for m in &messages {
        *by_model.entry(m.4.as_str()).or_default() += m.2;
    }
    let top = by_model.iter().max_by(|a, b| a.1.total_cmp(b.1)).map(|(k, _)| k.to_string());
    Ok(json!({
        "sessionTokens": messages.iter().filter(|m| m.0 == latest).map(|m| m.2).sum::<f64>(),
        "weekTokens": messages.iter().map(|m| m.2).sum::<f64>(),
        "weekCost": messages.iter().map(|m| m.3).sum::<f64>(),
        "sessions": messages.iter().map(|m| m.0.as_str()).collect::<std::collections::HashSet<_>>().len(),
        "topModel": top,
    }))
}

// ---------------------------------------------------------------- simulation

pub fn simulate(id: &str) -> Option<Value> {
    let wave = |base: f64, amp: f64| -> HashMap<NaiveDate, f64> {
        last_14_days().into_iter().enumerate().map(|(i, d)| (d, (base + amp * ((i as f64) / 2.0).sin() + i as f64 * base * 0.02).round())).collect()
    };
    Some(match id {
        "plausible" => fortnight(&wave(420.0, 80.0), "example.com"),
        "dub" => fortnight(&wave(130.0, 30.0), "Dub"),
        "resend" => json!({ "sent": 1284, "delivered": 1261, "bounced": 9 }),
        "linear" => json!({ "assigned": 7, "inProgress": 2, "issues": [
            { "id": "ENG-142", "title": "Dock flickers on wake", "url": "https://linear.app", "state": "In Progress", "started": true, "priority": 2 },
            { "id": "ENG-151", "title": "Calendar sync button", "url": "https://linear.app", "state": "In Progress", "started": true, "priority": 3 },
            { "id": "ENG-160", "title": "Pin Store apps", "url": "https://linear.app", "state": "Todo", "started": false, "priority": 1 },
        ]}),
        "supabase" => json!({ "project": "abcd1234", "healthy": true, "requests": 184_220.0, "services": [
            { "name": "db", "healthy": true, "status": "ACTIVE_HEALTHY" },
            { "name": "auth", "healthy": true, "status": "ACTIVE_HEALTHY" },
            { "name": "rest", "healthy": true, "status": "ACTIVE_HEALTHY" },
        ]}),
        "github_overview" => json!({ "login": "octocat", "openPrs": 4, "reviewRequests": 2, "stars": 1_380.0, "notifications": 7 }),
        "opencode" => json!({ "sessionTokens": 412_000.0, "weekTokens": 6_840_000.0, "weekCost": 18.4, "sessions": 23, "topModel": "claude-sonnet-5-5" }),
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fortnights_split_into_two_weeks() {
        let days = last_14_days();
        let counts: HashMap<_, _> = days.iter().enumerate().map(|(i, d)| (*d, if i < 7 { 10.0 } else { 15.0 })).collect();
        let f = fortnight(&counts, "x");
        assert_eq!(f["week"], 105.0);
        assert_eq!(f["previousWeek"], 70.0);
        assert!((f["change"].as_f64().unwrap() - 50.0).abs() < 1e-9);
        assert_eq!(f["daily"].as_array().unwrap().len(), 14);
    }

    #[test]
    fn plausible_and_dub_rows() {
        let p = plausible_counts(&json!({ "results": [{ "dimensions": ["2026-12-01"], "metrics": [42] }, { "dimensions": [], "metrics": [1] }] }));
        assert_eq!(p.get(&NaiveDate::from_ymd_opt(2026, 12, 1).unwrap()), Some(&42.0));
        assert_eq!(p.len(), 1);
        let d = dub_counts(&json!([{ "start": "2026-12-01T12:00:00.000Z", "clicks": 7 }]));
        assert_eq!(d.values().sum::<f64>(), 7.0);
    }

    #[test]
    fn resend_timestamps() {
        assert!(resend_time("2026-12-01 10:00:00.123456+00").is_some());
        assert!(resend_time("2026-12-01T10:00:00Z").is_some());
        assert!(resend_time("yesterday").is_none());
    }

    #[test]
    fn linear_puts_started_and_urgent_first() {
        let v = json!({ "data": { "viewer": { "assignedIssues": { "nodes": [
            { "identifier": "A-1", "title": "later", "url": "u", "priority": 4, "state": { "name": "Todo", "type": "unstarted" } },
            { "identifier": "A-2", "title": "urgent", "url": "u", "priority": 1, "state": { "name": "Todo", "type": "unstarted" } },
            { "identifier": "A-3", "title": "doing", "url": "u", "priority": 0, "state": { "name": "In Progress", "type": "started" } },
        ] } } } });
        let out = linear_issues(&v);
        assert_eq!(out["assigned"], 3);
        assert_eq!(out["inProgress"], 1);
        let ids: Vec<_> = out["issues"].as_array().unwrap().iter().map(|i| i["id"].as_str().unwrap()).collect();
        assert_eq!(ids, ["A-3", "A-2", "A-1"]);
    }

    #[test]
    fn supabase_and_github_counts() {
        let usage = json!({ "result": [{ "timestamp": "x", "total_auth_requests": 10, "total_rest_requests": 5 }, { "total_storage_requests": "2" }] });
        assert_eq!(supabase_requests(&usage), 17.0);
        let gh = json!({ "data": { "viewer": { "login": "me", "pullRequests": { "totalCount": 3 }, "repositories": { "nodes": [{ "stargazerCount": 5 }, { "stargazerCount": 2 }] } }, "reviews": { "issueCount": 1 } } });
        let c = github_counts(&gh).unwrap();
        assert_eq!((c["openPrs"].as_u64(), c["reviewRequests"].as_u64(), c["stars"].as_f64()), (Some(3), Some(1), Some(7.0)));
    }

    #[test]
    fn opencode_messages_count_every_token_kind() {
        let m = json!({ "role": "assistant", "sessionID": "ses_1", "modelID": "m", "cost": 0.5, "time": { "created": 1 }, "tokens": { "input": 10, "output": 5, "reasoning": 1, "cache": { "read": 100, "write": 4 } } });
        assert_eq!(opencode_message(&m).unwrap().2, 120.0);
        assert!(opencode_message(&json!({ "role": "user", "sessionID": "s", "time": { "created": 1 } })).is_none());
    }
}
