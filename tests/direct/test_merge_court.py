import json
import re

import pytest


CONTRACT = "contracts/MergeCourt.py"
ISSUE_URL = "https://github.com/acme/widgets/issues/41"
ISSUE_URL_2 = "https://github.com/acme/widgets/issues/42"
PR_URL = "https://github.com/acme/widgets/pull/57"
HEAD_SHA = "a" * 40
HEAD_SHA_2 = "c" * 40
REQUEST_REF = "b" * 64


def _github_payloads():
    return {
        "https://api.github.com/repos/acme/widgets/issues/41": {
            "node_id": "I_kwDOExample",
            "title": "Parser crashes on empty records",
            "body": "Return an empty result instead of raising when a record has no fields.",
            "state": "open",
        },
        "https://api.github.com/repos/acme/widgets/issues/41/comments?per_page=100": [
            {
                "user": {"login": "maintainer"},
                "author_association": "OWNER",
                "created_at": "2026-08-30T10:00:00Z",
                "body": "The empty record must return [] and must not throw.",
            }
        ],
        "https://api.github.com/repos/acme/widgets/issues/42": {
            "node_id": "I_kwDOSecond",
            "title": "Document empty-record behavior",
            "body": "Update the parser documentation to describe the empty return value.",
            "state": "open",
        },
        "https://api.github.com/repos/acme/widgets/issues/42/comments?per_page=100": [],
        "https://api.github.com/repos/acme/widgets/pulls/57": {
            "title": "Handle empty records in the parser",
            "body": "Adds a guard and regression coverage.",
            "state": "open",
            "merged": False,
            "draft": False,
            "additions": 28,
            "deletions": 3,
            "changed_files": 2,
            "user": {"login": "octavia"},
            "head": {"sha": HEAD_SHA},
        },
        "https://api.github.com/repos/acme/widgets/pulls/57/files?per_page=100": [
            {
                "filename": "src/parser.ts",
                "status": "modified",
                "additions": 8,
                "deletions": 3,
                "patch": "@@ guard empty fields before parsing",
            },
            {
                "filename": "test/parser.test.ts",
                "status": "modified",
                "additions": 20,
                "deletions": 0,
                "patch": "@@ verifies empty records return an empty result",
            },
        ],
        "https://api.github.com/repos/acme/widgets/pulls/57/commits?per_page=100": [
            {
                "sha": HEAD_SHA,
                "author": {"login": "octavia"},
                "commit": {
                    "message": "Handle empty parser records",
                    "verification": {"verified": True},
                },
            }
        ],
        "https://api.github.com/repos/acme/widgets/issues/57/comments?per_page=100": [
            {
                "user": {"login": "maintainer"},
                "body": "Thanks. The regression test catches the original crash.",
            }
        ],
        "https://api.github.com/repos/acme/widgets/pulls/57/reviews?per_page=100": [
            {
                "user": {"login": "reviewer"},
                "state": "APPROVED",
                "body": "Small and focused.",
            }
        ],
        f"https://api.github.com/repos/acme/widgets/commits/{HEAD_SHA}/check-runs?per_page=100": {
            "check_runs": [
                {
                    "name": "test",
                    "status": "completed",
                    "conclusion": "success",
                }
            ]
        },
        "https://api.github.com/search/issues?q=repo%3Aacme%2Fwidgets+is%3Apr+author%3Aoctavia+is%3Amerged&per_page=20": {
            "items": [
                {
                    "title": "Fix token scanning",
                    "html_url": "https://github.com/acme/widgets/pull/18",
                    "state": "closed",
                }
            ]
        },
        "https://api.github.com/search/issues?q=is%3Apr+parser+crashes+empty+records&per_page=10": {
            "items": []
        },
        "https://api.github.com/search/issues?q=repo%3Aacme%2Fwidgets+is%3Apr+parser+crashes+empty+records&per_page=10": {
            "items": [
                {
                    "title": "Handle empty parser records",
                    "html_url": "https://github.com/acme/widgets/pull/57",
                    "state": "open",
                    "body": "Current pull request",
                },
                {
                    "title": "Earlier empty parser fix",
                    "html_url": "https://github.com/acme/widgets/pull/18",
                    "state": "closed",
                    "body": "Materially similar work.",
                },
            ]
        },
    }


def _mock_github(direct_vm):
    for url, payload in _github_payloads().items():
        direct_vm.mock_web(
            "^" + re.escape(url) + "$",
            {"status": 200, "body": json.dumps(payload)},
        )


def _verdict(verdict="FULL", payout_bps=10000, **overrides):
    base = {
        "verdict": verdict,
        "payout_bps": payout_bps,
        "confidence": 91,
        "issue_fit": 96,
        "code_quality": 88,
        "tests": 92,
        "originality": 84,
        "engagement": 86,
        "reason_code": "RESOLVES_ISSUE",
        "duplicate_of": "",
        "summary": "The patch addresses the reported crash and adds focused regression coverage.",
        "findings": [
            "The guard matches the issue scope.",
            "The new test reproduces the reported failure.",
        ],
    }
    base.update(overrides)
    return json.dumps(base)


def _check_issue(issue_url, verdict="FULL", **overrides):
    base = {
        "issue_url": issue_url,
        "verdict": verdict,
        "confidence": 90,
        "issue_fit": 92,
        "code_quality": 88,
        "tests": 86,
        "originality": 84,
        "engagement": 82,
        "reason_code": "RESOLVES_ISSUE",
        "duplicate_of": "",
        "summary": "The pull request resolves this linked issue and covers the reported behavior.",
        "findings": ["The changed code matches the issue requirements."],
    }
    base.update(overrides)
    return base


def _check_review(*issues):
    return json.dumps(
        {
            "summary": "The pull request resolves every linked issue.",
            "findings": ["The patch is focused and includes regression coverage."],
            "issues": list(issues),
        }
    )


@pytest.fixture()
def court(direct_vm, direct_deploy, direct_owner):
    direct_vm.sender = direct_owner
    return direct_deploy(CONTRACT)


def _file(direct_vm, court, sender, ref=REQUEST_REF):
    direct_vm.sender = sender
    direct_vm.value = 0
    court.file_case(ref, ISSUE_URL, PR_URL, "standard", 2500)


def _file_review(
    direct_vm,
    court,
    sender,
    ref=REQUEST_REF,
    head_sha=HEAD_SHA,
    issue_urls=(ISSUE_URL,),
):
    direct_vm.sender = sender
    direct_vm.value = 0
    court.file_review(ref, PR_URL, head_sha, json.dumps(list(issue_urls)))


def test_initial_state_and_all_views(court):
    assert court.get_case_count() == 0
    assert court.get_case(1) == {"exists": False}
    assert court.get_cases(0, 20) == []
    assert court.get_pr_case(PR_URL) == 0
    assert court.get_pr_case("not a url") == 0
    assert court.get_contributor_reputation("octavia")["exists"] is False
    assert court.get_review_count() == 0
    assert court.get_review(1) == {"exists": False}
    assert court.get_reviews(0, 20) == []
    assert court.get_review_by_head(PR_URL, HEAD_SHA) == {"exists": False}
    assert court.get_pr_reviews(PR_URL, 0, 20) == []


def test_owner_can_configure_and_other_accounts_cannot(
    court, direct_vm, direct_owner, direct_alice, direct_bob
):
    direct_vm.sender = direct_owner
    court.set_config(direct_alice, direct_bob, 25, 600)
    assert court.relayer == direct_alice
    assert court.treasury == direct_bob
    assert court.filing_bond == 25
    assert court.appeal_window == 600

    direct_vm.sender = direct_alice
    with direct_vm.expect_revert("only the owner"):
        court.set_config(direct_alice, direct_bob, 0, 600)

    direct_vm.sender = direct_owner
    with direct_vm.expect_revert("appeal window"):
        court.set_config(direct_alice, direct_bob, 0, 60)


@pytest.mark.parametrize(
    ("issue_url", "pr_url", "tier", "amount", "message"),
    [
        ("http://github.com/acme/widgets/issues/41", PR_URL, "STANDARD", 1, "issue"),
        (ISSUE_URL, "https://github.com/acme/widgets/issues/57", "STANDARD", 1, "pull request"),
        (
            ISSUE_URL,
            "https://github.com/acme/other/pull/57",
            "STANDARD",
            1,
            "share a repository",
        ),
        (ISSUE_URL, PR_URL, "GIANT", 1, "tier"),
        (ISSUE_URL, PR_URL, "STANDARD", 0, "positive"),
    ],
)
def test_file_case_validates_inputs(
    court,
    direct_vm,
    direct_owner,
    issue_url,
    pr_url,
    tier,
    amount,
    message,
):
    direct_vm.sender = direct_owner
    with direct_vm.expect_revert(message):
        court.file_case(REQUEST_REF, issue_url, pr_url, tier, amount)


def test_file_case_requires_relayer_and_unique_reference_shape(
    court, direct_vm, direct_owner, direct_alice
):
    direct_vm.sender = direct_alice
    with direct_vm.expect_revert("relayer"):
        court.file_case(REQUEST_REF, ISSUE_URL, PR_URL, "STANDARD", 2500)

    direct_vm.sender = direct_owner
    with direct_vm.expect_revert("reference"):
        court.file_case("plain user id", ISSUE_URL, PR_URL, "STANDARD", 2500)


def test_file_case_indexes_and_duplicate_protection(
    court, direct_vm, direct_owner
):
    _file(direct_vm, court, direct_owner)
    saved = court.get_case(1)
    assert saved["exists"] is True
    assert saved["repo"] == "acme/widgets"
    assert saved["bounty_tier"] == "STANDARD"
    assert saved["bounty_amount"] == 2500
    assert saved["status"] == "filed"
    assert court.get_case_count() == 1
    assert court.get_pr_case(PR_URL + "/") == 1
    assert [item["case_id"] for item in court.get_cases(0, 50)] == [1]

    with direct_vm.expect_revert("already has a court case"):
        court.file_case("c" * 64, ISSUE_URL, PR_URL, "STANDARD", 2500)


def test_filing_bond_is_enforced(court, direct_vm, direct_owner, direct_alice):
    direct_vm.sender = direct_owner
    court.set_config(direct_alice, direct_alice, 50, 600)
    direct_vm.sender = direct_alice
    direct_vm.value = 49
    with direct_vm.expect_revert("bond"):
        court.file_case(REQUEST_REF, ISSUE_URL, PR_URL, "STANDARD", 2500)

    direct_vm.value = 50
    court.file_case(REQUEST_REF, ISSUE_URL, PR_URL, "STANDARD", 2500)
    assert court.get_case(1)["status"] == "filed"


def test_cancel_case_releases_pr_and_cannot_cancel_twice(
    court, direct_vm, direct_owner
):
    _file(direct_vm, court, direct_owner)
    court.cancel_case(1)
    assert court.get_case(1)["status"] == "cancelled"
    assert court.get_pr_case(PR_URL) == 0
    with direct_vm.expect_revert("unreviewed"):
        court.cancel_case(1)


def test_adjudicate_full_payout_updates_case_and_reputation(
    court, direct_vm, direct_owner
):
    _file(direct_vm, court, direct_owner)
    _mock_github(direct_vm)
    direct_vm.mock_llm(r".*reviewing an open source bounty.*", _verdict())
    direct_vm.warp("2026-08-30T12:00:00Z")
    court.adjudicate(1)

    saved = court.get_case(1)
    assert saved["status"] == "ruled"
    assert saved["verdict"] == "FULL"
    assert saved["payout_bps"] == 10000
    assert saved["contributor"] == "octavia"
    assert saved["reason_code"] == "RESOLVES_ISSUE"
    assert saved["evidence"]["ci_status"] == "passing"
    assert len(saved["evidence_digest"]) == 64
    assert saved["appeal_deadline"] - saved["ruled_at"] == 86400

    reputation = court.get_contributor_reputation("OCTAVIA")
    assert reputation["reviewed"] == 1
    assert reputation["full"] == 1
    assert reputation["quality_score"] == 89

    direct_vm.mock_llm(
        r".*Proposed normalized ruling.*",
        json.dumps({"approve": True}),
    )
    assert direct_vm.run_validator() is True
    with direct_vm.expect_revert("awaiting a verdict"):
        court.adjudicate(1)


@pytest.mark.parametrize(
    ("response", "expected_verdict", "expected_payout", "reason"),
    [
        (
            _verdict(
                "PARTIAL",
                6300,
                reason_code="PARTIAL_FIX",
                summary="The guard helps, but edge coverage remains incomplete.",
            ),
            "PARTIAL",
            7500,
            "PARTIAL_FIX",
        ),
        (
            _verdict(
                "REJECT",
                9000,
                reason_code="DOES_NOT_RESOLVE",
                summary="The patch changes formatting but leaves the crash path intact.",
            ),
            "REJECT",
            0,
            "DOES_NOT_RESOLVE",
        ),
        (
            _verdict(
                "DUPLICATE",
                10000,
                reason_code="DUPLICATE_WORK",
                duplicate_of="https://github.com/another/project/pull/9",
                summary="The same fix was already submitted with materially identical code.",
            ),
            "DUPLICATE",
            0,
            "DUPLICATE_WORK",
        ),
    ],
)
def test_adjudicate_normalizes_every_non_full_verdict(
    court,
    direct_vm,
    direct_owner,
    response,
    expected_verdict,
    expected_payout,
    reason,
):
    _file(direct_vm, court, direct_owner)
    _mock_github(direct_vm)
    direct_vm.mock_llm(r".*reviewing an open source bounty.*", response)
    court.adjudicate(1)
    saved = court.get_case(1)
    assert saved["verdict"] == expected_verdict
    assert saved["payout_bps"] == expected_payout
    assert saved["reason_code"] == reason
    reputation = court.get_contributor_reputation("octavia")
    assert reputation[expected_verdict.lower() if expected_verdict != "REJECT" else "rejected"] == 1


def test_validator_rejects_a_different_verdict(
    court, direct_vm, direct_owner
):
    _file(direct_vm, court, direct_owner)
    _mock_github(direct_vm)
    direct_vm.mock_llm(r".*reviewing an open source bounty.*", _verdict())
    court.adjudicate(1)

    direct_vm.clear_mocks()
    _mock_github(direct_vm)
    direct_vm.mock_llm(
        r".*reviewing an open source bounty.*",
        _verdict(
            "REJECT",
            0,
            reason_code="DOES_NOT_RESOLVE",
            summary="The patch does not resolve the issue.",
        ),
    )
    assert direct_vm.run_validator() is False


def test_github_failures_do_not_create_a_verdict(
    court, direct_vm, direct_owner
):
    _file(direct_vm, court, direct_owner)
    direct_vm.mock_web(
        r"https://api\.github\.com/repos/acme/widgets/issues/41",
        {"status": 404, "body": "{}"},
    )
    with direct_vm.expect_revert("not found"):
        court.adjudicate(1)
    assert court.get_case(1)["status"] == "filed"


def test_file_review_validates_operator_reference_head_and_issue_list(
    court, direct_vm, direct_owner, direct_alice
):
    direct_vm.sender = direct_alice
    with direct_vm.expect_revert("relayer"):
        _file_review(direct_vm, court, direct_alice)

    direct_vm.sender = direct_owner
    with direct_vm.expect_revert("reference"):
        court.file_review("not-a-reference", PR_URL, HEAD_SHA, json.dumps([ISSUE_URL]))

    with direct_vm.expect_revert("head"):
        court.file_review(REQUEST_REF, PR_URL, "short", json.dumps([ISSUE_URL]))

    with direct_vm.expect_revert("invalid"):
        court.file_review(REQUEST_REF, PR_URL, HEAD_SHA, "not json")

    with direct_vm.expect_revert("at least one"):
        court.file_review(REQUEST_REF, PR_URL, HEAD_SHA, json.dumps([]))

    with direct_vm.expect_revert("at most ten"):
        court.file_review(
            REQUEST_REF,
            PR_URL,
            HEAD_SHA,
            json.dumps(
                ["https://github.com/acme/widgets/issues/" + str(number) for number in range(1, 12)]
            ),
        )

    with direct_vm.expect_revert("share"):
        court.file_review(
            REQUEST_REF,
            PR_URL,
            HEAD_SHA,
            json.dumps(["https://github.com/acme/other/issues/42"]),
        )


def test_file_review_is_unique_by_request_and_pr_head(
    court, direct_vm, direct_owner
):
    _file_review(direct_vm, court, direct_owner)
    assert court.get_review_count() == 1
    assert court.get_review_by_head(PR_URL, HEAD_SHA)["status"] == "filed"
    assert court.get_pr_reviews(PR_URL, 0, 20)[0]["head_sha"] == HEAD_SHA

    with direct_vm.expect_revert("head already has a review"):
        _file_review(direct_vm, court, direct_owner, ref="d" * 64)

    with direct_vm.expect_revert("reference is already used"):
        _file_review(
            direct_vm,
            court,
            direct_owner,
            head_sha=HEAD_SHA_2,
        )

    _file_review(
        direct_vm,
        court,
        direct_owner,
        ref="e" * 64,
        head_sha=HEAD_SHA_2,
    )
    reviews = court.get_pr_reviews(PR_URL, 0, 20)
    assert [item["head_sha"] for item in reviews] == [HEAD_SHA_2, HEAD_SHA]
    assert court.get_review_by_head(PR_URL, HEAD_SHA_2)["review_id"] == 2

    _file_review(
        direct_vm,
        court,
        direct_owner,
        ref="g" * 64,
        head_sha=HEAD_SHA_2,
        issue_urls=(ISSUE_URL_2,),
    )
    assert court.get_review_count() == 3
    assert court.get_review_by_head(PR_URL, HEAD_SHA_2)["review_id"] == 3


def test_adjudicate_review_passes_only_when_every_issue_is_full(
    court, direct_vm, direct_owner
):
    _file_review(
        direct_vm,
        court,
        direct_owner,
        issue_urls=(ISSUE_URL, ISSUE_URL_2),
    )
    _mock_github(direct_vm)
    direct_vm.mock_llm(
        r".*issue-resolution check.*",
        _check_review(_check_issue(ISSUE_URL), _check_issue(ISSUE_URL_2)),
    )
    direct_vm.warp("2026-08-30T12:00:00Z")
    court.adjudicate_review(1)

    saved = court.get_review(1)
    assert saved["status"] == "ruled"
    assert saved["passed"] is True
    assert saved["contributor"] == "octavia"
    assert saved["issue_urls"] == [ISSUE_URL, ISSUE_URL_2]
    assert [item["verdict"] for item in saved["issues"]] == ["FULL", "FULL"]
    assert saved["evidence"]["issue_node_ids"] == ["I_kwDOExample", "I_kwDOSecond"]
    assert saved["evidence"]["ci_status"] == "passing"
    assert len(saved["evidence_digest"]) == 64
    assert court.get_contributor_reputation("octavia")["exists"] is False

    direct_vm.mock_llm(
        r".*Proposed normalized result.*",
        json.dumps({"approve": True}),
    )
    assert direct_vm.run_validator() is True
    with direct_vm.expect_revert("awaiting a verdict"):
        court.adjudicate_review(1)


def test_adjudicate_review_fails_when_any_issue_is_not_full(
    court, direct_vm, direct_owner
):
    _file_review(
        direct_vm,
        court,
        direct_owner,
        issue_urls=(ISSUE_URL, ISSUE_URL_2),
    )
    _mock_github(direct_vm)
    direct_vm.mock_llm(
        r".*issue-resolution check.*",
        _check_review(
            _check_issue(ISSUE_URL),
            _check_issue(
                ISSUE_URL_2,
                "REJECT",
                reason_code="DOES_NOT_RESOLVE",
                summary="The documentation change is unrelated to the requested behavior.",
            ),
        ),
    )
    court.adjudicate_review(1)
    saved = court.get_review(1)
    assert saved["passed"] is False
    assert saved["issues"][0]["verdict"] == "FULL"
    assert saved["issues"][1]["verdict"] == "REJECT"
    assert saved["issues"][1]["reason_code"] == "DOES_NOT_RESOLVE"


def test_adjudicate_review_rejects_stale_heads_and_closed_issues(
    court, direct_vm, direct_owner
):
    _file_review(
        direct_vm,
        court,
        direct_owner,
        head_sha=HEAD_SHA_2,
    )
    _mock_github(direct_vm)
    with direct_vm.expect_revert("head has changed"):
        court.adjudicate_review(1)
    assert court.get_review(1)["status"] == "filed"

    _file_review(
        direct_vm,
        court,
        direct_owner,
        ref="f" * 64,
        head_sha=HEAD_SHA,
    )
    direct_vm.clear_mocks()
    _mock_github(direct_vm)
    direct_vm.mock_web(
        "^https://api\\.github\\.com/repos/acme/widgets/issues/41$",
        {
            "status": 200,
            "body": json.dumps(
                {
                    "node_id": "I_kwDOExample",
                    "title": "Parser crashes on empty records",
                    "body": "Closed issue",
                    "state": "closed",
                }
            ),
        },
    )
    with direct_vm.expect_revert("not open"):
        court.adjudicate_review(2)
    assert court.get_review(2)["status"] == "filed"


def test_check_review_validator_rejects_a_different_result(
    court, direct_vm, direct_owner
):
    _file_review(direct_vm, court, direct_owner)
    _mock_github(direct_vm)
    direct_vm.mock_llm(
        r".*issue-resolution check.*",
        _check_review(_check_issue(ISSUE_URL)),
    )
    court.adjudicate_review(1)

    direct_vm.clear_mocks()
    _mock_github(direct_vm)
    direct_vm.mock_llm(
        r".*issue-resolution check.*",
        _check_review(
            _check_issue(
                ISSUE_URL,
                "REJECT",
                reason_code="DOES_NOT_RESOLVE",
            )
        ),
    )
    assert direct_vm.run_validator() is False
