use coach_sidecar::rpc::{handle_request, ProgressParams, ServerState};
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};

fn log(level: &str, event: &str, message: &str) {
    eprintln!(
        "{}",
        json!({"level": level, "event": event, "message": message})
    );
}

fn write_line(out: &mut impl Write, value: &Value) {
    if let Err(e) = writeln!(out, "{value}").and_then(|_| out.flush()) {
        log("error", "stdout_write", &e.to_string());
    }
}

fn main() {
    log("info", "started", "coach-sidecar ready");
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = stdout.lock();
    let mut state = ServerState::default();

    for line in stdin.lock().lines() {
        let line = match line {
            Ok(line) => line,
            Err(e) => {
                log("error", "stdin_read", &e.to_string());
                break;
            }
        };
        if line.trim().is_empty() {
            continue;
        }

        let request: Value = match serde_json::from_str(&line) {
            Ok(value) => value,
            Err(e) => {
                log("error", "parse_error", &e.to_string());
                write_line(
                    &mut out,
                    &json!({
                        "jsonrpc": "2.0",
                        "id": Value::Null,
                        "error": { "code": -32700, "message": "Parse error" },
                    }),
                );
                continue;
            }
        };

        let id = request.get("id").cloned().unwrap_or(Value::Null);
        let method = match request.get("method").and_then(Value::as_str) {
            Some(method) => method,
            None => {
                log("error", "invalid_request", "missing method");
                write_line(
                    &mut out,
                    &json!({
                        "jsonrpc": "2.0",
                        "id": id,
                        "error": { "code": -32600, "message": "Invalid Request" },
                    }),
                );
                continue;
            }
        };
        let params = request.get("params").cloned();

        let mut notify = |p: ProgressParams| {
            write_line(
                &mut out,
                &json!({ "jsonrpc": "2.0", "method": "progress", "params": p }),
            );
        };
        let response = match handle_request(&mut state, method, params, &mut notify) {
            Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
            Err(err) => {
                log(
                    "warn",
                    "rpc_error",
                    &format!("{method} {}: {}", err.code, err.message),
                );
                json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "error": { "code": err.code, "message": err.message },
                })
            }
        };
        write_line(&mut out, &response);
    }
}
