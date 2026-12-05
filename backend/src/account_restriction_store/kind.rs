use crate::*;

/// A ban, or a shadowban: the account keeps working, nobody else sees its
/// spots and replies, and it is not told. DSA article 17(1) waives the
/// statement of reasons only for deceptive high-volume commercial content, so
/// a shadowban always has the reason `spam`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum RestrictionKind {
    Ban,
    Shadow,
}

pub(crate) const SHADOWBAN_REASON: &str = "spam";

impl RestrictionKind {
    pub(crate) fn as_str(self) -> &'static str {
        match self {
            Self::Ban => "ban",
            Self::Shadow => "shadow",
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct RestrictionDecision<'a> {
    pub(crate) kind: RestrictionKind,
    pub(crate) reason: &'a str,
    pub(crate) note: &'a str,
    pub(crate) ground: &'a HideGround,
}

pub(crate) fn parse_restriction_kind(
    kind: Option<&str>,
    reason: &str,
) -> Result<RestrictionKind, ApiError> {
    match kind.map(str::trim) {
        None | Some("ban") => Ok(RestrictionKind::Ban),
        Some("shadow") if reason == SHADOWBAN_REASON => Ok(RestrictionKind::Shadow),
        Some("shadow") => Err(ApiError::BadRequest(
            "Shadowban jest tylko dla spamu: powód musi brzmieć \"spam\".".into(),
        )),
        Some(_) => Err(ApiError::BadRequest(
            "Nieznany rodzaj ograniczenia konta.".into(),
        )),
    }
}

/// A ban states one rule of the Terms, like a content hide. A shadowban is
/// always spam, so a client that does not send a rule still works for it.
pub(crate) fn parse_restriction_ground(
    kind: RestrictionKind,
    rule: Option<String>,
    legal_basis: Option<String>,
) -> Result<HideGround, ApiError> {
    if kind == RestrictionKind::Shadow {
        return normalize_hide_ground(rule.or(Some(SHADOWBAN_REASON.into())), None)
            .ok()
            .filter(|ground| ground.rule == SHADOWBAN_REASON)
            .ok_or_else(|| ApiError::BadRequest("Shadowban jest tylko dla spamu.".into()));
    }
    normalize_hide_ground(rule, legal_basis)
}

pub(crate) fn ensure_target_is_not_admin(
    admin_user_ids: &HashSet<String>,
    target_user_id: &str,
) -> Result<(), ApiError> {
    if admin_user_ids.contains(target_user_id) {
        Err(ApiError::Conflict(
            "Nie można zbanować konta administratora.".into(),
        ))
    } else {
        Ok(())
    }
}
