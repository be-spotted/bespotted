use crate::moderation_media::{
    DEFAULT_IMAGE_MODERATION_CONCURRENCY, classify_image, image_check_result, with_image_results,
};
use crate::moderation_openai::{IMAGE_SCORE_LIMITS, ImageDecider, ModerationResult, image_verdict};
use crate::*;
use std::collections::VecDeque;
use std::sync::Mutex as StdMutex;

pub(crate) const IMAGE_CHECKS_PER_MINUTE: usize = 20;
const RATE_WINDOW: StdDuration = StdDuration::from_secs(60);
const DECODE_WAIT: StdDuration = StdDuration::from_secs(10);
const IDLE_WAIT: StdDuration = StdDuration::from_secs(15);
const IDLE_POLL: StdDuration = StdDuration::from_millis(50);

/// The image tester's own limits, apart from real uploads: one check at a
/// time, a per-minute cap, and its own decode slot, so it never takes the
/// media processing slot a real video asks for without waiting.
pub(crate) struct ImageLabGate {
    running: tokio::sync::Mutex<()>,
    recent: StdMutex<VecDeque<Instant>>,
    decode: Arc<Semaphore>,
}

impl Default for ImageLabGate {
    fn default() -> Self {
        Self {
            running: tokio::sync::Mutex::new(()),
            recent: StdMutex::new(VecDeque::new()),
            decode: Arc::new(Semaphore::new(1)),
        }
    }
}

impl ImageLabGate {
    fn admit(&self) -> Result<tokio::sync::MutexGuard<'_, ()>, ApiError> {
        let running = self.running.try_lock().map_err(|_| {
            ApiError::TooManyRequests("Trwa inne sprawdzenie zdjęcia. Poczekaj na wynik.".into())
        })?;
        let mut recent = self
            .recent
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let now = Instant::now();
        while recent
            .front()
            .is_some_and(|at| now.duration_since(*at) >= RATE_WINDOW)
        {
            recent.pop_front();
        }
        if recent.len() >= IMAGE_CHECKS_PER_MINUTE {
            return Err(ApiError::TooManyRequests(format!(
                "Najwyżej {IMAGE_CHECKS_PER_MINUTE} sprawdzeń zdjęć na minutę. Spróbuj za chwilę."
            )));
        }
        recent.push_back(now);
        Ok(running)
    }
}

/// The filter has a small concurrency limit shared with real uploads. The lab
/// asks only while no real check holds a slot, so a real upload always finds one.
async fn wait_for_idle_filter(image: &ImageModeration) -> Result<(), ApiError> {
    let deadline = Instant::now() + IDLE_WAIT;
    while image.semaphore.available_permits() < DEFAULT_IMAGE_MODERATION_CONCURRENCY as usize {
        if Instant::now() >= deadline {
            return Err(ApiError::TooManyRequests(
                "Filtr sprawdza teraz prawdziwe zdjęcia. Spróbuj za chwilę.".into(),
            ));
        }
        tokio::time::sleep(IDLE_POLL).await;
    }
    Ok(())
}

pub(crate) struct ImageTrace {
    pub(crate) refusal: Option<ApiError>,
    pub(crate) decoded: Option<(u32, u32, usize, &'static str)>,
    pub(crate) check: Option<ProviderCheck>,
    pub(crate) results: Option<Vec<ModerationResult>>,
    pub(crate) decode_ms: u64,
    pub(crate) filter_ms: u64,
}

/// A real upload's picture path without storing anything: the same decode and
/// re-encode (`process_image_upload_within`), the same filter call
/// (`classify_image`) and the same answer (`image_check_result`). No case, no
/// rate limit row, no file: the bytes live in this call and drop with it.
pub(crate) async fn dry_run_image(
    state: &AppState,
    content_type: String,
    bytes: Vec<u8>,
) -> Result<ImageTrace, ApiError> {
    let image = state.image_moderation.as_ref().ok_or_else(|| {
        ApiError::FeatureDisabled(
            "Filtr zdjęć jest wyłączony na tym serwerze: zdjęcie, które przejdzie walidację, zostałoby opublikowane bez sprawdzenia."
                .into(),
        )
    })?;
    let _running = image.lab.admit()?;
    let started = Instant::now();
    let validated =
        process_image_upload_within(&image.lab.decode, DECODE_WAIT, content_type, bytes).await;
    let decode_ms = elapsed_millis(started);
    let validated = match validated {
        Ok(validated) => validated,
        Err(error) => {
            return Ok(ImageTrace {
                refusal: Some(error),
                decoded: None,
                check: None,
                results: None,
                decode_ms,
                filter_ms: 0,
            });
        }
    };
    let (width, height) = validated.dimensions();
    let decoded = Some((width, height, validated.bytes().len(), validated.mime()));
    wait_for_idle_filter(image).await?;
    let asked = Instant::now();
    let (check, results) = with_image_results(classify_image(state, validated.bytes())).await;
    Ok(ImageTrace {
        refusal: image_check_result(&check).err(),
        decoded,
        check: Some(check),
        results,
        decode_ms,
        filter_ms: elapsed_millis(asked),
    })
}

fn elapsed_millis(started: Instant) -> u64 {
    u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX)
}

/// Every category the provider scored, highest first, with the limit that
/// applies to pictures and whether the provider flagged it.
fn categories_view(results: &[ModerationResult]) -> Vec<Value> {
    let Some(result) = results.first() else {
        return Vec::new();
    };
    let mut names: Vec<&String> = result.category_scores.keys().collect();
    names.sort_by(|a, b| {
        let score = |name: &String| result.category_scores.get(name).copied().unwrap_or(0.0);
        score(b).total_cmp(&score(a)).then_with(|| a.cmp(b))
    });
    names
        .into_iter()
        .map(|name| {
            let score = result.category_scores.get(name).copied().unwrap_or(0.0);
            let limit = IMAGE_SCORE_LIMITS
                .iter()
                .find(|(category, _)| category == name)
                .map(|(_, limit)| *limit);
            serde_json::json!({
                "name": name,
                "score": score,
                "limit": limit,
                "overLimit": limit.is_some_and(|limit| score >= limit),
                "providerFlag": result.categories.get(name).copied().unwrap_or(false),
                "appliesToImage": result
                    .category_applied_input_types
                    .get(name)
                    .map(|types| types.iter().any(|kind| kind == "image")),
            })
        })
        .collect()
}

fn decider_view(decider: Option<ImageDecider>) -> Value {
    match decider {
        Some(ImageDecider::ProviderFlag(categories)) => {
            serde_json::json!({"kind": "provider_flag", "categories": categories})
        }
        Some(ImageDecider::ScoreLimit {
            category,
            score,
            limit,
        }) => serde_json::json!({
            "kind": "score_limit", "category": category, "score": score, "limit": limit,
        }),
        None => Value::Null,
    }
}

pub(crate) async fn image_view(state: &AppState, trace: ImageTrace, total_ms: u64) -> Value {
    let decision = match (&trace.refusal, &trace.check) {
        (None, _) => "published",
        (Some(ApiError::ModerationBlocked(_)), _) => "blocked",
        (Some(_), Some(_)) => "unavailable",
        (Some(_), None) => "invalid",
    };
    let provider_outcome = trace.check.as_ref().map(|check| match check {
        Ok(ModerationDecision::Allowed) => "allowed",
        Ok(ModerationDecision::Blocked(_)) => "flagged",
        Err(failure) => failure.0.label(),
    });
    let decider = trace
        .results
        .as_deref()
        .and_then(|results| image_verdict(results).1);
    let author_answer = match trace.refusal {
        Some(error) => Some(super::trace_view::author_answer(error).await),
        None => None,
    };
    serde_json::json!({
        "decision": decision,
        "authorAnswer": author_answer,
        "providerOutcome": provider_outcome,
        "decidedBy": decider_view(decider),
        "categories": trace.results.as_deref().map(categories_view).unwrap_or_default(),
        "model": state.openai_model,
        "image": trace.decoded.map(|(width, height, bytes, mime)| serde_json::json!({
            "width": width, "height": height, "bytes": bytes, "mime": mime,
        })),
        "millis": {"decode": trace.decode_ms, "filter": trace.filter_ms, "total": total_ms},
    })
}
