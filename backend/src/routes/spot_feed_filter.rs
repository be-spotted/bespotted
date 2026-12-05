use crate::*;

// The feed filters a map can be in. The list and the map's points apply the
// same ones, so both show the same posts.
#[derive(Debug, Default)]
pub(crate) struct SpotFeedFilter {
    pub(crate) following_only: bool,
    pub(crate) hide_official: bool,
    pub(crate) saved_only: bool,
    pub(crate) meetup_only: bool,
    pub(crate) topic: Option<String>,
}

pub(crate) fn normalize_feed_topic(raw: Option<String>) -> Option<String> {
    raw.and_then(|value| {
        let value = value.trim().trim_start_matches('#').to_lowercase();
        (!value.is_empty()).then_some(value)
    })
}

// Who may see which spot: blocks both ways, shadowed and restricted authors,
// hidden posts, expiry and followers-only posts. Every reader of the feed's
// spots builds on this, so none of them can show more than the list.
pub(crate) fn push_feed_visibility(
    qb: &mut QueryBuilder<Postgres>,
    state: &AppState,
    user_id: &str,
    now: DateTime<Utc>,
    include_expired_own: bool,
) {
    // An anonymous post ignores blocks. If a block hid it, blocking someone and
    // checking whether the post vanished would name its author.
    qb.push(" WHERE (s.is_anonymous OR (s.author_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ");
    qb.push_bind(user_id.to_owned());
    qb.push(") AND s.author_id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ");
    qb.push_bind(user_id.to_owned());
    qb.push(")))");
    // The author may still open their own expired spot, which their profile lists.
    let operator = sees_shadowed_content(state, user_id);
    push_profile_visible_spot_filter(qb, user_id, now, include_expired_own, operator);
}

pub(crate) fn push_feed_filter(
    qb: &mut QueryBuilder<Postgres>,
    user_id: &str,
    filter: &SpotFeedFilter,
) {
    if filter.following_only {
        qb.push(" AND NOT s.is_anonymous");
        qb.push(" AND s.author_id IN (SELECT following_id FROM follows WHERE follower_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts) AND following_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts) AND follower_id = ");
        qb.push_bind(user_id.to_owned());
        qb.push(")");
    }
    // An anonymous post stays: hiding it here would tell the viewer who wrote it.
    if filter.hide_official {
        let official: Vec<String> = official_publisher_ids().into_iter().collect();
        if !official.is_empty() {
            qb.push(" AND (s.is_anonymous OR s.author_id <> ALL(");
            qb.push_bind(official);
            qb.push("))");
        }
    }
    if filter.saved_only {
        qb.push(" AND EXISTS (SELECT 1 FROM spot_saves us WHERE us.spot_id = s.id AND us.user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts) AND us.user_id = ");
        qb.push_bind(user_id.to_owned());
        qb.push(")");
    }
    if filter.meetup_only {
        qb.push(" AND s.is_meetup = TRUE");
    }
    if let Some(topic) = &filter.topic {
        qb.push(
            " AND EXISTS (SELECT 1 FROM spot_topics st WHERE st.spot_id = s.id AND st.topic = ",
        );
        qb.push_bind(topic.clone());
        qb.push(")");
    }
}
