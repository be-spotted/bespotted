use super::*;
use crate::routes::admin_stats::{StatsQuery, get_operator_stats};

async fn stats_state() -> AppState {
    let db = setup_test_db().await;
    sqlx::raw_sql(include_str!(
        "../../migrations/20261114110000_first_legal_acceptance.sql"
    ))
    .execute(&db)
    .await
    .unwrap();
    test_state(db)
}

#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_operator_sees_daily_sums_without_the_team() {
    let state = stats_state().await;
    for user in ["ola", "piotr", "admin"] {
        seed_current_legal_acceptance(&state.db, user).await;
    }
    sqlx::raw_sql(
        "INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup,
                            author_id, author_name, created_at)
         VALUES
            ('ola-post', 51.1, 17.0, 'Kawa?', '', FALSE, 'ola', 'Ola', NOW()),
            ('quiet-post', 51.1, 17.0, 'Ktoś?', '', FALSE, 'piotr', 'Piotr', NOW()),
            ('team-post', 51.1, 17.0, 'Wydarzenie', '', FALSE, 'admin', 'Team', NOW());
         INSERT INTO replies (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
         VALUES
            ('answer', 'ola-post', NULL, 'piotr', 'Piotr', 'Ja!', NOW()),
            ('self', 'quiet-post', NULL, 'piotr', 'Piotr', 'Halo?', NOW()),
            ('team-answer', 'quiet-post', NULL, 'admin', 'Team', 'Witaj', NOW());
         INSERT INTO likes (spot_id, user_id, created_at) VALUES ('team-post', 'kasia', NOW());",
    )
    .execute(&state.db)
    .await
    .unwrap();

    let stats = get_operator_stats(
        State(state.clone()),
        Extension(UserId("admin".into())),
        Query(StatsQuery { days: Some(3) }),
    )
    .await
    .unwrap()
    .0;

    assert_eq!(stats.days.len(), 3);
    let today = &stats.days[0];
    assert_eq!(
        today.new_accounts, 2,
        "the team's own account is not a sign-up"
    );
    assert_eq!(today.posts, 2);
    assert_eq!(today.replies, 2);
    assert_eq!(
        today.active_accounts, 3,
        "ola, piotr and kasia, not the team"
    );
    assert_eq!(
        today.posts_answered_in_day, 1,
        "only a reply from someone else outside the team counts"
    );
    assert_eq!(stats.accounts, 2);
    assert_eq!(stats.active_last_7_days, 3);
    assert!(stats.days[1..].iter().all(|day| day.posts == 0));

    let refused = get_operator_stats(
        State(state),
        Extension(UserId("ola".into())),
        Query(StatsQuery { days: None }),
    )
    .await;
    assert!(matches!(refused, Err(ApiError::Forbidden(_))));
}
