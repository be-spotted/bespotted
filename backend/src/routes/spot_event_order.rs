//! The order of the Events feed: coming events soonest first, then the ones
//! under way, latest start first, then events without a known start, newest
//! first. The apps sort a loaded list the same way (orderEvents in
//! src/features/map/feed/feedHubs.ts), so a later page only adds to the end.
use crate::*;

const START: &str = "bespotted_event_start({a}.is_meetup, {a}.meetup_starts_at, {a}.meetup_at)";

// Three sort columns per spot: group, key and id. Compared as one row, the
// cursor is simply "after this spot".
fn push_event_rank(qb: &mut QueryBuilder<Postgres>, alias: &str, now: DateTime<Utc>) {
    let start = START.replace("{a}", alias);
    qb.push(format!("CASE WHEN {start} > "));
    qb.push_bind(now);
    qb.push(format!(
        " THEN 0 WHEN {start} IS NOT NULL THEN 1 ELSE 2 END, CASE WHEN {start} > "
    ));
    qb.push_bind(now);
    qb.push(format!(
        " THEN EXTRACT(EPOCH FROM {start}) WHEN {start} IS NOT NULL THEN -EXTRACT(EPOCH FROM {start}) \
         ELSE -EXTRACT(EPOCH FROM {alias}.created_at) END, {alias}.id"
    ));
}

/// Keeps the spots after the one the client last saw. A cursor spot that is
/// gone ends the list, as the rising feed's does.
pub(crate) fn push_event_cursor(
    qb: &mut QueryBuilder<Postgres>,
    cursor_id: &str,
    now: DateTime<Utc>,
) {
    qb.push(" AND (");
    push_event_rank(qb, "s", now);
    qb.push(") > (SELECT ");
    push_event_rank(qb, "c", now);
    qb.push(" FROM spots c WHERE c.id = ");
    qb.push_bind(cursor_id.to_owned());
    qb.push(")");
}

pub(crate) fn push_event_order(qb: &mut QueryBuilder<Postgres>, now: DateTime<Utc>) {
    qb.push(" ORDER BY ");
    push_event_rank(qb, "s", now);
    qb.push(" LIMIT ");
}
