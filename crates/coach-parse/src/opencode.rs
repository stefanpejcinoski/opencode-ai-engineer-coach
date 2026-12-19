use coach_model::{Session, SessionRequest};
use regex::Regex;
use rusqlite::{Connection, OpenFlags};
use serde::de::DeserializeOwned;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::fmt;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

static ID_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[A-Za-z0-9_-]+$").unwrap());
static DB_NAME_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^opencode(?:-[A-Za-z0-9._-]+)?\.db$").unwrap());

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OpenCodeSource {
    Sqlite(PathBuf),
    LegacyStorage(PathBuf),
}

#[derive(Debug, Clone)]
pub struct ParseError(pub String);

impl fmt::Display for ParseError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for ParseError {}

#[derive(Debug, Default, Clone, Deserialize)]
struct RawSession {
    #[serde(default)]
    id: String,
    #[serde(default)]
    directory: Option<String>,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    slug: Option<String>,
    #[serde(default)]
    time: Option<RawSessionTime>,
}

#[derive(Debug, Default, Clone, Deserialize)]
struct RawSessionTime {
    #[serde(default)]
    created: Option<i64>,
    #[serde(default)]
    updated: Option<i64>,
}

#[derive(Debug, Default, Clone, Deserialize)]
struct RawMessage {
    #[serde(default)]
    id: String,
    #[serde(default)]
    role: String,
    #[serde(default, rename = "parentID")]
    parent_id: Option<String>,
    #[serde(default, rename = "modelID")]
    model_id: Option<String>,
    #[serde(default)]
    agent: Option<String>,
    #[serde(default)]
    tokens: Option<RawTokens>,
    #[serde(default)]
    time: Option<RawTime>,
    #[serde(default)]
    summary: Option<RawSummary>,
}

#[derive(Debug, Default, Clone, Deserialize)]
struct RawTime {
    #[serde(default)]
    created: Option<i64>,
    #[serde(default)]
    completed: Option<i64>,
}

#[derive(Debug, Default, Clone, Deserialize)]
struct RawTokens {
    #[serde(default)]
    input: Option<i64>,
    #[serde(default)]
    output: Option<i64>,
    #[serde(default)]
    cache: Option<RawCache>,
}

#[derive(Debug, Default, Clone, Deserialize)]
struct RawCache {
    #[serde(default)]
    read: Option<i64>,
    #[serde(default)]
    write: Option<i64>,
}

#[derive(Debug, Default, Clone, Deserialize)]
struct RawSummary {
    #[serde(default)]
    title: Option<String>,
}

#[derive(Debug, Default, Clone, Deserialize)]
struct RawPart {
    #[serde(default, rename = "type")]
    kind: String,
    #[serde(default)]
    text: Option<String>,
}

#[derive(Debug, Default, Clone, Deserialize)]
struct RawV2Model {
    #[serde(default, rename = "id")]
    id: Option<String>,
    #[serde(default, rename = "modelID")]
    model_id: Option<String>,
}

#[derive(Debug, Default, Clone, Deserialize)]
struct RawV2Metadata {
    #[serde(default)]
    agent: Option<String>,
}

#[derive(Debug, Default, Clone, Deserialize)]
struct RawV2MessageData {
    #[serde(default)]
    text: Option<String>,
    #[serde(default)]
    time: Option<RawTime>,
    #[serde(default)]
    agent: Option<String>,
    #[serde(default)]
    model: Option<RawV2Model>,
    #[serde(default)]
    metadata: Option<RawV2Metadata>,
    #[serde(default)]
    tokens: Option<RawTokens>,
}

#[derive(Default)]
struct TokenTotals {
    prompt: u64,
    output: u64,
    cache_read: u64,
    cache_write: u64,
    cache_reported: bool,
}

pub fn discover_sources() -> Vec<OpenCodeSource> {
    discover_sources_with_errors().0
}

pub fn discover_sources_with_errors() -> (Vec<OpenCodeSource>, Vec<ParseError>) {
    let home = std::env::var_os("HOME")
        .filter(|v| !v.is_empty())
        .or_else(|| std::env::var_os("USERPROFILE").filter(|v| !v.is_empty()))
        .map(PathBuf::from)
        .unwrap_or_default();
    let xdg = std::env::var_os("XDG_DATA_HOME")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from);
    let local = std::env::var_os("LOCALAPPDATA")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from);
    discover_sources_with_errors_from(&home, xdg.as_deref(), local.as_deref())
}

pub fn discover_sources_from(
    home: &Path,
    xdg_data_home: Option<&Path>,
    local_app_data: Option<&Path>,
) -> Vec<OpenCodeSource> {
    discover_sources_with_errors_from(home, xdg_data_home, local_app_data).0
}

pub fn discover_sources_with_errors_from(
    home: &Path,
    xdg_data_home: Option<&Path>,
    local_app_data: Option<&Path>,
) -> (Vec<OpenCodeSource>, Vec<ParseError>) {
    let mut bases: Vec<PathBuf> = Vec::new();
    let mut push_base = |base: PathBuf| {
        if !bases.contains(&base) {
            bases.push(base);
        }
    };
    if let Some(xdg) = xdg_data_home {
        push_base(xdg.join("opencode"));
    }
    if !home.as_os_str().is_empty() {
        push_base(home.join(".local").join("share").join("opencode"));
        push_base(
            home.join("Library")
                .join("Application Support")
                .join("opencode"),
        );
    }
    if let Some(local) = local_app_data {
        push_base(local.join("opencode"));
    }

    let mut sources = Vec::new();
    let mut errors = Vec::new();
    for base in bases {
        let mut databases: Vec<PathBuf> = match fs::read_dir(&base) {
            Ok(entries) => entries
                .filter_map(|entry| entry.ok())
                .filter(|entry| entry.file_type().map(|t| t.is_file()).unwrap_or(false))
                .filter_map(|entry| {
                    let name = entry.file_name();
                    let name = name.to_str()?;
                    DB_NAME_RE.is_match(name).then(|| entry.path())
                })
                .collect(),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Vec::new(),
            Err(error) => {
                errors.push(ParseError(format!(
                    "failed to read {}: {error}",
                    base.display()
                )));
                Vec::new()
            }
        };
        databases.sort();
        if !databases.is_empty() {
            sources.extend(databases.into_iter().map(OpenCodeSource::Sqlite));
            continue;
        }
        let legacy = base.join("storage");
        if legacy.exists() {
            sources.push(OpenCodeSource::LegacyStorage(legacy));
        }
    }
    (sources, errors)
}

pub fn parse_source(source: &OpenCodeSource) -> Result<Vec<Session>, ParseError> {
    match source {
        OpenCodeSource::Sqlite(path) => parse_sqlite(path),
        OpenCodeSource::LegacyStorage(dir) => {
            fs::read_dir(dir)
                .map_err(|e| ParseError(format!("failed to read {}: {e}", dir.display())))?;
            Ok(parse_legacy(dir))
        }
    }
}

pub fn parse_all(sources: &[OpenCodeSource]) -> Vec<Session> {
    parse_all_with_errors(sources).0
}

pub fn parse_all_with_errors(sources: &[OpenCodeSource]) -> (Vec<Session>, Vec<ParseError>) {
    let mut sessions = Vec::new();
    let mut errors = Vec::new();
    for source in sources {
        match parse_source(source) {
            Ok(parsed) => sessions.extend(parsed),
            Err(error) => errors.push(error),
        }
    }
    (sessions, errors)
}

fn is_valid_id(id: &str) -> bool {
    !id.is_empty() && ID_RE.is_match(id)
}

type SessionRow = (
    String,
    Option<String>,
    Option<String>,
    Option<String>,
    Option<i64>,
    Option<i64>,
);

fn table_exists(conn: &Connection, name: &str) -> Result<bool, ParseError> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1)",
        [name],
        |row| row.get::<_, i64>(0),
    )
    .map(|found| found == 1)
    .map_err(|e| ParseError(format!("failed to inspect database: {e}")))
}

fn parse_sqlite(path: &Path) -> Result<Vec<Session>, ParseError> {
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| ParseError(format!("failed to open {}: {e}", path.display())))?;
    if table_exists(&conn, "session_v2")?
        && table_exists(&conn, "session_message")?
        && table_exists(&conn, "session_part")?
    {
        return parse_sqlite_v2(&conn);
    }
    parse_sqlite_v1(&conn)
}

fn parse_sqlite_v1(conn: &Connection) -> Result<Vec<Session>, ParseError> {
    let session_rows: Vec<SessionRow> = {
        let mut stmt = conn
            .prepare("SELECT id, directory, title, slug, time_created, time_updated FROM session ORDER BY time_created")
            .map_err(|e| ParseError(format!("failed to query sessions: {e}")))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, Option<String>>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, Option<String>>(3)?,
                    row.get::<_, Option<i64>>(4)?,
                    row.get::<_, Option<i64>>(5)?,
                ))
            })
            .map_err(|e| ParseError(format!("failed to query sessions: {e}")))?;
        rows.filter_map(|row| row.ok())
            .filter_map(|(id, directory, title, slug, created, updated)| {
                id.filter(|id| !id.is_empty())
                    .map(|id| (id, directory, title, slug, created, updated))
            })
            .collect()
    };

    let mut messages_by_session: HashMap<String, Vec<RawMessage>> = HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT id, session_id, time_created, time_updated, data FROM message ORDER BY session_id, time_created, id")
            .map_err(|e| ParseError(format!("failed to query messages: {e}")))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, Option<String>>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<i64>>(2)?,
                    row.get::<_, Option<i64>>(3)?,
                    row.get::<_, Option<String>>(4)?,
                ))
            })
            .map_err(|e| ParseError(format!("failed to query messages: {e}")))?;
        for (id, session_id, created, completed, data) in rows.filter_map(|row| row.ok()) {
            let (Some(id), Some(session_id), Some(data)) = (id, session_id, data) else {
                continue;
            };
            if !is_valid_id(&id) || !is_valid_id(&session_id) {
                continue;
            }
            let Some(mut message) = serde_json::from_str::<RawMessage>(&data).ok() else {
                continue;
            };
            message.id = id;
            let time = message.time.take();
            message.time = Some(RawTime {
                created: time.as_ref().and_then(|t| t.created).or(created),
                completed: time.as_ref().and_then(|t| t.completed).or(completed),
            });
            messages_by_session
                .entry(session_id)
                .or_default()
                .push(message);
        }
    }

    let mut parts_by_session: HashMap<String, HashMap<String, Vec<RawPart>>> = HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT session_id, message_id, data FROM part ORDER BY session_id, time_created, id")
            .map_err(|e| ParseError(format!("failed to query parts: {e}")))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, Option<String>>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                ))
            })
            .map_err(|e| ParseError(format!("failed to query parts: {e}")))?;
        for (session_id, message_id, data) in rows.filter_map(|row| row.ok()) {
            let (Some(session_id), Some(message_id), Some(data)) = (session_id, message_id, data)
            else {
                continue;
            };
            if !is_valid_id(&session_id) || !is_valid_id(&message_id) {
                continue;
            }
            let Some(part) = serde_json::from_str::<RawPart>(&data).ok() else {
                continue;
            };
            parts_by_session
                .entry(session_id)
                .or_default()
                .entry(message_id)
                .or_default()
                .push(part);
        }
    }

    Ok(finish_sessions(
        session_rows,
        messages_by_session,
        parts_by_session,
    ))
}

fn finish_sessions(
    session_rows: Vec<SessionRow>,
    mut messages_by_session: HashMap<String, Vec<RawMessage>>,
    mut parts_by_session: HashMap<String, HashMap<String, Vec<RawPart>>>,
) -> Vec<Session> {
    let mut sessions = Vec::new();
    for (id, directory, title, slug, created, updated) in session_rows {
        if !is_valid_id(&id) {
            continue;
        }
        let raw_session = RawSession {
            id: id.clone(),
            directory,
            title,
            slug,
            time: Some(RawSessionTime { created, updated }),
        };
        let messages = messages_by_session.remove(&id).unwrap_or_default();
        let parts = parts_by_session.remove(&id).unwrap_or_default();
        if let Some(session) = build_session(raw_session, messages, parts) {
            sessions.push(session);
        }
    }
    sessions
}

fn parse_sqlite_v2(conn: &Connection) -> Result<Vec<Session>, ParseError> {
    let session_rows: Vec<SessionRow> = {
        let mut stmt = conn
            .prepare("SELECT id, directory, title, slug, time_created, time_updated FROM session_v2 ORDER BY time_created")
            .map_err(|e| ParseError(format!("failed to query sessions: {e}")))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, Option<String>>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, Option<String>>(3)?,
                    row.get::<_, Option<i64>>(4)?,
                    row.get::<_, Option<i64>>(5)?,
                ))
            })
            .map_err(|e| ParseError(format!("failed to query sessions: {e}")))?;
        rows.filter_map(|row| row.ok())
            .filter_map(|(id, directory, title, slug, created, updated)| {
                id.filter(|id| !id.is_empty())
                    .map(|id| (id, directory, title, slug, created, updated))
            })
            .collect()
    };

    let mut messages_by_session: HashMap<String, Vec<RawMessage>> = HashMap::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT id, session_id, type, time_created, time_updated, data \
                 FROM session_message WHERE type IN ('user', 'assistant') \
                 ORDER BY session_id, seq, time_created, id",
            )
            .map_err(|e| ParseError(format!("failed to query messages: {e}")))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, Option<String>>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, Option<i64>>(3)?,
                    row.get::<_, Option<i64>>(4)?,
                    row.get::<_, Option<String>>(5)?,
                ))
            })
            .map_err(|e| ParseError(format!("failed to query messages: {e}")))?;
        for (id, session_id, kind, created, completed, data) in rows.filter_map(|row| row.ok()) {
            let (Some(id), Some(session_id), Some(kind), Some(data)) = (id, session_id, kind, data)
            else {
                continue;
            };
            if !is_valid_id(&id) || !is_valid_id(&session_id) {
                continue;
            }
            let Some(parsed) = serde_json::from_str::<RawV2MessageData>(&data).ok() else {
                continue;
            };
            let is_user = kind == "user";
            let message = RawMessage {
                id,
                role: kind,
                parent_id: None,
                model_id: if is_user {
                    None
                } else {
                    parsed
                        .model
                        .as_ref()
                        .and_then(|m| m.id.clone().or_else(|| m.model_id.clone()))
                },
                agent: if is_user {
                    parsed
                        .metadata
                        .as_ref()
                        .and_then(|m| m.agent.clone())
                        .or(parsed.agent)
                } else {
                    parsed.agent
                },
                tokens: if is_user { None } else { parsed.tokens },
                time: Some(RawTime {
                    created: parsed.time.as_ref().and_then(|t| t.created).or(created),
                    completed: parsed
                        .time
                        .as_ref()
                        .and_then(|t| t.completed)
                        .or(completed),
                }),
                summary: if is_user {
                    parsed.text.map(|title| RawSummary { title: Some(title) })
                } else {
                    None
                },
            };
            messages_by_session
                .entry(session_id)
                .or_default()
                .push(message);
        }
    }

    let mut parts_by_session: HashMap<String, HashMap<String, Vec<RawPart>>> = HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT session_id, message_id, data FROM session_part ORDER BY session_id, message_id, ordinal")
            .map_err(|e| ParseError(format!("failed to query parts: {e}")))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, Option<String>>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                ))
            })
            .map_err(|e| ParseError(format!("failed to query parts: {e}")))?;
        for (session_id, message_id, data) in rows.filter_map(|row| row.ok()) {
            let (Some(session_id), Some(message_id), Some(data)) = (session_id, message_id, data)
            else {
                continue;
            };
            if !is_valid_id(&session_id) || !is_valid_id(&message_id) {
                continue;
            }
            let Some(part) = serde_json::from_str::<RawPart>(&data).ok() else {
                continue;
            };
            parts_by_session
                .entry(session_id)
                .or_default()
                .entry(message_id)
                .or_default()
                .push(part);
        }
    }

    Ok(finish_sessions(
        session_rows,
        messages_by_session,
        parts_by_session,
    ))
}

fn parse_legacy(storage_dir: &Path) -> Vec<Session> {
    let raw_sessions = read_all_json_in_dir::<RawSession>(&storage_dir.join("session").join("global"));
    let mut sessions = Vec::new();
    for raw_session in raw_sessions {
        if !is_valid_id(&raw_session.id) {
            continue;
        }
        let messages: Vec<RawMessage> =
            read_all_json_in_dir::<RawMessage>(&storage_dir.join("message").join(&raw_session.id))
                .into_iter()
                .filter(|m| is_valid_id(&m.id))
                .collect();
        let mut parts_by_msg: HashMap<String, Vec<RawPart>> = HashMap::new();
        for message in &messages {
            let parts: Vec<RawPart> =
                read_all_json_in_dir(&storage_dir.join("part").join(&message.id));
            if !parts.is_empty() {
                parts_by_msg.insert(message.id.clone(), parts);
            }
        }
        if let Some(session) = build_session(raw_session, messages, parts_by_msg) {
            sessions.push(session);
        }
    }
    sessions
}

fn read_all_json_in_dir<T: DeserializeOwned>(dir: &Path) -> Vec<T> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(_) => return Vec::new(),
    };
    let mut files: Vec<PathBuf> = entries
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.file_type().map(|t| t.is_file()).unwrap_or(false))
        .filter_map(|entry| {
            let name = entry.file_name();
            name.to_str()?.ends_with(".json").then(|| entry.path())
        })
        .collect();
    files.sort();
    files
        .into_iter()
        .filter_map(|path| fs::read_to_string(path).ok())
        .filter_map(|text| serde_json::from_str::<T>(&text).ok())
        .collect()
}

fn project_name_from_dir(directory: &str) -> String {
    let normalized = directory.replace('\\', "/");
    let trimmed = normalized.trim_end_matches('/');
    trimmed
        .rsplit('/')
        .next()
        .filter(|name| !name.is_empty())
        .unwrap_or("unknown")
        .to_string()
}

fn token_count(value: Option<i64>) -> u64 {
    value.filter(|&n| n > 0).unwrap_or(0) as u64
}

fn assistant_links(messages: &[RawMessage]) -> HashMap<String, Vec<usize>> {
    let user_ids: HashSet<&str> = messages
        .iter()
        .filter(|m| m.role == "user")
        .map(|m| m.id.as_str())
        .collect();
    let mut by_user: HashMap<String, Vec<usize>> = HashMap::new();
    let mut current: Option<&str> = None;
    for (index, message) in messages.iter().enumerate() {
        if message.role == "user" {
            current = Some(message.id.as_str());
            continue;
        }
        if message.role != "assistant" {
            continue;
        }
        let owner = message
            .parent_id
            .as_deref()
            .filter(|pid| user_ids.contains(pid))
            .or(current);
        if let Some(owner) = owner {
            by_user.entry(owner.to_string()).or_default().push(index);
        }
    }
    by_user
}

fn collect_text(parts: Option<&Vec<RawPart>>) -> String {
    let texts: Vec<&str> = parts
        .map(|parts| {
            parts
                .iter()
                .filter(|part| part.kind == "text")
                .filter_map(|part| part.text.as_deref())
                .filter(|text| !text.is_empty())
                .collect()
        })
        .unwrap_or_default();
    texts.join("\n")
}

fn user_message_text(message: &RawMessage, parts: &HashMap<String, Vec<RawPart>>) -> String {
    let from_parts = collect_text(parts.get(&message.id));
    if !from_parts.is_empty() {
        return from_parts;
    }
    message
        .summary
        .as_ref()
        .and_then(|summary| summary.title.clone())
        .unwrap_or_default()
}

fn build_session(
    raw_session: RawSession,
    mut messages: Vec<RawMessage>,
    parts_by_msg: HashMap<String, Vec<RawPart>>,
) -> Option<Session> {
    if messages.is_empty() {
        return None;
    }
    messages.sort_by_key(|message| message.time.as_ref().and_then(|t| t.created).unwrap_or(0));

    let workspace_id = format!("opencode-{}", raw_session.id);
    let workspace_name = match raw_session.directory.as_deref().filter(|d| !d.is_empty()) {
        Some(directory) => project_name_from_dir(directory),
        None => raw_session
            .title
            .as_deref()
            .filter(|t| !t.is_empty())
            .or_else(|| raw_session.slug.as_deref().filter(|s| !s.is_empty()))
            .unwrap_or("unknown")
            .to_string(),
    };

    let answers = assistant_links(&messages);
    let mut requests: Vec<SessionRequest> = Vec::new();
    let mut first_ts: Option<i64> = None;
    let mut last_ts: Option<i64> = None;

    for message in &messages {
        if message.role != "user" {
            continue;
        }
        let user_ts = message
            .time
            .as_ref()
            .and_then(|t| t.created)
            .filter(|&ts| ts > 0);
        if let Some(ts) = user_ts {
            if first_ts.map_or(true, |first| ts < first) {
                first_ts = Some(ts);
            }
        }

        let assistant_indices = answers.get(&message.id).map(Vec::as_slice).unwrap_or(&[]);
        let mut totals: Option<TokenTotals> = None;
        let mut max_end: Option<i64> = None;
        let mut assistant_texts: Vec<String> = Vec::new();
        for &assistant_index in assistant_indices {
            let assistant = &messages[assistant_index];
            if let Some(tokens) = &assistant.tokens {
                let cache_read = token_count(tokens.cache.as_ref().and_then(|cache| cache.read));
                let cache_write = token_count(tokens.cache.as_ref().and_then(|cache| cache.write));
                let totals = totals.get_or_insert_with(TokenTotals::default);
                totals.prompt += token_count(tokens.input) + cache_read + cache_write;
                totals.output += token_count(tokens.output);
                totals.cache_read += cache_read;
                totals.cache_write += cache_write;
                if tokens.cache.is_some() {
                    totals.cache_reported = true;
                }
            }
            let end = assistant
                .time
                .as_ref()
                .and_then(|t| t.completed.filter(|&ts| ts != 0).or(t.created))
                .unwrap_or(0);
            if end > 0 {
                max_end = Some(max_end.map_or(end, |current| current.max(end)));
            }
            let text = collect_text(parts_by_msg.get(&assistant.id));
            if !text.is_empty() {
                assistant_texts.push(text);
            }
        }
        if let Some(end) = max_end {
            if last_ts.map_or(true, |last| end > last) {
                last_ts = Some(end);
            }
        }

        let model_id = assistant_indices
            .first()
            .and_then(|&i| messages[i].model_id.clone())
            .unwrap_or_default();
        let agent = message
            .agent
            .as_deref()
            .filter(|a| !a.is_empty())
            .unwrap_or("OpenCode");
        let request = SessionRequest {
            request_id: message.id.clone(),
            timestamp: user_ts,
            message_text: user_message_text(message, &parts_by_msg),
            response_text: assistant_texts.join("\n"),
            is_canceled: false,
            agent_name: agent.to_string(),
            agent_mode: message
                .agent
                .as_deref()
                .filter(|a| !a.is_empty())
                .unwrap_or("build")
                .to_string(),
            model_id,
            tools_used: Vec::new(),
            edited_files: Vec::new(),
            referenced_files: Vec::new(),
            prompt_tokens: totals.as_ref().map(|t| t.prompt),
            completion_tokens: totals.as_ref().map(|t| t.output),
            cache_read_tokens: totals
                .as_ref()
                .filter(|t| t.cache_reported)
                .map(|t| t.cache_read),
            cache_write_tokens: totals
                .as_ref()
                .filter(|t| t.cache_reported)
                .map(|t| t.cache_write),
        };
        requests.push(request);
    }

    if requests.is_empty() {
        return None;
    }

    let computed_last = requests
        .iter()
        .filter_map(|r| r.timestamp)
        .filter(|&ts| ts > 0)
        .max();
    let session_time = raw_session.time.as_ref();
    let creation_date = first_ts.or_else(|| session_time.and_then(|t| t.created).filter(|&ts| ts > 0));
    let last_message_date = last_ts
        .or_else(|| session_time.and_then(|t| t.updated).filter(|&ts| ts > 0))
        .or(computed_last);

    Some(Session {
        session_id: raw_session.id,
        workspace_id,
        workspace_name,
        location: "terminal".to_string(),
        harness: "OpenCode".to_string(),
        creation_date,
        last_message_date,
        request_count: requests.len(),
        requests,
    })
}
