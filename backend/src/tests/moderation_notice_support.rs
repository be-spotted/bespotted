use super::owner_alert_support::*;
use super::*;

pub(super) const CAPTION: &str = "Tajny podpis spotu";
pub(super) const OPERATOR_NOTE: &str = "Notatka operatora o zagrozeniu";

pub(super) async fn seed_fixture(db: &PgPool, anonymous: bool) {
    seed_user_profile(db, "author", "Ala").await;
    sqlx::query(
        "INSERT INTO spots
            (id, latitude, longitude, caption, topics, is_meetup, is_anonymous,
             author_id, author_name, created_at)
         VALUES ('ms1', 52, 21, $1, '', FALSE, $2, 'author', 'Ala', NOW())",
    )
    .bind(CAPTION)
    .bind(anonymous)
    .execute(db)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO replies
            (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES ('mr1', 'ms1', NULL, 'replier', 'Rep', 'Tresc odpowiedzi', NOW()),
                ('mr2', 'ms1', 'mr1', 'kid', 'Kid', 'Dziecko', NOW())",
    )
    .execute(db)
    .await
    .unwrap();
    for (id, kind, target) in [
        ("rep-spot", "spot", "ms1"),
        ("rep-reply", "reply", "mr1"),
        ("rep-spot-2", "spot", "ms1"),
    ] {
        sqlx::query(
            "INSERT INTO reports
                (id, reporter_user_id, target_type, target_id, reason, status, created_at)
             VALUES ($1, $2, $3, $4, $5, 'reviewing', NOW())",
        )
        .bind(id)
        .bind(format!("reporter-{id}"))
        .bind(kind)
        .bind(target)
        .bind(SECRET_REASON)
        .execute(db)
        .await
        .unwrap();
    }
}

pub(super) async fn hide(state: &AppState, report_id: &str) -> Result<Response, ApiError> {
    review_admin_report(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path(report_id.into()),
        Json(ReviewReportInput {
            status: "actioned".into(),
            note: Some(OPERATOR_NOTE.into()),
            action: Some("hide_target".into()),
            notify_author: None,
            rule: Some("spam".into()),
            legal_basis: None,
        }),
    )
    .await
}

pub(super) async fn restore(
    state: &AppState,
    target_type: &str,
    target_id: &str,
) -> Result<Response, ApiError> {
    restore_moderation_target(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Json(RestoreModerationTargetInput {
            target_type: target_type.into(),
            target_id: target_id.into(),
            note: OPERATOR_NOTE.into(),
        }),
    )
    .await
}

pub(super) async fn moderation_users(db: &PgPool, kind: &str) -> Vec<String> {
    alert_users(db, kind).await
}

pub(super) async fn list_with_moderation(state: &AppState, user: &str) -> Vec<NotificationItem> {
    list_notifications(
        State(state.clone()),
        Extension(UserId(user.into())),
        Query(NotificationQuery {
            limit: None,
            unread_only: None,
            include_operator: Some(true),
            include_moderation: Some(true),
            include_account: None,
            include_mentions: None,
            include_replies: None,
            include_likes: None,
            include_event_reminders: None,
        }),
    )
    .await
    .unwrap()
    .0
}

pub(super) async fn seed_case(db: &PgPool, id: &str, actor: &str, status: &str) {
    sqlx::query(
        "INSERT INTO moderation_cases
            (id, actor_user_id, subject_type, field, content, content_hash, source, status)
         VALUES ($1, $2, 'spot', 'caption', 'Zablokowany tekst', $1, 'automatic_block', $3)",
    )
    .bind(id)
    .bind(actor)
    .bind(status)
    .execute(db)
    .await
    .unwrap();
}

pub(super) async fn review_case(
    state: &AppState,
    id: &str,
    status: &str,
) -> Result<Response, ApiError> {
    review_moderation_case(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path(id.into()),
        Json(ReviewModerationCaseInput {
            status: status.into(),
            note: Some(OPERATOR_NOTE.into()),
        }),
    )
    .await
}

pub(super) async fn restrict_for_real(state: &AppState, target: &str) {
    register_authenticated_account(&state.db, target)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO reports
            (id, reporter_user_id, target_type, target_id, reason, status,
             reviewer_user_id, created_at, updated_at)
         VALUES ('restrict-report', 'reporter', 'user', $1, 'reason',
                 'reviewing', 'admin', NOW(), NOW())",
    )
    .bind(target)
    .execute(&state.db)
    .await
    .unwrap();
    let proposal = propose_restriction(
        &state.db,
        "restrict-report",
        "admin",
        "coordinated abuse",
        "first reviewer evidence summary",
        &test_ban_ground(),
    )
    .await
    .unwrap();
    resolve_restriction_proposal(
        &state.db,
        &proposal.id,
        "admin2",
        "independent second reviewer approval",
        true,
    )
    .await
    .unwrap();
}

pub(super) async fn hide_without_notice(
    state: &AppState,
    report_id: &str,
) -> Result<Response, ApiError> {
    review_admin_report(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Path(report_id.into()),
        Json(ReviewReportInput {
            status: "actioned".into(),
            note: Some(OPERATOR_NOTE.into()),
            action: Some("hide_target".into()),
            notify_author: Some(false),
            rule: Some("spam".into()),
            legal_basis: None,
        }),
    )
    .await
}

pub(super) async fn install_failing_notice_trigger(db: &PgPool) {
    sqlx::raw_sql(
        "CREATE FUNCTION fail_moderation_notice() RETURNS trigger LANGUAGE plpgsql AS $$
         BEGIN RAISE EXCEPTION 'notice storage is down'; END; $$;
         CREATE TRIGGER fail_moderation_notice BEFORE INSERT ON notifications
         FOR EACH ROW WHEN (NEW.kind LIKE 'moderation_%')
         EXECUTE FUNCTION fail_moderation_notice();",
    )
    .execute(db)
    .await
    .unwrap();
}
