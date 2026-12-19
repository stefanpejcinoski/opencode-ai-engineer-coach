use serde_json::{json, Value};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

fn repo_fixtures() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../fixtures")
}

fn golden() -> Value {
    let text = fs::read_to_string(repo_fixtures().join("golden/thin-slice.json")).unwrap();
    serde_json::from_str(&text).unwrap()
}

fn copy_dir_all(src: &Path, dst: &Path) {
    fs::create_dir_all(dst).unwrap();
    for entry in fs::read_dir(src).unwrap() {
        let entry = entry.unwrap();
        let target = dst.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy_dir_all(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), target).unwrap();
        }
    }
}

struct RunOutput {
    stdout: Vec<Value>,
    stderr: String,
}

fn run_sidecar(xdg_home: &Path, home: &Path, lines: &[String]) -> RunOutput {
    let mut child = Command::new(env!("CARGO_BIN_EXE_coach-sidecar"))
        .env("XDG_DATA_HOME", xdg_home)
        .env("HOME", home)
        .env_remove("LOCALAPPDATA")
        .env_remove("USERPROFILE")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    {
        let stdin = child.stdin.as_mut().unwrap();
        for line in lines {
            writeln!(stdin, "{line}").unwrap();
        }
    }
    let output = child.wait_with_output().unwrap();
    assert!(
        output.status.success(),
        "sidecar exited with {:?}",
        output.status
    );
    let stderr = String::from_utf8(output.stderr).unwrap();
    let stdout_text = String::from_utf8(output.stdout).unwrap();
    let stdout = stdout_text
        .lines()
        .map(|line| {
            let value: Value = serde_json::from_str(line)
                .unwrap_or_else(|e| panic!("non-JSON stdout line {line:?}: {e}"));
            assert_eq!(value["jsonrpc"], "2.0", "stdout line must be JSON-RPC");
            value
        })
        .collect();
    RunOutput { stdout, stderr }
}

fn assert_structured_stderr(stderr: &str) {
    let lines: Vec<&str> = stderr.lines().filter(|l| !l.trim().is_empty()).collect();
    assert!(!lines.is_empty(), "expected structured logs on stderr");
    for line in lines {
        let value: Value = serde_json::from_str(line)
            .unwrap_or_else(|e| panic!("stderr line is not structured JSON {line:?}: {e}"));
        assert!(value["level"].is_string(), "stderr log missing level: {line}");
        assert!(value["event"].is_string(), "stderr log missing event: {line}");
    }
}

fn response<'a>(messages: &'a [Value], id: i64) -> &'a Value {
    messages
        .iter()
        .find(|m| {
            m.get("method").is_none() && m.get("id").and_then(Value::as_i64) == Some(id)
        })
        .unwrap_or_else(|| panic!("missing response for id {id}: {messages:?}"))
}

#[test]
fn stdio_round_trip_matches_golden() {
    let home = tempfile::tempdir().unwrap();
    // Fixtures store the DB and legacy tree in one base where DB precedence hides
    // legacy; seed HOME with the legacy fixture so discovery finds both sources.
    copy_dir_all(
        &repo_fixtures().join("opencode/storage"),
        &home.path().join(".local/share/opencode/storage"),
    );
    let requests = vec![
        json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}).to_string(),
        json!({"jsonrpc":"2.0","id":2,"method":"sync","params":{}}).to_string(),
        json!({"jsonrpc":"2.0","id":3,"method":"getStats","params":{}}).to_string(),
        json!({"jsonrpc":"2.0","id":4,"method":"getWorkspaces","params":{}}).to_string(),
        json!({"jsonrpc":"2.0","id":5,"method":"getHarnesses","params":{}}).to_string(),
    ];
    let run = run_sidecar(&repo_fixtures(), home.path(), &requests);
    assert_structured_stderr(&run.stderr);

    let init = response(&run.stdout, 1);
    assert!(init.get("error").is_none(), "initialize error: {init}");
    assert_eq!(init["result"]["protocolVersion"], 1);
    assert_eq!(init["result"]["sidecarVersion"], env!("CARGO_PKG_VERSION"));

    let progress: Vec<&Value> = run
        .stdout
        .iter()
        .filter(|m| m.get("method").and_then(Value::as_str) == Some("progress"))
        .collect();
    assert_eq!(progress.len(), 2, "expected two sync progress notifications");
    assert_eq!(
        progress[0]["params"],
        json!({"phase": 0, "pct": 0, "detail": "Discovering OpenCode data"})
    );
    assert_eq!(
        progress[1]["params"],
        json!({"phase": 5, "pct": 100, "detail": "Ready"})
    );
    let init_pos = run
        .stdout
        .iter()
        .position(|m| m.get("method").is_none() && m["id"] == 1)
        .unwrap();
    let sync_pos = run
        .stdout
        .iter()
        .position(|m| m.get("method").is_none() && m["id"] == 2)
        .unwrap();
    let progress_positions: Vec<usize> = run
        .stdout
        .iter()
        .enumerate()
        .filter(|(_, m)| m.get("method").and_then(Value::as_str) == Some("progress"))
        .map(|(i, _)| i)
        .collect();
    assert!(init_pos < progress_positions[0]);
    assert!(progress_positions[1] < sync_pos, "progress must precede sync response");

    let sync = response(&run.stdout, 2);
    assert!(sync.get("error").is_none(), "sync error: {sync}");
    assert_eq!(sync["result"], json!({"sessions": 2}));

    let golden = golden();
    assert_eq!(response(&run.stdout, 3)["result"], golden["stats"]);
    assert_eq!(response(&run.stdout, 4)["result"], golden["workspaces"]);
    assert_eq!(response(&run.stdout, 5)["result"], golden["harnesses"]);
}

#[test]
fn unknown_method_and_bad_params_return_jsonrpc_errors() {
    let home = tempfile::tempdir().unwrap();
    let requests = vec![
        json!({"jsonrpc":"2.0","id":1,"method":"nope","params":{}}).to_string(),
        json!({"jsonrpc":"2.0","id":2,"method":"getStats","params":[]}).to_string(),
        "{not json".to_string(),
    ];
    let run = run_sidecar(&repo_fixtures(), home.path(), &requests);
    assert_structured_stderr(&run.stderr);
    assert_eq!(run.stdout.len(), 3, "unexpected stdout: {:?}", run.stdout);

    assert_eq!(run.stdout[0]["id"], 1);
    assert_eq!(run.stdout[0]["error"]["code"], -32601);
    assert_eq!(run.stdout[1]["id"], 2);
    assert_eq!(run.stdout[1]["error"]["code"], -32602);
    assert_eq!(run.stdout[2]["id"], Value::Null);
    assert_eq!(run.stdout[2]["error"]["code"], -32700);
}

#[test]
fn corrupt_only_database_returns_parse_error_and_no_ready_progress() {
    let xdg = tempfile::tempdir().unwrap();
    let home = tempfile::tempdir().unwrap();
    fs::create_dir_all(xdg.path().join("opencode")).unwrap();
    fs::write(xdg.path().join("opencode/opencode.db"), b"not a sqlite database").unwrap();
    let requests = vec![
        json!({"jsonrpc":"2.0","id":1,"method":"sync","params":{}}).to_string(),
        json!({"jsonrpc":"2.0","id":2,"method":"getStats","params":{}}).to_string(),
    ];
    let run = run_sidecar(xdg.path(), home.path(), &requests);
    assert_structured_stderr(&run.stderr);
    assert!(
        run.stderr.lines().any(|line| {
            serde_json::from_str::<Value>(line)
                .map(|v| v["event"] == "parse_error")
                .unwrap_or(false)
        }),
        "expected parse_error log in stderr: {}",
        run.stderr
    );
    let sync = response(&run.stdout, 1);
    assert_eq!(sync["error"]["code"], -32603);
    assert!(
        sync["error"]["message"]
            .as_str()
            .unwrap()
            .starts_with("Failed to read OpenCode data:"),
        "unexpected error message: {sync}"
    );
    assert!(
        !run.stdout.iter().any(|m| {
            m.get("method").and_then(Value::as_str) == Some("progress")
                && m["params"]["phase"] == 5
        }),
        "should not report Ready after a failed sync: {:?}",
        run.stdout
    );
    assert_eq!(
        response(&run.stdout, 2)["result"],
        json!({"totalSessions": 0, "totalWorkspaces": 0, "totalRequests": 0})
    );
}

#[test]
fn empty_data_returns_zero_stats_without_errors() {
    let xdg = tempfile::tempdir().unwrap();
    let home = tempfile::tempdir().unwrap();
    let requests = vec![
        json!({"jsonrpc":"2.0","id":1,"method":"sync","params":{}}).to_string(),
        json!({"jsonrpc":"2.0","id":2,"method":"getStats","params":{}}).to_string(),
        json!({"jsonrpc":"2.0","id":3,"method":"getWorkspaces","params":{}}).to_string(),
        json!({"jsonrpc":"2.0","id":4,"method":"getHarnesses","params":{}}).to_string(),
    ];
    let run = run_sidecar(xdg.path(), home.path(), &requests);
    assert_structured_stderr(&run.stderr);
    assert!(
        run.stdout.iter().all(|m| m.get("error").is_none()),
        "unexpected error response: {:?}",
        run.stdout
    );
    assert_eq!(response(&run.stdout, 1)["result"], json!({"sessions": 0}));
    assert_eq!(
        response(&run.stdout, 2)["result"],
        json!({"totalSessions": 0, "totalWorkspaces": 0, "totalRequests": 0})
    );
    assert_eq!(response(&run.stdout, 3)["result"], json!([]));
    assert_eq!(response(&run.stdout, 4)["result"], json!([]));
}
