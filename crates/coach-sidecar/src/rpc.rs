use coach_model::{Session, StatsResult, WorkspaceInfo};
use coach_parse::{discover_sources_with_errors, parse_all_with_errors};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap};

#[derive(Debug, Default, Clone)]
pub struct ServerState {
    pub sessions: Vec<Session>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProgressParams {
    pub phase: u8,
    pub pct: u8,
    pub detail: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RpcError {
    pub code: i64,
    pub message: String,
}

pub fn stats(sessions: &[Session]) -> StatsResult {
    let workspaces: BTreeSet<&str> = sessions
        .iter()
        .map(|s| s.workspace_name.as_str())
        .collect();
    StatsResult {
        total_sessions: sessions.len(),
        total_workspaces: workspaces.len(),
        total_requests: sessions.iter().map(|s| s.request_count).sum(),
    }
}

pub fn workspaces(sessions: &[Session]) -> Vec<WorkspaceInfo> {
    struct Entry {
        name: String,
        last: Option<i64>,
        harnesses: BTreeSet<String>,
    }

    let mut entries: Vec<Entry> = Vec::new();
    let mut index: HashMap<String, usize> = HashMap::new();
    for s in sessions {
        let i = *index.entry(s.workspace_name.clone()).or_insert_with(|| {
            entries.push(Entry {
                name: s.workspace_name.clone(),
                last: None,
                harnesses: BTreeSet::new(),
            });
            entries.len() - 1
        });
        entries[i].harnesses.insert(s.harness.clone());
        for r in &s.requests {
            if let Some(ts) = r.timestamp {
                entries[i].last = Some(entries[i].last.map_or(ts, |cur| cur.max(ts)));
            }
        }
    }

    let mut with_activity: Vec<usize> = entries
        .iter()
        .enumerate()
        .filter(|(_, e)| e.last.is_some())
        .map(|(i, _)| i)
        .collect();
    with_activity.sort_by(|&a, &b| entries[b].last.cmp(&entries[a].last));
    let recent: Vec<usize> = with_activity.into_iter().take(5).collect();

    let mut rest: Vec<usize> = entries
        .iter()
        .enumerate()
        .filter(|(i, _)| !recent.contains(i))
        .map(|(i, _)| i)
        .collect();
    rest.sort_by(|&a, &b| entries[a].name.cmp(&entries[b].name));

    let make = |i: usize, recent: bool| WorkspaceInfo {
        id: entries[i].name.clone(),
        name: entries[i].name.clone(),
        recent: recent.then_some(true),
        harnesses: Some(entries[i].harnesses.iter().cloned().collect()),
    };
    recent
        .into_iter()
        .map(|i| make(i, true))
        .chain(rest.into_iter().map(|i| make(i, false)))
        .collect()
}

pub fn harnesses(sessions: &[Session]) -> Vec<String> {
    sessions
        .iter()
        .map(|s| s.harness.clone())
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect()
}

fn invalid_params() -> RpcError {
    RpcError {
        code: -32602,
        message: "Invalid params".into(),
    }
}

fn validate_params(params: Option<Value>) -> Result<(), RpcError> {
    match params {
        None | Some(Value::Null) | Some(Value::Object(_)) => Ok(()),
        Some(_) => Err(invalid_params()),
    }
}

pub fn handle_request(
    state: &mut ServerState,
    method: &str,
    params: Option<Value>,
    notify: &mut dyn FnMut(ProgressParams),
) -> Result<Value, RpcError> {
    match method {
        "initialize" | "sync" | "getStats" | "getWorkspaces" | "getHarnesses" => {
            validate_params(params)?;
        }
        _ => {
            return Err(RpcError {
                code: -32601,
                message: format!("Method not found: {method}"),
            });
        }
    }

    match method {
        "initialize" => Ok(json!({
            "protocolVersion": 1,
            "sidecarVersion": env!("CARGO_PKG_VERSION"),
        })),
        "sync" => {
            let (sources, mut errors) = discover_sources_with_errors();
            notify(ProgressParams {
                phase: 0,
                pct: 0,
                detail: "Discovering OpenCode data".into(),
            });
            let (sessions, parse_errors) = parse_all_with_errors(&sources);
            let all_sources_failed = if sources.is_empty() {
                !errors.is_empty()
            } else {
                parse_errors.len() == sources.len()
            };
            errors.extend(parse_errors);
            for error in &errors {
                eprintln!(
                    "{}",
                    json!({ "level": "warn", "event": "parse_error", "message": error.0 })
                );
            }
            if all_sources_failed {
                let message = errors
                    .first()
                    .map(|error| format!("Failed to read OpenCode data: {}", error.0))
                    .unwrap_or_else(|| "Failed to read OpenCode data".into());
                return Err(RpcError {
                    code: -32603,
                    message,
                });
            }
            state.sessions = sessions;
            notify(ProgressParams {
                phase: 5,
                pct: 100,
                detail: "Ready".into(),
            });
            Ok(json!({ "sessions": state.sessions.len() }))
        }
        "getStats" => Ok(serde_json::to_value(stats(&state.sessions)).unwrap()),
        "getWorkspaces" => Ok(serde_json::to_value(workspaces(&state.sessions)).unwrap()),
        "getHarnesses" => Ok(serde_json::to_value(harnesses(&state.sessions)).unwrap()),
        _ => unreachable!("method validated above"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use coach_model::SessionRequest;
    use coach_parse::{parse_all, OpenCodeSource};
    use serde_json::{json, Value};
    use std::fs;
    use std::path::PathBuf;

    fn fixtures_dir() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../fixtures")
    }

    fn golden() -> Value {
        let text = fs::read_to_string(fixtures_dir().join("golden/thin-slice.json")).unwrap();
        serde_json::from_str(&text).unwrap()
    }

    fn fixture_sessions() -> Vec<Session> {
        let opencode = fixtures_dir().join("opencode");
        parse_all(&[
            OpenCodeSource::Sqlite(opencode.join("opencode.db")),
            OpenCodeSource::LegacyStorage(opencode.join("storage")),
        ])
    }

    fn session(workspace: &str, harness: &str, timestamp: Option<i64>) -> Session {
        let mut requests = Vec::new();
        if let Some(ts) = timestamp {
            requests.push(SessionRequest {
                request_id: format!("req-{workspace}-{ts}"),
                timestamp: Some(ts),
                message_text: "prompt".into(),
                response_text: "answer".into(),
                is_canceled: false,
                agent_name: "build".into(),
                agent_mode: "build".into(),
                model_id: "model".into(),
                tools_used: vec![],
                edited_files: vec![],
                referenced_files: vec![],
                prompt_tokens: None,
                completion_tokens: None,
                cache_read_tokens: None,
                cache_write_tokens: None,
            });
        }
        Session {
            session_id: format!("ses-{workspace}"),
            workspace_id: format!("opencode-ses-{workspace}"),
            workspace_name: workspace.into(),
            location: "terminal".into(),
            harness: harness.into(),
            creation_date: timestamp,
            last_message_date: timestamp,
            request_count: requests.len(),
            requests,
        }
    }

    #[test]
    fn stats_and_dashboard_queries_match_golden() {
        let sessions = fixture_sessions();
        let golden = golden();
        assert_eq!(serde_json::to_value(stats(&sessions)).unwrap(), golden["stats"]);
        assert_eq!(
            serde_json::to_value(workspaces(&sessions)).unwrap(),
            golden["workspaces"]
        );
        assert_eq!(
            serde_json::to_value(harnesses(&sessions)).unwrap(),
            golden["harnesses"]
        );

        let ws = workspaces(&sessions);
        assert_eq!(ws[0].id, "beta");
        assert_eq!(ws[0].name, "beta");
        assert_eq!(ws[0].recent, Some(true));
        assert_eq!(ws[0].harnesses, Some(vec!["OpenCode".to_string()]));
    }

    #[test]
    fn workspaces_orders_top_five_recent_then_rest_alphabetically() {
        let sessions = vec![
            session("ws-a", "OpenCode", Some(600)),
            session("ws-b", "OpenCode", Some(500)),
            session("ws-c", "OpenCode", None),
            session("ws-d", "OpenCode", Some(100)),
            session("ws-d", "Zed", Some(700)),
            session("ws-e", "OpenCode", Some(400)),
            session("ws-f", "OpenCode", Some(300)),
            session("ws-g", "OpenCode", Some(200)),
        ];
        let ws = workspaces(&sessions);
        let names: Vec<&str> = ws.iter().map(|w| w.id.as_str()).collect();
        assert_eq!(names, vec!["ws-d", "ws-a", "ws-b", "ws-e", "ws-f", "ws-c", "ws-g"]);
        assert!(ws[..5].iter().all(|w| w.recent == Some(true)));
        assert!(ws[5..].iter().all(|w| w.recent.is_none()));
        assert_eq!(ws[0].harnesses, Some(vec!["OpenCode".to_string(), "Zed".to_string()]));
        assert_eq!(ws[0].name, "ws-d");
    }

    #[test]
    fn initialize_reports_protocol_version() {
        let mut state = ServerState::default();
        let mut noop = |_| {};
        let init = handle_request(&mut state, "initialize", None, &mut noop).unwrap();
        assert_eq!(
            init,
            json!({
                "protocolVersion": 1,
                "sidecarVersion": env!("CARGO_PKG_VERSION"),
            })
        );
    }

    #[test]
    fn handle_request_rejects_unknown_method_and_invalid_params() {
        let mut state = ServerState::default();
        let mut noop = |_| {};
        let err = handle_request(&mut state, "nope", Some(json!({})), &mut noop).unwrap_err();
        assert_eq!(err.code, -32601);
        let err = handle_request(&mut state, "getStats", Some(json!([])), &mut noop).unwrap_err();
        assert_eq!(err.code, -32602);
    }
}
