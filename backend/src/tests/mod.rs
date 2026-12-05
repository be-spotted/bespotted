#![allow(dead_code)]

use super::*;

mod isolated_db;
use isolated_db::setup_isolated_test_db;
use operator_schema::test_ban_ground;
mod test_app_state;
use test_app_state::{test_push_config, test_state};

async fn setup_test_db() -> PgPool {
    let db = setup_isolated_test_db().await;

    sqlx::query(
        "CREATE TABLE user_profiles (
        user_id TEXT PRIMARY KEY,
        handle TEXT,
        display_name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT '',
        bio TEXT NOT NULL,
        avatar_url TEXT,
        cover_url TEXT,
        updated_at TIMESTAMPTZ NOT NULL
    )",
    )
    .execute(&db)
    .await
    .expect("Could not create test table user_profiles");
    sqlx::query(
        "CREATE UNIQUE INDEX idx_user_profiles_handle_unique
         ON user_profiles (lower(handle)) WHERE handle IS NOT NULL",
    )
    .execute(&db)
    .await
    .expect("Could not create test handle index");

    sqlx::query(
        "CREATE TABLE spots (
        id TEXT PRIMARY KEY,
        latitude DOUBLE PRECISION NOT NULL,
        longitude DOUBLE PRECISION NOT NULL,
        caption TEXT NOT NULL,
        topics TEXT NOT NULL,
        is_meetup BOOLEAN NOT NULL,
        meetup_at TEXT,
        image_url TEXT,
        media_kind TEXT,
        media_url TEXT,
        media_mime TEXT,
        is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
        author_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        author_avatar TEXT,
        created_at TIMESTAMPTZ NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL DEFAULT '2099-01-01T00:00:00Z',
        visibility TEXT NOT NULL DEFAULT 'public',
        moderation_hidden_at TIMESTAMPTZ,
        moderation_hidden_by_action_id TEXT,
        submit_fingerprint TEXT,
        CHECK (
            (moderation_hidden_at IS NULL AND moderation_hidden_by_action_id IS NULL)
            OR (moderation_hidden_at IS NOT NULL AND moderation_hidden_by_action_id IS NOT NULL)
        )
    )",
    )
    .execute(&db)
    .await
    .expect("Could not create test table spots");

    sqlx::query(
        "CREATE TABLE spot_topics (
        spot_id TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
        topic TEXT NOT NULL,
        PRIMARY KEY (spot_id, topic)
    )",
    )
    .execute(&db)
    .await
    .expect("Could not create test table spot_topics");

    sqlx::query(
        "CREATE TABLE likes (
        spot_id TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (spot_id, user_id)
    )",
    )
    .execute(&db)
    .await
    .expect("Could not create test table likes");

    sqlx::query(
        "CREATE TABLE spot_saves (
        spot_id TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (spot_id, user_id)
    )",
    )
    .execute(&db)
    .await
    .expect("Could not create test table spot_saves");

    sqlx::query(
        "CREATE TABLE replies (
        id TEXT PRIMARY KEY,
        spot_id TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
        parent_reply_id TEXT REFERENCES replies(id) ON DELETE CASCADE,
        author_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        moderation_hidden_at TIMESTAMPTZ,
        moderation_hidden_by_action_id TEXT,
        CHECK (
            (moderation_hidden_at IS NULL AND moderation_hidden_by_action_id IS NULL)
            OR (moderation_hidden_at IS NOT NULL AND moderation_hidden_by_action_id IS NOT NULL)
        )
    )",
    )
    .execute(&db)
    .await
    .expect("Could not create test table replies");

    sqlx::query(
        "CREATE TABLE reply_likes (
        reply_id TEXT NOT NULL REFERENCES replies(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (reply_id, user_id)
    )",
    )
    .execute(&db)
    .await
    .expect("Could not create test table reply_likes");

    sqlx::query(
        "CREATE TABLE follows (
        follower_id TEXT NOT NULL,
        following_id TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (follower_id, following_id)
    )",
    )
    .execute(&db)
    .await
    .expect("Could not create test table follows");

    sqlx::query(
        "CREATE TABLE blocks (
        blocker_id TEXT NOT NULL,
        blocked_id TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (blocker_id, blocked_id)
    )",
    )
    .execute(&db)
    .await
    .expect("Could not create test table blocks");

    sqlx::query(
        "CREATE TABLE reports (
        id TEXT PRIMARY KEY,
        reporter_user_id TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending'
            CHECK (status IN ('pending', 'reviewing', 'actioned', 'dismissed')),
        reviewer_user_id TEXT,
        reviewed_at TIMESTAMPTZ,
        reviewer_note TEXT CHECK (reviewer_note IS NULL OR char_length(reviewer_note) <= 500),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )",
    )
    .execute(&db)
    .await
    .expect("Could not create test table reports");
    sqlx::query(
        "CREATE UNIQUE INDEX idx_reports_active_reporter_target
         ON reports (reporter_user_id, target_type, target_id)
         WHERE status IN ('pending', 'reviewing')",
    )
    .execute(&db)
    .await
    .expect("Could not create test reports dedupe index");

    sqlx::query(
        "CREATE TABLE moderation_actions (
            id TEXT PRIMARY KEY,
            action_type TEXT NOT NULL CHECK (action_type IN ('hide_target', 'restore_target')),
            target_type TEXT NOT NULL CHECK (target_type IN ('spot', 'reply')),
            target_id TEXT NOT NULL CHECK (char_length(target_id) BETWEEN 1 AND 128),
            report_id TEXT,
            actor_user_id TEXT NOT NULL CHECK (char_length(actor_user_id) BETWEEN 1 AND 128),
            note TEXT NOT NULL CHECK (char_length(note) BETWEEN 1 AND 500),
            related_action_id TEXT REFERENCES moderation_actions(id) ON DELETE RESTRICT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            CONSTRAINT moderation_actions_relationship_valid CHECK (
                (action_type = 'hide_target' AND report_id IS NOT NULL AND related_action_id IS NULL)
                OR (action_type = 'restore_target' AND related_action_id IS NOT NULL)
            )
        )",
    )
    .execute(&db)
    .await
    .expect("Could not create test table moderation_actions");
    sqlx::query(
        "CREATE UNIQUE INDEX idx_moderation_actions_one_restore_per_hide
         ON moderation_actions (related_action_id)
         WHERE action_type = 'restore_target'",
    )
    .execute(&db)
    .await
    .expect("Could not create test moderation restore index");

    sqlx::query(
        "CREATE TABLE notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        actor_id TEXT NOT NULL,
        spot_id TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
        kind TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        read_at TIMESTAMPTZ,
        UNIQUE (user_id, spot_id, kind)
    )",
    )
    .execute(&db)
    .await
    .expect("Could not create test table notifications");

    sqlx::query(
        "CREATE TABLE legal_acceptances (
        user_id TEXT PRIMARY KEY,
        accepted_at TIMESTAMPTZ NOT NULL,
        legal_version TEXT NOT NULL,
        privacy_version TEXT NOT NULL,
        age_confirmed BOOLEAN NOT NULL,
        minimum_age INTEGER NOT NULL DEFAULT 16,
        locale TEXT,
        analytics_consent BOOLEAN,
        updated_at TIMESTAMPTZ NOT NULL
    )",
    )
    .execute(&db)
    .await
    .expect("Could not create test table legal_acceptances");

    ensure_rate_limit_schema(&db)
        .await
        .expect("Could not create rate limit schema");
    operator_schema::create_operator_test_schema(&db).await;
    operator_schema::apply_shared_migrations(&db).await;

    db
}

async fn seed_user_profile(db: &PgPool, user_id: &str, display_name: &str) {
    sqlx::query(
        "INSERT INTO user_profiles (user_id, display_name, bio, avatar_url, updated_at)
         VALUES ($1, $2, $3, NULL, '2026-07-01T00:00:00Z')",
    )
    .bind(user_id)
    .bind(display_name)
    .bind(format!("Bio {display_name}"))
    .execute(db)
    .await
    .expect("Could not seed user profile");
}

async fn seed_current_legal_acceptance(db: &PgPool, user_id: &str) {
    sqlx::query(
        "INSERT INTO legal_acceptances
            (user_id, accepted_at, legal_version, privacy_version, age_confirmed, minimum_age, locale, updated_at)
         VALUES ($1, NOW(), $2, $3, TRUE, $4, 'pl', NOW())
         ON CONFLICT (user_id) DO UPDATE SET
            legal_version = EXCLUDED.legal_version,
            privacy_version = EXCLUDED.privacy_version,
            age_confirmed = TRUE,
            minimum_age = EXCLUDED.minimum_age,
            updated_at = NOW()",
    )
    .bind(user_id)
    .bind(CURRENT_LEGAL_VERSION)
    .bind(CURRENT_PRIVACY_VERSION)
    .bind(CURRENT_MINIMUM_AGE as i32)
    .execute(db)
    .await
    .expect("Could not seed current legal acceptance");
}

mod account;
mod account_deletion_moderation_cases;
mod account_deletion_reports;
mod account_deletion_worker;
mod account_restriction_config;
mod account_restriction_statement;
mod account_restrictions;
mod account_restrictions_consent;
mod account_restrictions_solo;
mod account_restrictions_solo_ban;
mod admin;
mod admin_analytics_content;
mod admin_audience;
mod admin_calendar;
mod admin_reports;
mod anonymous_spot_privacy;
mod auth;
mod body_limits;
mod cache;
mod compression;
mod cors;
mod direct_message_friends;
mod direct_message_reactions;
mod direct_message_records;
mod direct_message_visibility;
mod direct_messages;
mod duplicate_reply_submit;
mod duplicate_spot_submit;
mod duplicate_submit;
mod duplicate_submit_guards;
mod error_contract;
mod event_feed_order;
mod event_reminders;
mod event_start;
mod export;
mod feed_cursors;
mod feed_query;
mod followed_people;
mod friends;
mod friends_privacy;
mod geo;
mod health;
mod hubs;
mod inbox;
mod ip_rate_limit;
mod legal;
mod like_notifications;
mod live_spots;
mod media;
mod media_access;
mod media_lifecycle;
mod media_sweep_guard;
mod media_url_window;
mod media_variant_lifecycle;
mod media_variants;
mod media_worker;
mod metrics;
mod migration_rollback;
mod migrations;
mod moderation;
mod moderation_actions;
mod moderation_case_hide;
mod moderation_child_safety;
mod moderation_concurrency;
mod moderation_corpus;
mod moderation_ensemble_safety;
mod moderation_eval;
mod moderation_fake;
mod moderation_holdout;
mod moderation_judge;
mod moderation_judge_backlog;
mod moderation_judge_hold_review;
mod moderation_judge_holds;
mod moderation_judge_turns;
mod moderation_lab;
mod moderation_media;
mod moderation_media_flow;
mod moderation_media_hardening;
mod moderation_model_alert;
mod moderation_notice_followups;
mod moderation_notice_listing;
mod moderation_notice_push;
mod moderation_notice_support;
mod moderation_notices;
mod moderation_provider;
mod moderation_report_siblings;
mod moderation_restore;
mod moderation_rules;
mod moderation_self_harm_block;
mod moderation_self_harm_cases;
mod moderation_self_harm_words;
mod moderation_text;
mod moderation_threats;
mod moderation_visibility;
mod notifications;
mod official_posts_filter;
mod operator_inbox;
mod operator_schema;
mod owner_alert_catch_up;
mod owner_alert_push;
mod owner_alert_support;
mod owner_alerts;
mod pace;
mod production;
mod profile_handles;
mod profile_search;
mod profile_search_public;
mod profile_validation;
mod profiles;
mod public_profile;
mod public_read;
mod push;
mod push_delivery;
mod push_fake;
mod rate_limit;
mod relations;
mod replies;
mod reply_author_name;
mod reply_blocks;
mod reply_updates;
mod report_notice_outcome;
mod reports;
mod restriction_visibility;
mod restriction_write_guard;
mod runtime_config;
mod saved_order;
mod scheduled_spot_publisher;
mod scheduled_spots;
mod security_review;
mod sign_in_avatar;
mod spot_anonymity;
mod spot_author;
mod spot_cards;
mod spot_cities;
mod spot_city_counts;
mod spot_creation;
mod spot_nearby;
mod spot_points;
mod spot_updates;
mod spot_views;
mod spots;
mod tiles;
mod transport_security;
mod uploads;
