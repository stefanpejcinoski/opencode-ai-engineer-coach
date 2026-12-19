use coach_parse::{discover_sources_from, parse_all, parse_source, OpenCodeSource};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

fn fixture_path(relative: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../fixtures/opencode").join(relative)
}

fn write_file(path: &Path, contents: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, contents).unwrap();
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

fn sqlite_path(source: &OpenCodeSource) -> &Path {
    match source {
        OpenCodeSource::Sqlite(path) => path,
        OpenCodeSource::LegacyStorage(path) => panic!("expected Sqlite source, got legacy {}", path.display()),
    }
}

#[test]
fn parses_sqlite_fixture() {
    let src = OpenCodeSource::Sqlite(fixture_path("opencode.db"));
    let sessions = parse_source(&src).unwrap();
    assert_eq!(sessions.len(), 1);
    let s = &sessions[0];
    assert_eq!(s.session_id, "ses-a");
    assert_eq!(s.workspace_id, "opencode-ses-a");
    assert_eq!(s.workspace_name, "alpha");
    assert_eq!(s.location, "terminal");
    assert_eq!(s.harness, "OpenCode");
    assert_eq!(s.creation_date, Some(1767225600000));
    assert_eq!(s.last_message_date, Some(1767225620000));
    assert_eq!(s.request_count, 1);
    let r = &s.requests[0];
    assert_eq!(r.request_id, "m-u1");
    assert_eq!(r.timestamp, Some(1767225600000));
    assert_eq!(r.message_text, "Explain the parser");
    assert_eq!(r.response_text, "Here is the answer");
    assert!(!r.is_canceled);
    assert_eq!(r.model_id, "claude-sonnet-4");
    assert_eq!(
        (r.prompt_tokens, r.completion_tokens, r.cache_read_tokens, r.cache_write_tokens),
        (Some(130), Some(50), Some(20), Some(10))
    );
    assert_eq!((r.agent_name.as_str(), r.agent_mode.as_str()), ("build", "build"));
    assert!(r.tools_used.is_empty());
    assert!(r.edited_files.is_empty());
    assert!(r.referenced_files.is_empty());
}

#[test]
fn parses_legacy_fixture_and_missing_cache_stays_none() {
    let src = OpenCodeSource::LegacyStorage(fixture_path("storage"));
    let sessions = parse_source(&src).unwrap();
    assert_eq!(sessions.len(), 1);
    let s = &sessions[0];
    assert_eq!(s.session_id, "ses-b");
    assert_eq!(s.workspace_id, "opencode-ses-b");
    assert_eq!(s.workspace_name, "beta");
    assert_eq!(s.location, "terminal");
    assert_eq!(s.harness, "OpenCode");
    assert_eq!(s.creation_date, Some(1767225700000));
    assert_eq!(s.last_message_date, Some(1767225780000));
    assert_eq!(s.request_count, 1);
    let r = &s.requests[0];
    assert_eq!(r.request_id, "m-u2");
    assert_eq!(r.timestamp, Some(1767225700000));
    assert_eq!(r.message_text, "Legacy prompt");
    assert_eq!(r.response_text, "Legacy answer");
    assert_eq!(r.model_id, "gpt-5.4-mini");
    assert_eq!(
        (r.prompt_tokens, r.completion_tokens, r.cache_read_tokens, r.cache_write_tokens),
        (Some(10), Some(5), None, None)
    );
    assert_eq!((r.agent_name.as_str(), r.agent_mode.as_str()), ("OpenCode", "build"));
}

#[test]
fn parses_v2_sqlite_fixture() {
    let src = OpenCodeSource::Sqlite(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../fixtures/opencode-v2/opencode.db"),
    );
    let sessions = parse_source(&src).unwrap();
    assert_eq!(sessions.len(), 1);
    let s = &sessions[0];
    assert_eq!(s.session_id, "ses-v2");
    assert_eq!(s.workspace_id, "opencode-ses-v2");
    assert_eq!(s.workspace_name, "gamma");
    assert_eq!(s.request_count, 1);
    let r = &s.requests[0];
    assert_eq!(r.request_id, "m-v2u");
    assert_eq!(r.message_text, "V2 prompt");
    assert_eq!(r.response_text, "V2 answer");
    assert_eq!(r.model_id, "gpt-5.4-mini");
    assert_eq!(r.agent_name, "build");
    assert_eq!(r.agent_mode, "build");
    assert_eq!(
        (r.prompt_tokens, r.completion_tokens, r.cache_read_tokens, r.cache_write_tokens),
        (Some(14), Some(5), Some(3), Some(1))
    );
    assert_eq!(r.timestamp, Some(1767225800000));
    assert_eq!(s.creation_date, Some(1767225800000));
    assert_eq!(s.last_message_date, Some(1767225820000));
}

#[test]
fn parses_both_fixture_sources() {
    let sqlite = OpenCodeSource::Sqlite(fixture_path("opencode.db"));
    let legacy = OpenCodeSource::LegacyStorage(fixture_path("storage"));
    let sessions = parse_all(&[sqlite, legacy]);
    assert_eq!(sessions.len(), 2);
    let ids: Vec<_> = sessions.iter().map(|s| s.session_id.as_str()).collect();
    assert_eq!(ids, vec!["ses-a", "ses-b"]);
    let total_requests: usize = sessions.iter().map(|s| s.request_count).sum();
    assert_eq!(total_requests, 2);
    assert!(sessions.iter().all(|s| s.harness == "OpenCode"));
}

#[test]
fn discovers_sqlite_over_legacy_and_sorts_db_names() {
    let root = tempfile::tempdir().unwrap();
    let home = root.path().join("home");
    let xdg = root.path().join("xdg");
    fs::create_dir_all(&home).unwrap();

    let xdg_storage = xdg.join("opencode/storage");
    write_file(
        &xdg_storage.join("session/global/ses-b.json"),
        r#"{"id":"ses-b","directory":"/work/beta","title":"Beta task","time":{"created":1767225700000,"updated":1767225780000}}"#,
    );

    let sources = discover_sources_from(&home, Some(&xdg), None);
    assert_eq!(sources.len(), 1);
    match &sources[0] {
        OpenCodeSource::LegacyStorage(path) => assert_eq!(path, &xdg_storage),
        other => panic!("expected LegacyStorage, got {:?}", other),
    }

    let xdg_opencode = xdg.join("opencode");
    write_file(&xdg_opencode.join("opencode.db"), "");
    write_file(&xdg_opencode.join("opencode-extra.db"), "");
    let home_opencode = home.join(".local/share/opencode");
    write_file(&home_opencode.join("opencode.db"), "");

    let sources = discover_sources_from(&home, Some(&xdg), None);
    let paths: Vec<_> = sources.iter().map(sqlite_path).collect();
    assert_eq!(
        paths,
        vec![
            xdg_opencode.join("opencode-extra.db"),
            xdg_opencode.join("opencode.db"),
            home_opencode.join("opencode.db"),
        ]
    );
}

#[test]
fn corrupt_legacy_json_is_skipped_while_other_sessions_parse() {
    let root = tempfile::tempdir().unwrap();
    let storage = root.path().join("opencode/storage");
    copy_dir_all(&fixture_path("storage"), &storage);
    write_file(&storage.join("session/global/corrupt.json"), "{ not valid json");
    write_file(&storage.join("message/ses-b/corrupt.json"), "{ broken");
    write_file(&storage.join("part/m-u2/corrupt.json"), "null");

    let sessions = parse_source(&OpenCodeSource::LegacyStorage(storage)).unwrap();
    assert_eq!(sessions.len(), 1);
    assert_eq!(sessions[0].session_id, "ses-b");
    assert_eq!(sessions[0].requests[0].message_text, "Legacy prompt");
    assert_eq!(sessions[0].requests[0].response_text, "Legacy answer");
}

#[test]
fn skips_corrupt_sqlite_rows_invalid_ids_and_sessions_without_user_requests() {
    let dir = tempfile::tempdir().unwrap();
    let db_path = dir.path().join("opencode.db");
    let conn = rusqlite::Connection::open(&db_path).unwrap();
    conn.execute_batch(
        "CREATE TABLE session (id TEXT PRIMARY KEY, project_id TEXT, directory TEXT, title TEXT, slug TEXT, time_created INTEGER, time_updated INTEGER);
         CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER, time_updated INTEGER, data TEXT);
         CREATE TABLE part (id TEXT PRIMARY KEY, session_id TEXT, message_id TEXT, time_created INTEGER, time_updated INTEGER, data TEXT);",
    )
    .unwrap();
    let add_session = |id: &str| {
        conn.execute(
            "INSERT INTO session (id, project_id, directory, title, slug, time_created, time_updated) VALUES (?1, 'p', '/work/x', 'X', 'x', 1000, 2000)",
            [id],
        )
        .unwrap();
    };
    let add_message = |id: &str, sid: &str, ts: i64, data: &str| {
        conn.execute(
            "INSERT INTO message (id, session_id, time_created, time_updated, data) VALUES (?1, ?2, ?3, ?3, ?4)",
            rusqlite::params![id, sid, ts, data],
        )
        .unwrap();
    };
    let add_part = |id: &str, sid: &str, mid: &str, data: &str| {
        conn.execute(
            "INSERT INTO part (id, session_id, message_id, time_created, time_updated, data) VALUES (?1, ?2, ?3, 1000, 1000, ?4)",
            rusqlite::params![id, sid, mid, data],
        )
        .unwrap();
    };

    add_session("ses-ok");
    add_message("m-u1", "ses-ok", 1000, r#"{"role":"user","time":{"created":1000}}"#);
    add_part("p-u1", "ses-ok", "m-u1", r#"{"type":"text","text":"Hello"}"#);
    add_message("m-a1", "ses-ok", 1500, r#"{"role":"assistant","parentID":"m-u1","modelID":"m","tokens":{"input":1,"output":2},"time":{"created":1500,"completed":1500}}"#);
    add_part("p-a1", "ses-ok", "m-a1", r#"{"type":"text","text":"Hi"}"#);
    add_message("m-bad", "ses-ok", 1600, "{broken json");

    add_session("bad id!");
    add_message("m-u2", "bad id!", 1000, r#"{"role":"user","time":{"created":1000}}"#);
    add_part("p-u2", "bad id!", "m-u2", r#"{"type":"text","text":"Ignored"}"#);

    add_session("ses-empty");
    add_message("m-a2", "ses-empty", 1000, r#"{"role":"assistant","modelID":"m","time":{"created":1000}}"#);
    add_part("p-a2", "ses-empty", "m-a2", r#"{"type":"text","text":"Orphan"}"#);
    drop(conn);

    let sessions = parse_source(&OpenCodeSource::Sqlite(db_path)).unwrap();
    assert_eq!(sessions.len(), 1);
    let s = &sessions[0];
    assert_eq!(s.session_id, "ses-ok");
    assert_eq!(s.workspace_id, "opencode-ses-ok");
    assert_eq!(s.workspace_name, "x");
    assert_eq!(s.request_count, 1);
    assert_eq!(s.requests[0].message_text, "Hello");
    assert_eq!(s.requests[0].response_text, "Hi");
}

#[test]
fn workspace_name_falls_back_to_title_slug_or_unknown() {
    let root = tempfile::tempdir().unwrap();
    let storage = root.path().join("opencode/storage");
    let cases = [
        ("ses-title", r#""title":"My Title""#, "My Title"),
        ("ses-slug", r#""slug":"my-slug""#, "my-slug"),
        ("ses-unknown", "", "unknown"),
    ];
    for (sid, extra, _) in cases {
        let extra = if extra.is_empty() { String::new() } else { format!(",{extra}") };
        write_file(
            &storage.join(format!("session/global/{sid}.json")),
            &format!(r#"{{"id":"{sid}"{extra},"time":{{"created":1000,"updated":2000}}}}"#),
        );
        let msg_id = format!("m-{sid}");
        write_file(
            &storage.join(format!("message/{sid}/{msg_id}.json")),
            &format!(r#"{{"id":"{msg_id}","sessionID":"{sid}","role":"user","time":{{"created":1000}}}}"#),
        );
        write_file(
            &storage.join(format!("part/{msg_id}/p.json")),
            &format!(r#"{{"id":"p","messageID":"{msg_id}","type":"text","text":"Prompt"}}"#),
        );
    }

    let sessions = parse_source(&OpenCodeSource::LegacyStorage(storage)).unwrap();
    let by_id: HashMap<_, _> = sessions.iter().map(|s| (s.session_id.as_str(), s.workspace_name.as_str())).collect();
    for (sid, _, expected) in cases {
        assert_eq!(by_id.get(sid), Some(&expected));
    }
}

#[test]
fn empty_directories_produce_no_sources_and_no_sessions() {
    let dir = tempfile::tempdir().unwrap();
    assert!(discover_sources_from(dir.path(), None, None).is_empty());
    assert!(parse_all(&[]).is_empty());

    let xdg = tempfile::tempdir().unwrap();
    fs::create_dir_all(xdg.path().join("opencode")).unwrap();
    assert!(discover_sources_from(dir.path(), Some(xdg.path()), None).is_empty());
}

#[test]
fn legacy_rejects_traversal_absolute_and_non_ascii_ids_while_valid_sessions_parse() {
    let root = tempfile::tempdir().unwrap();
    let storage = root.path().join("opencode/storage");
    let escaped_abs = root.path().join("escaped-abs");
    write_file(
        &escaped_abs.join("p.json"),
        r#"{"id":"p","messageID":"absolute","type":"text","text":"ABSOLUTE"}"#,
    );

    write_file(
        &storage.join("session/global/ses-ok.json"),
        r#"{"id":"ses-ok","directory":"/work/ok","time":{"created":1000,"updated":3000}}"#,
    );
    write_file(
        &storage.join("message/ses-ok/m-u1.json"),
        r#"{"id":"m-u1","sessionID":"ses-ok","role":"user","time":{"created":1000}}"#,
    );
    write_file(
        &storage.join("part/m-u1/p-u1.json"),
        r#"{"id":"p-u1","messageID":"m-u1","type":"text","text":"Hello"}"#,
    );
    write_file(
        &storage.join("message/ses-ok/m-a1.json"),
        r#"{"id":"m-a1","sessionID":"ses-ok","role":"assistant","parentID":"m-u1","time":{"created":1500,"completed":2000}}"#,
    );
    write_file(
        &storage.join("part/m-a1/p-a1.json"),
        r#"{"id":"p-a1","messageID":"m-a1","type":"text","text":"Hi"}"#,
    );

    write_file(
        &storage.join("message/ses-ok/evil-rel.json"),
        r#"{"id":"../escaped","sessionID":"ses-ok","role":"user","time":{"created":1100}}"#,
    );
    write_file(
        &storage.join("escaped/p.json"),
        r#"{"id":"p","messageID":"../escaped","type":"text","text":"ESCAPED"}"#,
    );

    let abs_id = serde_json::to_string(escaped_abs.to_str().unwrap()).unwrap();
    write_file(
        &storage.join("message/ses-ok/evil-abs.json"),
        &format!(r#"{{"id":{abs_id},"sessionID":"ses-ok","role":"user","time":{{"created":1200}}}}"#),
    );
    write_file(
        &storage.join("message/ses-ok/evil-slash.json"),
        r#"{"id":"/absolute","sessionID":"ses-ok","role":"user","time":{"created":1250}}"#,
    );
    write_file(
        &storage.join("message/ses-ok/evil-unicode.json"),
        r#"{"id":"m-ü","sessionID":"ses-ok","role":"user","time":{"created":1300}}"#,
    );
    write_file(
        &storage.join("part/m-ü/p.json"),
        r#"{"id":"p","messageID":"m-ü","type":"text","text":"UNICODE"}"#,
    );

    write_file(
        &storage.join("session/global/evil-rel.json"),
        r#"{"id":"../escaped-session","directory":"/work/evil","time":{"created":1000}}"#,
    );
    write_file(
        &storage.join("session/global/evil-unicode.json"),
        r#"{"id":"ses-ü","directory":"/work/evil","time":{"created":1000}}"#,
    );
    write_file(
        &storage.join("message/ses-ü/m-u3.json"),
        r#"{"id":"m-u3","sessionID":"ses-ü","role":"user","time":{"created":1000}}"#,
    );
    write_file(
        &storage.join("part/m-u3/p.json"),
        r#"{"id":"p","messageID":"m-u3","type":"text","text":"UNICODE SESSION"}"#,
    );

    let sessions = parse_source(&OpenCodeSource::LegacyStorage(storage)).unwrap();
    assert_eq!(sessions.len(), 1);
    let s = &sessions[0];
    assert_eq!(s.session_id, "ses-ok");
    assert_eq!(s.request_count, 1);
    assert_eq!(s.requests[0].request_id, "m-u1");
    assert_eq!(s.requests[0].message_text, "Hello");
    assert_eq!(s.requests[0].response_text, "Hi");
}

#[test]
fn sqlite_skips_traversal_absolute_and_non_ascii_message_ids() {
    let dir = tempfile::tempdir().unwrap();
    let db_path = dir.path().join("opencode.db");
    let conn = rusqlite::Connection::open(&db_path).unwrap();
    conn.execute_batch(
        "CREATE TABLE session (id TEXT PRIMARY KEY, project_id TEXT, directory TEXT, title TEXT, slug TEXT, time_created INTEGER, time_updated INTEGER);
         CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT, time_created INTEGER, time_updated INTEGER, data TEXT);
         CREATE TABLE part (id TEXT PRIMARY KEY, session_id TEXT, message_id TEXT, time_created INTEGER, time_updated INTEGER, data TEXT);",
    )
    .unwrap();
    let add_session = |id: &str| {
        conn.execute(
            "INSERT INTO session (id, project_id, directory, title, slug, time_created, time_updated) VALUES (?1, 'p', '/work/x', 'X', 'x', 1000, 2000)",
            [id],
        )
        .unwrap();
    };
    let add_message = |id: &str, sid: &str, ts: i64, data: &str| {
        conn.execute(
            "INSERT INTO message (id, session_id, time_created, time_updated, data) VALUES (?1, ?2, ?3, ?3, ?4)",
            rusqlite::params![id, sid, ts, data],
        )
        .unwrap();
    };
    let add_part = |id: &str, sid: &str, mid: &str, data: &str| {
        conn.execute(
            "INSERT INTO part (id, session_id, message_id, time_created, time_updated, data) VALUES (?1, ?2, ?3, 1000, 1000, ?4)",
            rusqlite::params![id, sid, mid, data],
        )
        .unwrap();
    };

    add_session("ses-ok");
    add_message("m-u1", "ses-ok", 1000, r#"{"role":"user","time":{"created":1000}}"#);
    add_part("p-u1", "ses-ok", "m-u1", r#"{"type":"text","text":"Hello"}"#);
    add_message("m-a1", "ses-ok", 1500, r#"{"role":"assistant","parentID":"m-u1","time":{"created":1500,"completed":1500}}"#);
    add_part("p-a1", "ses-ok", "m-a1", r#"{"type":"text","text":"Hi"}"#);

    add_message("../escape", "ses-ok", 1100, r#"{"role":"user","time":{"created":1100}}"#);
    add_part("p-bad1", "ses-ok", "../escape", r#"{"type":"text","text":"ESCAPED"}"#);
    add_message("/absolute", "ses-ok", 1200, r#"{"role":"user","time":{"created":1200}}"#);
    add_message("m-ü", "ses-ok", 1300, r#"{"role":"user","time":{"created":1300}}"#);
    add_part("p-bad2", "ses-ok", "m-ü", r#"{"type":"text","text":"UNICODE"}"#);
    drop(conn);

    let sessions = parse_source(&OpenCodeSource::Sqlite(db_path)).unwrap();
    assert_eq!(sessions.len(), 1);
    let s = &sessions[0];
    assert_eq!(s.session_id, "ses-ok");
    assert_eq!(s.request_count, 1);
    assert_eq!(s.requests[0].request_id, "m-u1");
    assert_eq!(s.requests[0].message_text, "Hello");
    assert_eq!(s.requests[0].response_text, "Hi");
}

#[test]
fn legacy_links_assistant_replies_without_valid_parent_to_preceding_user() {
    let root = tempfile::tempdir().unwrap();
    let storage = root.path().join("opencode/storage");
    write_file(
        &storage.join("session/global/ses-link.json"),
        r#"{"id":"ses-link","directory":"/work/link","time":{"created":1000,"updated":2500}}"#,
    );
    write_file(
        &storage.join("message/ses-link/m-u1.json"),
        r#"{"id":"m-u1","sessionID":"ses-link","role":"user","time":{"created":1000}}"#,
    );
    write_file(
        &storage.join("part/m-u1/p-u1.json"),
        r#"{"id":"p-u1","messageID":"m-u1","type":"text","text":"First prompt"}"#,
    );
    write_file(
        &storage.join("message/ses-link/m-a1.json"),
        r#"{"id":"m-a1","sessionID":"ses-link","role":"assistant","time":{"created":1100,"completed":1200}}"#,
    );
    write_file(
        &storage.join("part/m-a1/p-a1.json"),
        r#"{"id":"p-a1","messageID":"m-a1","type":"text","text":"First answer"}"#,
    );
    write_file(
        &storage.join("message/ses-link/m-u2.json"),
        r#"{"id":"m-u2","sessionID":"ses-link","role":"user","time":{"created":2000}}"#,
    );
    write_file(
        &storage.join("part/m-u2/p-u2.json"),
        r#"{"id":"p-u2","messageID":"m-u2","type":"text","text":"Second prompt"}"#,
    );
    write_file(
        &storage.join("message/ses-link/m-a2.json"),
        r#"{"id":"m-a2","sessionID":"ses-link","role":"assistant","parentID":"missing-user","time":{"created":2100,"completed":2200}}"#,
    );
    write_file(
        &storage.join("part/m-a2/p-a2.json"),
        r#"{"id":"p-a2","messageID":"m-a2","type":"text","text":"Second answer"}"#,
    );

    let sessions = parse_source(&OpenCodeSource::LegacyStorage(storage)).unwrap();
    assert_eq!(sessions.len(), 1);
    let s = &sessions[0];
    assert_eq!(s.session_id, "ses-link");
    assert_eq!(s.request_count, 2);
    assert_eq!(s.requests[0].request_id, "m-u1");
    assert_eq!(s.requests[0].response_text, "First answer");
    assert_eq!(s.requests[1].request_id, "m-u2");
    assert_eq!(s.requests[1].response_text, "Second answer");
}

#[test]
fn parse_all_skips_corrupt_sqlite_database_and_keeps_other_sources() {
    let root = tempfile::tempdir().unwrap();
    let corrupt = root.path().join("opencode.db");
    fs::write(&corrupt, b"not a sqlite database").unwrap();

    let sessions = parse_all(&[
        OpenCodeSource::Sqlite(corrupt),
        OpenCodeSource::LegacyStorage(fixture_path("storage")),
    ]);
    assert_eq!(sessions.len(), 1);
    assert_eq!(sessions[0].session_id, "ses-b");
}
