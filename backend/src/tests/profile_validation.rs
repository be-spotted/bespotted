use super::*;

#[test]
fn profile_identity_validation_accepts_safe_values() {
    assert_eq!(
        validate_profile_display_name("  Sąsiadka  ").unwrap(),
        "Sąsiadka"
    );
    assert_eq!(
        validate_external_avatar_url(Some(
            "https://img.clerk.com/eyJ0eXBlIjoicHJveHkifQ?width=100"
        ))
        .unwrap()
        .as_deref(),
        Some("https://img.clerk.com/eyJ0eXBlIjoicHJveHkifQ?width=100")
    );
    assert_eq!(validate_external_avatar_url(None).unwrap(), None);
    assert_eq!(
        validate_profile_handle("  @Sasiadka_7  ").unwrap(),
        "sasiadka_7"
    );
}

#[test]
fn profile_identity_validation_rejects_spoofing_inputs() {
    assert!(validate_profile_display_name("").is_err());
    assert!(validate_profile_display_name("   ").is_err());
    assert!(validate_profile_display_name(&"x".repeat(65)).is_err());
    for handle in ["ab", "7start", "ma-kreske", "u_system", "admin"] {
        assert!(validate_profile_handle(handle).is_err(), "{handle}");
    }

    for avatar in [
        "http://images.example/avatar.png",
        "https://user@images.example/avatar.png",
        "/uploads/avatars/someone-else.png",
        "not-a-url",
        "https://images.example/avatar.png",
        "https://attacker.example/x.jpg",
        "https://img.clerk.com.attacker.example/x.jpg",
        "https://attacker.example/img.clerk.com/x.jpg",
        "https://notimg.clerk.com/x.jpg",
        "https://img.clerk.com:8443/x.jpg",
        "https://img.clerk.com@attacker.example/x.jpg",
        "http://img.clerk.com/x.jpg",
    ] {
        assert!(validate_external_avatar_url(Some(avatar)).is_err());
    }
}

#[test]
fn clerk_avatar_hosts_match_exactly_and_ignore_case() {
    for avatar in [
        "https://img.clerk.com/eyJ0eXBlIjoicHJveHkifQ",
        "https://IMG.CLERK.COM/x.jpg",
        "https://images.clerk.dev/oauth_google/x.jpg",
    ] {
        assert!(
            validate_external_avatar_url(Some(avatar)).is_ok(),
            "{avatar}"
        );
    }
}
