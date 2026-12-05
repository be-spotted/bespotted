use super::*;
use crate::moderation_lab::{Decision, DryRunInput, dry_run_submission, fixture_cases, lab_state};
use crate::tests::duplicate_submit::{multipart, spot_state};
use crate::tests::moderation_fake::provider_state;

#[test]
fn the_lab_reads_the_eval_test_fixtures() {
    let cases = fixture_cases();
    assert_eq!(cases.len(), 990);
    assert_eq!(
        cases.iter().filter(|case| case.source == "exam").count(),
        390
    );
}

#[test]
fn named_rules_agree_with_the_rule_verdict_on_the_eval_set() {
    for case in fixture_cases() {
        let text = strip_evasion(&case.input.text);
        let text = text.trim();
        let fired = fired_rules(text);
        let expected = if fired
            .iter()
            .any(|(_, verdict)| *verdict == RuleVerdict::Block)
        {
            RuleVerdict::Block
        } else if fired.is_empty() {
            RuleVerdict::Pass
        } else {
            RuleVerdict::Hold
        };
        assert_eq!(evaluate_text_rules(text), expected, "{}", case.id);
    }
}

/// The text check the lab traces is the one `moderate_text` runs for a post.
#[tokio::test]
async fn the_dry_run_decides_every_eval_text_like_moderate_text() {
    let pipeline = fake_pipeline().await;
    let mut state = provider_state();
    wire(&mut state, &pipeline);
    let lab = lab_state(&state);
    for case in fixture_cases() {
        let text = case.input.text.trim();
        let real = moderate_text(&state, text, Some(ModeratedField::Caption)).await;
        let real = match ensure_human_text(text, "Opis spotu") {
            Ok(()) => Decision::of_text(&real),
            Err(error) => Decision::of_error(&error),
        };
        let dry = dry_run_submission(&lab, &case.input, None).await;
        assert_eq!(dry.decision, real, "{}", case.id);
    }
}

fn coarse(decision: Decision) -> Decision {
    match decision {
        Decision::PublishedJudgeLater => Decision::Published,
        other => other,
    }
}

async fn submit(state: &AppState, author: &str, text: &str, anonymous: bool) -> Decision {
    let fields = [
        ("latitude", "51.1079"),
        ("longitude", "17.0385"),
        ("caption", text),
        ("author_name", author),
        ("is_anonymous", if anonymous { "true" } else { "false" }),
    ];
    let result = create_spot(
        State(state.clone()),
        Extension(UserId(author.into())),
        multipart(state, &fields, None).await,
    )
    .await;
    match result {
        Ok((_, Json(spot))) => {
            let alert: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM moderation_cases
                 WHERE target_id = $1 AND source = 'self_harm_alert')",
            )
            .bind(&spot.id)
            .fetch_one(&state.db)
            .await
            .unwrap();
            if alert {
                Decision::PublishedAlert
            } else {
                Decision::Published
            }
        }
        Err(error) => Decision::of_error(&error),
    }
}

/// Every eval text sent as a real post, signed, and every fifth also
/// anonymous, ends the way the lab's dry run says, side effects aside.
#[tokio::test]
#[ignore = "requires TEST_DATABASE_URL PostgreSQL"]
async fn the_dry_run_agrees_with_real_submissions_on_the_eval_set() {
    let pipeline = fake_pipeline().await;
    let mut state = spot_state(&[]).await;
    wire(&mut state, &pipeline);
    let lab = lab_state(&state);
    let mut compared = 0;
    for (index, case) in fixture_cases().into_iter().enumerate() {
        for anonymous in [false, true] {
            if anonymous && index % 5 != 0 {
                continue;
            }
            let author = format!("lab-{index}-{anonymous}");
            seed_user_profile(&state.db, &author, &author).await;
            seed_current_legal_acceptance(&state.db, &author).await;
            let input = DryRunInput {
                anonymous,
                ..DryRunInput::signed_spot(&case.input.text)
            };
            let dry = dry_run_submission(&lab, &input, None).await;
            let real = submit(&state, &author, &case.input.text, anonymous).await;
            assert_eq!(
                coarse(dry.decision),
                real,
                "{} anonymous={anonymous}",
                case.id
            );
            compared += 1;
        }
    }
    assert_eq!(compared, 990 + 198);
    let spots: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM spots")
        .fetch_one(&state.db)
        .await
        .unwrap();
    assert!(spots > 0, "the fake answers must let some posts through");
}
