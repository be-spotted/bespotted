use crate::*;

/// The categories of Terms section 05, plus content that is illegal without
/// breaking a listed rule. The app shows the author the matching text.
pub(crate) const MODERATION_RULES: [&str; 14] = [
    "child_safety",
    "threats_harassment",
    "self_harm_encouragement",
    "sexual_fraud_impersonation",
    "paid_sex",
    "illegal_goods",
    "academic_cheating",
    "gambling",
    "health_misinformation",
    "spam",
    "exposing_people",
    "sensitive_data",
    "rights_infringement",
    "illegal_content",
];
pub(crate) const ILLEGAL_CONTENT_RULE: &str = "illegal_content";
pub(crate) const THREATS_RULE: &str = "threats_harassment";
pub(crate) const SELF_HARM_RULE: &str = "self_harm_encouragement";
pub(crate) const FRAUD_RULE: &str = "sexual_fraud_impersonation";
const MAX_LEGAL_BASIS_CHARS: usize = 300;

/// The ground of a hide that the author's notice states (DSA Art. 17).
#[derive(Debug, Clone)]
pub(crate) struct HideGround {
    pub(crate) rule: String,
    pub(crate) legal_basis: Option<String>,
}

pub(crate) fn normalize_hide_ground(
    rule: Option<String>,
    legal_basis: Option<String>,
) -> Result<HideGround, ApiError> {
    let rule = rule
        .map(|value| value.trim().to_ascii_lowercase())
        .filter(|value| MODERATION_RULES.contains(&value.as_str()))
        .ok_or_else(|| ApiError::BadRequest("Wybierz zasadę, którą narusza treść.".into()))?;
    if rule != ILLEGAL_CONTENT_RULE {
        return Ok(HideGround {
            rule,
            legal_basis: None,
        });
    }
    let legal_basis = legal_basis
        .map(|value| value.trim().to_owned())
        .filter(|value| {
            let length = value.chars().count();
            (3..=MAX_LEGAL_BASIS_CHARS).contains(&length) && !value.chars().any(char::is_control)
        })
        .ok_or_else(|| {
            ApiError::BadRequest(
                "Przy treści nielegalnej podaj podstawę prawną (3-300 znaków, jedna linia).".into(),
            )
        })?;
    Ok(HideGround {
        rule,
        legal_basis: Some(legal_basis),
    })
}
