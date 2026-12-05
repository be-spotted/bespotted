use super::*;

pub(super) fn test_ban_ground() -> HideGround {
    HideGround {
        rule: "threats_harassment".into(),
        legal_basis: None,
    }
}

pub(super) async fn create_operator_test_schema(db: &PgPool) {
    sqlx::query(
        "CREATE TABLE moderation_cases (
            id TEXT PRIMARY KEY,
            actor_user_id TEXT NOT NULL,
            subject_type TEXT NOT NULL,
            subject_id TEXT,
            field TEXT,
            content TEXT NOT NULL,
            content_hash TEXT NOT NULL,
            source TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            reviewer_user_id TEXT,
            reviewer_note TEXT,
            reviewed_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )",
    )
    .execute(db)
    .await
    .expect("Could not create test moderation_cases table");
    sqlx::query(
        "CREATE UNIQUE INDEX moderation_cases_active_dedup
         ON moderation_cases (
            actor_user_id, subject_type, COALESCE(subject_id, ''),
            COALESCE(field, ''), content_hash
         ) WHERE status IN ('pending', 'reviewing')",
    )
    .execute(db)
    .await
    .expect("Could not create test moderation case index");
    sqlx::query(
        "CREATE TABLE feedback_items (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            category TEXT NOT NULL,
            message TEXT NOT NULL,
            app_version TEXT,
            status TEXT NOT NULL DEFAULT 'pending',
            reviewer_user_id TEXT,
            reviewer_note TEXT,
            reviewed_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )",
    )
    .execute(db)
    .await
    .expect("Could not create test feedback_items table");
}

/// The production migrations the hand-built test schema shares, in order.
pub(super) async fn apply_shared_migrations(db: &PgPool) {
    for migration in [
        include_str!("../../migrations/20260711030000_account_restrictions.sql"),
        include_str!("../../migrations/20260716010000_account_deletion_outbox.sql"),
        include_str!("../../migrations/20260716020000_solo_account_restriction_restore.sql"),
        include_str!("../../migrations/20261104000000_solo_account_restriction_ban.sql"),
        include_str!("../../migrations/20261103190000_push_subscriptions.sql"),
        include_str!("../../migrations/20261104010000_owner_alerts.sql"),
        include_str!("../../migrations/20261104100000_moderation_notices.sql"),
        include_str!("../../migrations/20261104110000_moderation_notice_followups.sql"),
        include_str!("../../migrations/20261105000000_restricted_accounts_view.sql"),
        include_str!("../../migrations/20261106000000_moderation_held_for_review.sql"),
        include_str!("../../migrations/20261107120000_operator_held_alert.sql"),
        include_str!("../../migrations/20261107140000_self_harm_alert_case.sql"),
        include_str!("../../migrations/20261107180000_model_alert_case.sql"),
        include_str!("../../migrations/20261107200000_crisis_held_case.sql"),
        include_str!("../../migrations/20261108100000_alert_case_target.sql"),
        include_str!("../../migrations/20261108110000_moderation_action_ground.sql"),
        include_str!("../../migrations/20261108120000_report_notice_outcome.sql"),
        include_str!("../../migrations/20261110100000_direct_admin_actions.sql"),
        include_str!("../../migrations/20261110120000_notification_dismissed.sql"),
        include_str!("../../migrations/20261110130000_spam_shadowban.sql"),
        include_str!("../../migrations/20261110140000_content_mentions.sql"),
        include_str!("../../migrations/20261112100000_readable_handles.sql"),
        include_str!("../../migrations/20261112110000_follow_seen_at.sql"),
        include_str!("../../migrations/20261112120000_scheduled_spots.sql"),
        include_str!("../../migrations/20261112130000_sign_in_avatar.sql"),
        include_str!("../../migrations/20261112150500_reply_edited_at.sql"),
        include_str!("../../migrations/20261113100000_moderation_judge_backlog.sql"),
        include_str!("../../migrations/20261113180000_direct_messages.sql"),
        include_str!("../../migrations/20261115143721_friends_list_privacy.sql"),
        include_str!("../../migrations/20261115150700_event_start_time.sql"),
        include_str!("../../migrations/20261115180000_image_dimensions.sql"),
        include_str!("../../migrations/20261115190000_direct_message_reactions.sql"),
        include_str!("../../migrations/20261116100000_account_restriction_statement.sql"),
        include_str!("../../migrations/20261116120000_anonymous_judge_hold.sql"),
        include_str!("../../migrations/20261116140000_saved_event_reminders.sql"),
        include_str!("../../migrations/20261116160000_spot_extra_pictures.sql"),
        include_str!("../../migrations/20261204120000_spot_views.sql"),
    ] {
        sqlx::raw_sql(migration)
            .execute(db)
            .await
            .expect("Could not create test schema from a migration");
    }
}
