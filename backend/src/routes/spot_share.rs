use std::sync::OnceLock;

use crate::*;

const DEFAULT_PUBLIC_WEB_ORIGIN: &str = "https://app.be-spotted.org";
const SHARE_TITLE_MAX_CHARS: usize = 60;
const SHARE_DESCRIPTION_MAX_CHARS: usize = 160;
const GENERIC_TITLE: &str = "Bespotted | Spotkania i ogłoszenia we Wrocławiu";
const GENERIC_DESCRIPTION: &str = "Mapa spotkań i ogłoszeń. Zaczynamy we Wrocławiu.";
const FALLBACK_SPOT_TITLE: &str = "Wpis na Bespotted";

static PUBLIC_WEB_ORIGIN: OnceLock<String> = OnceLock::new();

pub(crate) struct SharePreview {
    pub(crate) title: String,
    pub(crate) description: String,
    pub(crate) url: String,
    pub(crate) og_type: &'static str,
}

pub(crate) async fn get_spot_share_preview(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Response, ApiError> {
    let origin = public_web_origin();
    // Same read as an anonymous visitor of /api/public/spots/{id}. Every spot
    // that read hides gets the one generic page, so this cannot probe for it.
    let preview = match get_public_spot(State(state), Path(id)).await {
        Ok(Json(spot)) => spot_share_preview(origin, &spot.id, &spot.caption),
        Err(ApiError::NotFound(_)) => generic_share_preview(origin),
        Err(error) => return Err(error),
    };
    Ok(share_html_response(render_share_html(origin, &preview)))
}

pub(crate) fn public_web_origin() -> &'static str {
    PUBLIC_WEB_ORIGIN.get_or_init(|| {
        env::var("PUBLIC_WEB_ORIGIN")
            .ok()
            .and_then(|value| normalized_https_origin(&value))
            .unwrap_or_else(|| DEFAULT_PUBLIC_WEB_ORIGIN.to_owned())
    })
}

pub(crate) fn generic_share_preview(origin: &str) -> SharePreview {
    SharePreview {
        title: GENERIC_TITLE.to_owned(),
        description: GENERIC_DESCRIPTION.to_owned(),
        url: format!("{origin}/"),
        og_type: "website",
    }
}

pub(crate) fn spot_share_preview(origin: &str, id: &str, caption: &str) -> SharePreview {
    let normalized = caption.split_whitespace().collect::<Vec<_>>().join(" ");
    let (title, description) = if normalized.is_empty() {
        (
            FALLBACK_SPOT_TITLE.to_owned(),
            GENERIC_DESCRIPTION.to_owned(),
        )
    } else {
        (
            truncate_chars(&normalized, SHARE_TITLE_MAX_CHARS),
            truncate_chars(&normalized, SHARE_DESCRIPTION_MAX_CHARS),
        )
    };
    SharePreview {
        title,
        description,
        url: format!("{origin}/spots/{id}"),
        og_type: "article",
    }
}

pub(crate) fn truncate_chars(value: &str, max_chars: usize) -> String {
    if value.chars().count() <= max_chars {
        return value.to_owned();
    }
    let kept: String = value.chars().take(max_chars.saturating_sub(1)).collect();
    format!("{}…", kept.trim_end())
}

pub(crate) fn escape_html(value: &str) -> String {
    let mut escaped = String::with_capacity(value.len());
    for character in value.chars() {
        match character {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&#39;"),
            _ => escaped.push(character),
        }
    }
    escaped
}

pub(crate) fn render_share_html(origin: &str, preview: &SharePreview) -> String {
    let title = escape_html(&preview.title);
    let description = escape_html(&preview.description);
    let url = escape_html(&preview.url);
    let image = escape_html(&format!("{origin}/share-card.png"));
    let og_type = preview.og_type;
    format!(
        r#"<!doctype html>
<html lang="pl">
<head>
<meta charset="utf-8">
<title>{title}</title>
<meta name="description" content="{description}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="{og_type}">
<meta property="og:site_name" content="Bespotted">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{description}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Bespotted">
<meta property="og:locale" content="pl_PL">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{description}">
<meta name="twitter:image" content="{image}">
</head>
<body>
<p><a href="{url}">Otwórz w Bespotted</a></p>
</body>
</html>
"#
    )
}

fn share_html_response(body: String) -> Response {
    (
        [
            (header::CONTENT_TYPE, "text/html; charset=utf-8"),
            (header::CACHE_CONTROL, "no-store"),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
            (
                header::CONTENT_SECURITY_POLICY,
                "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
            ),
            (header::REFERRER_POLICY, "no-referrer"),
            (header::HeaderName::from_static("x-robots-tag"), "noindex"),
        ],
        body,
    )
        .into_response()
}
