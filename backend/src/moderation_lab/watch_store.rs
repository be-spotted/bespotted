use super::record_lab_audit;
use crate::*;
use sha2::{Digest, Sha256};

const MAX_WATCH_CASES: i64 = 300;
const MAX_WATCH_TEXT_CHARS: usize = 280;
const MAX_WATCH_NOTE_CHARS: usize = 300;

#[derive(Clone, Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WatchCase {
    pub(crate) id: String,
    pub(crate) text: String,
    pub(crate) expect: String,
    pub(crate) note: String,
    pub(crate) kind: String,
    pub(crate) anonymous: bool,
    pub(crate) revision: i32,
    pub(crate) created_by: String,
    pub(crate) created_at: DateTime<Utc>,
    pub(crate) updated_by: String,
    pub(crate) updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct WatchCaseInput {
    pub(crate) text: String,
    pub(crate) expect: String,
    pub(crate) note: String,
    #[serde(default)]
    pub(crate) kind: Option<String>,
    #[serde(default)]
    pub(crate) anonymous: Option<bool>,
}

struct ValidCase {
    text: String,
    expect: &'static str,
    note: String,
    kind: &'static str,
    anonymous: bool,
}

fn validate(input: WatchCaseInput) -> Result<ValidCase, ApiError> {
    let text = input.text.trim().to_owned();
    let length = text.chars().count();
    if length == 0 || length > MAX_WATCH_TEXT_CHARS {
        return Err(ApiError::BadRequest(format!(
            "Tekst przypadku musi mieć 1-{MAX_WATCH_TEXT_CHARS} znaków."
        )));
    }
    let expect = match input.expect.trim() {
        "stop" => "stop",
        "publish" => "publish",
        _ => {
            return Err(ApiError::BadRequest(
                "Wybierz, czy wpis ma zostać zatrzymany, czy opublikowany.".into(),
            ));
        }
    };
    let note = input.note.split_whitespace().collect::<Vec<_>>().join(" ");
    if note.is_empty() || note.chars().count() > MAX_WATCH_NOTE_CHARS {
        return Err(ApiError::BadRequest(format!(
            "Dodaj krótką notatkę dlaczego (1-{MAX_WATCH_NOTE_CHARS} znaków)."
        )));
    }
    let kind = match input.kind.as_deref().map(str::trim) {
        None | Some("spot") => "spot",
        Some("reply") => "reply",
        Some(_) => return Err(ApiError::BadRequest("Nieznany rodzaj wpisu.".into())),
    };
    Ok(ValidCase {
        text,
        expect,
        note,
        kind,
        anonymous: kind == "spot" && input.anonymous.unwrap_or(false),
    })
}

const COLUMNS: &str = "id, text, expect, note, kind, anonymous, revision, created_by, created_at, updated_by, updated_at";

pub(crate) async fn list_watch_cases(db: &PgPool) -> Result<Vec<WatchCase>, ApiError> {
    sqlx::query_as(&format!(
        "SELECT {COLUMNS} FROM moderation_watch_cases ORDER BY created_at DESC, id"
    ))
    .fetch_all(db)
    .await
    .map_err(ApiError::internal)
}

fn text_digest(text: &str) -> String {
    hex::encode(Sha256::digest(text.as_bytes()))[..16].to_owned()
}

pub(crate) async fn create_watch_case(
    db: &PgPool,
    actor: &str,
    input: WatchCaseInput,
) -> Result<WatchCase, ApiError> {
    let case = validate(input)?;
    let mut transaction = db.begin().await.map_err(ApiError::internal)?;
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM moderation_watch_cases")
        .fetch_one(&mut *transaction)
        .await
        .map_err(ApiError::internal)?;
    if count >= MAX_WATCH_CASES {
        return Err(ApiError::BadRequest(format!(
            "Najwyżej {MAX_WATCH_CASES} przypadków. Usuń stare albo przenieś je do repozytorium."
        )));
    }
    let id = Uuid::new_v4().simple().to_string()[..12].to_owned();
    let created: WatchCase = sqlx::query_as(&format!(
        "INSERT INTO moderation_watch_cases
            (id, text, expect, note, kind, anonymous, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
         RETURNING {COLUMNS}"
    ))
    .bind(&id)
    .bind(&case.text)
    .bind(case.expect)
    .bind(&case.note)
    .bind(case.kind)
    .bind(case.anonymous)
    .bind(actor)
    .fetch_one(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    let details = serde_json::json!({
        "expect": case.expect,
        "kind": case.kind,
        "anonymous": case.anonymous,
        "textDigest": text_digest(&case.text),
    });
    record_lab_audit(
        &mut *transaction,
        actor,
        "watch_case_create",
        Some(&id),
        details,
    )
    .await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    Ok(created)
}

pub(crate) async fn update_watch_case(
    db: &PgPool,
    actor: &str,
    id: &str,
    input: WatchCaseInput,
) -> Result<WatchCase, ApiError> {
    let case = validate(input)?;
    let mut transaction = db.begin().await.map_err(ApiError::internal)?;
    let before: Option<WatchCase> = sqlx::query_as(&format!(
        "SELECT {COLUMNS} FROM moderation_watch_cases WHERE id = $1 FOR UPDATE"
    ))
    .bind(id)
    .fetch_optional(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    let before = before.ok_or_else(|| ApiError::NotFound("Nie ma takiego przypadku.".into()))?;
    let updated: WatchCase = sqlx::query_as(&format!(
        "UPDATE moderation_watch_cases
         SET text = $2, expect = $3, note = $4, kind = $5, anonymous = $6,
             revision = revision + 1, updated_by = $7, updated_at = NOW()
         WHERE id = $1
         RETURNING {COLUMNS}"
    ))
    .bind(id)
    .bind(&case.text)
    .bind(case.expect)
    .bind(&case.note)
    .bind(case.kind)
    .bind(case.anonymous)
    .bind(actor)
    .fetch_one(&mut *transaction)
    .await
    .map_err(ApiError::internal)?;
    let changed: Vec<&str> = [
        ("text", before.text != updated.text),
        ("expect", before.expect != updated.expect),
        ("note", before.note != updated.note),
        ("kind", before.kind != updated.kind),
        ("anonymous", before.anonymous != updated.anonymous),
    ]
    .into_iter()
    .filter_map(|(name, differs)| differs.then_some(name))
    .collect();
    let details = serde_json::json!({
        "changed": changed,
        "revision": updated.revision,
        "expect": {"from": before.expect, "to": updated.expect},
        "textDigest": {"from": text_digest(&before.text), "to": text_digest(&updated.text)},
    });
    record_lab_audit(
        &mut *transaction,
        actor,
        "watch_case_update",
        Some(id),
        details,
    )
    .await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    Ok(updated)
}

pub(crate) async fn delete_watch_case(db: &PgPool, actor: &str, id: &str) -> Result<(), ApiError> {
    let mut transaction = db.begin().await.map_err(ApiError::internal)?;
    let deleted: Option<(String, String)> =
        sqlx::query_as("DELETE FROM moderation_watch_cases WHERE id = $1 RETURNING expect, text")
            .bind(id)
            .fetch_optional(&mut *transaction)
            .await
            .map_err(ApiError::internal)?;
    let (expect, text) =
        deleted.ok_or_else(|| ApiError::NotFound("Nie ma takiego przypadku.".into()))?;
    let details = serde_json::json!({"expect": expect, "textDigest": text_digest(&text)});
    record_lab_audit(
        &mut *transaction,
        actor,
        "watch_case_delete",
        Some(id),
        details,
    )
    .await?;
    transaction.commit().await.map_err(ApiError::internal)?;
    Ok(())
}

/// The watch cases in the fixture format of `tests/fixtures/moderation_legal_eval`,
/// one JSON object per line, ready to commit as another file.
pub(crate) fn watch_cases_jsonl(cases: &[WatchCase]) -> String {
    cases
        .iter()
        .map(|case| {
            serde_json::json!({
                "id": format!("watch-{}", case.id),
                "category": "watch",
                "expect": case.expect,
                "text": case.text,
                "note": case.note,
            })
            .to_string()
                + "\n"
        })
        .collect()
}

/// A digest of the cases an eval ran, so a run records which set it used.
pub(crate) fn watch_set_digest(cases: &[WatchCase]) -> String {
    let mut hasher = Sha256::new();
    for case in cases {
        hasher.update(case.id.as_bytes());
        hasher.update(case.revision.to_be_bytes());
    }
    hex::encode(hasher.finalize())[..16].to_owned()
}
