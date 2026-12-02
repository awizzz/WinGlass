//! « Server » widget: the health of one Linux server, read from `server/winglass-agent.mjs`
//! (CPU, memory, disk, load, Docker / PM2 / systemd services) over HTTPS with a bearer token.

use serde_json::{Value, json};

use super::api_poller::CLIENT;

pub fn check_url(url: &str) -> Result<(), String> {
    if url.starts_with("https://") || url.starts_with("http://localhost") || url.starts_with("http://127.0.0.1") {
        Ok(())
    } else {
        Err("the server URL must be https:// (or localhost)".into())
    }
}

pub async fn fetch(url: &str, token: &str, label: &str) -> Result<Value, String> {
    let resp = CLIENT.get(url).bearer_auth(token).send().await.map_err(|e| format!("network error: {e}"))?;
    match resp.status().as_u16() {
        401 => return Err("the server refused the token".into()),
        code if !(200..300).contains(&code) => return Err(format!("HTTP {code}")),
        _ => {}
    }
    let body: Value = resp.json().await.map_err(|e| format!("invalid JSON: {e}"))?;
    normalize(&body, label)
}

/// Keep only what the widget draws, with checked types, so another agent version cannot break it.
pub fn normalize(v: &Value, label: &str) -> Result<Value, String> {
    let usage = |key: &str| -> Option<Value> {
        let (used, total) = (v[key]["used"].as_f64()?, v[key]["total"].as_f64()?);
        (total > 0.0).then(|| json!({ "used": used, "total": total }))
    };
    let not_agent = || "this URL did not answer like the WinGlass agent".to_string();
    let memory = usage("memory").ok_or_else(not_agent)?;
    let disk = usage("disk").ok_or_else(not_agent)?;
    let host = v["host"].as_str().unwrap_or_default();
    let services: Vec<Value> = v["services"]
        .as_array()
        .map(|list| {
            list.iter()
                .filter_map(|s| {
                    Some(json!({
                        "name": s["name"].as_str()?,
                        "kind": s["kind"].as_str().unwrap_or("service"),
                        "up": s["up"].as_bool()?,
                        "expected": s["expected"].as_bool().unwrap_or(true),
                        "status": s["status"].as_str().unwrap_or_default(),
                        "restarts": s["restarts"].as_u64(),
                    }))
                })
                .collect()
        })
        .unwrap_or_default();
    let load: Vec<f64> = v["load"].as_array().map(|l| l.iter().filter_map(Value::as_f64).take(3).collect()).unwrap_or_default();
    Ok(json!({
        "label": if label.trim().is_empty() { host } else { label.trim() },
        "host": host,
        "uptimeSec": v["uptimeSec"].as_f64(),
        "cores": v["cores"].as_u64(),
        "cpuPercent": v["cpuPercent"].as_f64(),
        "load": load,
        "memory": memory,
        "disk": disk,
        "services": services,
    }))
}

pub fn simulate(label: &str) -> Value {
    const GB: f64 = 1_073_741_824.0;
    let service = |name: &str, kind: &str, up: bool, status: &str| json!({ "name": name, "kind": kind, "up": up, "expected": true, "status": status, "restarts": Value::Null });
    let mut services = vec![
        service("caddy", "systemd", true, "active"),
        service("docker", "systemd", true, "active"),
        service("api", "pm2", true, "online"),
        service("worker", "pm2", false, "errored"),
    ];
    services.extend((1..=8).map(|i| service(&format!("app-{i}"), "docker", true, "Up 4 days")));
    json!({
        "label": if label.trim().is_empty() { "my-server" } else { label.trim() },
        "host": "my-server",
        "uptimeSec": 2_493_124,
        "cores": 8,
        "cpuPercent": 23.5,
        "load": [1.8, 2.1, 2.4],
        "memory": { "used": 15.1 * GB, "total": 22.9 * GB },
        "disk": { "used": 165.9 * GB, "total": 192.9 * GB },
        "services": services,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn agent_answers_are_trimmed_to_what_the_widget_draws() {
        let raw = json!({
            "host": "vps-1", "uptimeSec": 60, "cores": 8, "cpuPercent": null, "load": [1, 2, 3, 4],
            "memory": { "used": 1, "total": 4 }, "disk": { "used": 3, "total": 4, "mount": "/" },
            "services": [
                { "name": "caddy", "kind": "systemd", "up": true, "expected": true, "status": "active" },
                { "name": "old", "kind": "docker", "up": false, "expected": false, "status": "Exited (0) 2 weeks ago" },
                { "kind": "pm2", "up": true },
            ],
            "secret": "never forwarded",
        });
        let n = normalize(&raw, "").unwrap();
        assert_eq!(n["label"], "vps-1");
        assert_eq!(n["load"], json!([1.0, 2.0, 3.0]));
        assert!(n["cpuPercent"].is_null());
        assert_eq!(n["services"].as_array().unwrap().len(), 2, "a service without a name is dropped");
        assert_eq!(n["services"][1]["expected"], false);
        assert!(n.get("secret").is_none());
        assert_eq!(normalize(&raw, " Prod ").unwrap()["label"], "Prod");
    }

    #[test]
    fn other_json_is_refused() {
        assert!(normalize(&json!({ "status": "ok" }), "").is_err());
        assert!(normalize(&json!({ "memory": { "used": 1, "total": 0 }, "disk": { "used": 1, "total": 2 } }), "").is_err());
        assert!(check_url("http://example.com/status").is_err());
        assert!(check_url("https://example.com/status").is_ok());
    }
}
