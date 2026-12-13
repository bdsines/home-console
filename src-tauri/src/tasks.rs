use crate::google_auth::get_valid_access_token;
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskListInfo {
    pub id: String,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskItem {
    pub id: String,
    pub title: String,
    pub notes: Option<String>,
    pub completed: bool,
    pub due: Option<String>,
    pub updated: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GTaskListsResponse {
    items: Option<Vec<GTaskList>>,
}

#[derive(Debug, Deserialize)]
struct GTaskList {
    id: String,
    title: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GTasksResponse {
    items: Option<Vec<GTask>>,
}

#[derive(Debug, Deserialize)]
struct GTask {
    id: String,
    title: Option<String>,
    notes: Option<String>,
    status: Option<String>,
    due: Option<String>,
    updated: Option<String>,
}

impl From<GTask> for TaskItem {
    fn from(t: GTask) -> Self {
        Self {
            id: t.id,
            title: t.title.unwrap_or_default(),
            notes: t.notes,
            completed: t.status.as_deref() == Some("completed"),
            due: t.due,
            updated: t.updated,
        }
    }
}

#[tauri::command]
pub async fn list_google_task_lists(app: AppHandle) -> Result<Vec<TaskListInfo>, String> {
    let token = get_valid_access_token(&app).await?;
    let client = reqwest::Client::new();

    let resp = client
        .get("https://tasks.googleapis.com/tasks/v1/users/@me/lists")
        .bearer_auth(&token)
        .send()
        .await
        .map_err(|e| format!("Failed to fetch Google Task lists: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        if status.as_u16() == 403 {
            return Err("Google Tasks permission missing. Enable Google Tasks API in Cloud Console, then Sign out & Sign in again in Settings.".to_string());
        }
        return Err(format!("Google Tasks API error ({status}): {txt}"));
    }

    let parsed: GTaskListsResponse = resp
        .json()
        .await
        .map_err(|e| format!("Parse task lists failed: {e}"))?;

    Ok(parsed
        .items
        .unwrap_or_default()
        .into_iter()
        .map(|l| TaskListInfo {
            id: l.id,
            title: l.title.unwrap_or_else(|| "My Tasks".to_string()),
        })
        .collect())
}

#[tauri::command]
pub async fn fetch_google_tasks(
    app: AppHandle,
    task_list_id: String,
) -> Result<Vec<TaskItem>, String> {
    let token = get_valid_access_token(&app).await?;
    let client = reqwest::Client::new();

    let url = format!("https://tasks.googleapis.com/tasks/v1/lists/{task_list_id}/tasks");
    let resp = client
        .get(&url)
        .bearer_auth(&token)
        .query(&[
            ("showCompleted", "true"),
            ("showHidden", "false"),
            ("maxResults", "100"),
        ])
        .send()
        .await
        .map_err(|e| format!("Failed to fetch tasks: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Google Tasks fetch error: {txt}"));
    }

    let parsed: GTasksResponse = resp
        .json()
        .await
        .map_err(|e| format!("Parse tasks failed: {e}"))?;

    let items: Vec<TaskItem> = parsed
        .items
        .unwrap_or_default()
        .into_iter()
        .map(TaskItem::from)
        .filter(|t| !t.title.trim().is_empty())
        .collect();

    Ok(items)
}

#[tauri::command]
pub async fn create_google_task(
    app: AppHandle,
    task_list_id: String,
    title: String,
    notes: Option<String>,
) -> Result<TaskItem, String> {
    let token = get_valid_access_token(&app).await?;
    let client = reqwest::Client::new();

    let mut payload = serde_json::json!({
        "title": title.trim(),
    });
    if let Some(n) = notes {
        if !n.trim().is_empty() {
            payload["notes"] = serde_json::json!(n.trim());
        }
    }

    let url = format!("https://tasks.googleapis.com/tasks/v1/lists/{task_list_id}/tasks");
    let resp = client
        .post(&url)
        .bearer_auth(&token)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Create task failed: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Google Tasks create error: {txt}"));
    }

    let parsed: GTask = resp
        .json()
        .await
        .map_err(|e| format!("Parse created task failed: {e}"))?;

    Ok(TaskItem::from(parsed))
}

#[tauri::command]
pub async fn toggle_google_task(
    app: AppHandle,
    task_list_id: String,
    task_id: String,
    completed: bool,
) -> Result<TaskItem, String> {
    let token = get_valid_access_token(&app).await?;
    let client = reqwest::Client::new();

    let payload = if completed {
        serde_json::json!({ "status": "completed" })
    } else {
        serde_json::json!({ "status": "needsAction", "completed": serde_json::Value::Null })
    };

    let url = format!(
        "https://tasks.googleapis.com/tasks/v1/lists/{task_list_id}/tasks/{task_id}"
    );
    let resp = client
        .patch(&url)
        .bearer_auth(&token)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Update task failed: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Google Tasks update error: {txt}"));
    }

    let parsed: GTask = resp
        .json()
        .await
        .map_err(|e| format!("Parse updated task failed: {e}"))?;

    Ok(TaskItem::from(parsed))
}

#[tauri::command]
pub async fn delete_google_task(
    app: AppHandle,
    task_list_id: String,
    task_id: String,
) -> Result<(), String> {
    let token = get_valid_access_token(&app).await?;
    let client = reqwest::Client::new();

    let url = format!(
        "https://tasks.googleapis.com/tasks/v1/lists/{task_list_id}/tasks/{task_id}"
    );
    let resp = client
        .delete(&url)
        .bearer_auth(&token)
        .send()
        .await
        .map_err(|e| format!("Delete task failed: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Google Tasks delete error: {txt}"));
    }

    Ok(())
}
