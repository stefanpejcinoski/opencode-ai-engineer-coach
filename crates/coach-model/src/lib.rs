use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub session_id: String,
    pub workspace_id: String,
    pub workspace_name: String,
    pub location: String,
    pub harness: String,
    pub creation_date: Option<i64>,
    pub last_message_date: Option<i64>,
    pub request_count: usize,
    pub requests: Vec<SessionRequest>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionRequest {
    pub request_id: String,
    pub timestamp: Option<i64>,
    pub message_text: String,
    pub response_text: String,
    pub is_canceled: bool,
    pub agent_name: String,
    pub agent_mode: String,
    pub model_id: String,
    pub tools_used: Vec<String>,
    pub edited_files: Vec<String>,
    pub referenced_files: Vec<String>,
    pub prompt_tokens: Option<u64>,
    pub completion_tokens: Option<u64>,
    pub cache_read_tokens: Option<u64>,
    pub cache_write_tokens: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatsResult {
    pub total_sessions: usize,
    pub total_workspaces: usize,
    pub total_requests: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceInfo {
    pub id: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recent: Option<bool>,
    pub harnesses: Option<Vec<String>>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_uses_camel_case_and_omits_missing_recent() {
        let s = Session {
            session_id: "s1".into(),
            workspace_id: "opencode-s1".into(),
            workspace_name: "alpha".into(),
            location: "terminal".into(),
            harness: "OpenCode".into(),
            creation_date: Some(1),
            last_message_date: Some(2),
            request_count: 0,
            requests: vec![],
        };
        let v = serde_json::to_value(&s).unwrap();
        assert_eq!(v["sessionId"], "s1");
        assert_eq!(v["workspaceId"], "opencode-s1");
        assert!(v.get("requests").is_some());
        let w = WorkspaceInfo {
            id: "alpha".into(),
            name: "alpha".into(),
            recent: None,
            harnesses: Some(vec!["OpenCode".into()]),
        };
        let wv = serde_json::to_value(&w).unwrap();
        assert_eq!(wv["harnesses"][0], "OpenCode");
        assert!(wv.get("recent").is_none());
    }
}
