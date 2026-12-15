import json
import time
from datetime import datetime

import jwt
import pytest

import app as app_module
from app import create_app


@pytest.fixture()
def client(tmp_path):
    return create_app({"PROGRESS_PATH": tmp_path / "progress.json", "TESTING": True}).test_client()


def test_health_and_locations(client):
    assert client.get("/health").get_json() == {"status": "ok"}
    response = client.get("/locations")
    assert response.status_code == 200
    locations = response.get_json()["locations"]
    assert len(locations) == 9
    assert {location["id"] for location in locations} == {
        "union-square",
        "victory-square",
        "maria-square",
        "liberty-square",
        "mocioni-square",
        "traian-bridge",
        "neptun-baths",
        "martirs-way",
        "heroes-cemetery",
    }
    assert min(location["latitude"] for location in locations) < 45.74
    assert max(location["latitude"] for location in locations) > 45.76
    assert max(location["longitude"] for location in locations) > 21.24
    question_counts = {
        location_id: client.get(f"/locations/{location_id}/challenges").get_json()["total"]
        for location_id in {location["id"] for location in locations}
    }
    assert all(count >= 2 for count in question_counts.values())
    assert all(
        question_counts[location_id] >= 3
        for location_id in [
            "maria-square",
            "traian-bridge",
            "neptun-baths",
            "martirs-way",
            "heroes-cemetery",
        ]
    )
    assert len(set(question_counts.values())) > 1


def test_citywide_revolution_story_connects_the_new_landmarks(client):
    headers = {"Accept-Language": "ro"}
    locations = {
        location["id"]: location
        for location in client.get("/locations", headers=headers).get_json()["locations"]
    }
    assert locations["neptun-baths"]["name"] == "Băile Neptun – Decebal"
    assert locations["martirs-way"]["name"] == "Calea Martirilor"

    answers = [
        ("traian-bridge-gate", "16 decembrie 1989"),
        ("traian-bridge-chant-gate", "libertate"),
        ("traian-bridge-water-cannons-gate", "tunuri de apă"),
        ("neptun-baths-gate", "patru"),
        ("neptun-baths-casualties-gate", "peste douăzeci"),
        ("neptun-baths-first-victim-gate", "Irma Rozalia Popescu"),
        ("martirs-way-gate", "troleibuze"),
        ("martirs-way-barricade-gate", "baricade"),
        ("martirs-way-youngest-victim-gate", "doi ani"),
        ("heroes-cemetery-gate", "zece"),
        ("heroes-cemetery-exhumation-gate", "ianuarie"),
        ("heroes-cemetery-youngest-victim-gate", "13 ani"),
    ]
    for challenge_id, answer in answers:
        result = client.post(
            f"/challenges/{challenge_id}/solve",
            json={"answer": answer},
            headers=headers,
        ).get_json()

    assert result["storyCompleted"] is True
    assert result["completion"]["title"] == "Întregul oraș își amintește"
    completed_challenge = client.get(
        "/challenges/neptun-baths-gate", headers=headers
    ).get_json()
    assert completed_challenge["completed"] is True
    assert completed_challenge["correctAnswer"] == "Patru persoane"
    collection = client.get("/collection", headers=headers).get_json()
    citywide_story = next(
        story for story in collection["stories"] if story["id"] == "voices-across-timisoara"
    )
    assert citywide_story["completed"] is True
    discovered_places = {
        fragment["locationName"]
        for fragment in collection["fragments"]
        if fragment["storyId"] == "voices-across-timisoara" and fragment["collected"]
    }
    assert discovered_places == {
        "Podul Traian",
        "Băile Neptun – Decebal",
        "Calea Martirilor",
        "Cimitirul Eroilor",
    }


def test_revolution_story_can_be_completed_at_its_landmarks(client):
    headers = {"Accept-Language": "ro"}
    location = client.get("/locations/maria-square", headers=headers).get_json()
    challenge = client.get("/challenges/maria-square-gate", headers=headers).get_json()
    assert location["name"] == "Piața Sfânta Maria"
    assert "biserică" in challenge["prompt"]
    assert challenge["completed"] is False
    assert challenge["correctAnswer"] is None

    for challenge_id, answer in [
        ("maria-square-gate", "biserica reformată"),
        ("maria-square-gathering-gate", "László Tőkés"),
        ("maria-square-protest-gate", "Revoluția"),
        ("liberty-square-gate", "libertății"),
        ("liberty-square-translation-gate", "libertate"),
        ("mocioni-square-gate", "Iosefin"),
        ("mocioni-square-heritage-gate", "patrimoniu arhitectural și cultural"),
    ]:
        result = client.post(
            f"/challenges/{challenge_id}/solve",
            json={"answer": answer},
            headers=headers,
        ).get_json()

    assert result["storyCompleted"] is True
    assert result["completion"]["title"] == "Orașul își amintește"
    collection = client.get("/collection", headers=headers).get_json()
    revolution_story = next(
        story for story in collection["stories"] if story["id"] == "city-finds-its-voice"
    )
    assert revolution_story["collected"] == 3
    assert revolution_story["completed"] is True
    revolution_badge = next(
        badge for badge in collection["badges"] if badge["id"] == "revolution-storyteller"
    )
    assert revolution_badge["unlocked"] is True


def test_three_question_location_reveals_complete_review_only_when_finished(client):
    headers = {"Accept-Language": "ro"}
    initial = client.get("/locations/maria-square/challenges", headers=headers).get_json()
    assert initial["total"] == 3
    assert all(question["correctAnswer"] is None for question in initial["challenges"])

    for challenge_id, answer in [
        ("maria-square-gate", "biserica reformată"),
        ("maria-square-gathering-gate", "László Tőkés"),
    ]:
        result = client.post(
            f"/challenges/{challenge_id}/solve",
            json={"answer": answer},
            headers=headers,
        ).get_json()
        assert result["placeCompleted"] is False
        review = client.get("/locations/maria-square/challenges", headers=headers).get_json()
        assert review["completed"] is False
        assert all(question["correctAnswer"] is None for question in review["challenges"])

    final = client.post(
        "/challenges/maria-square-protest-gate/solve",
        json={"answer": "Revoluția"},
        headers=headers,
    ).get_json()
    assert final["placeCompleted"] is True
    review = client.get("/locations/maria-square/challenges", headers=headers).get_json()
    assert review["completed"] is True
    assert review["completedCount"] == review["total"] == 3
    assert [question["correctAnswer"] for question in review["challenges"]] == [
        "Biserica Reformată",
        "László Tőkés",
        "Revoluția",
    ]


def test_location_and_unknown_location(client):
    assert client.get("/locations/union-square").get_json()["name"] == "Piața Unirii"
    assert client.get("/locations/missing").status_code == 404
    assert client.get("/locations/missing/challenges").status_code == 404


def test_stories_and_progress(client):
    stories = client.get("/stories").get_json()["stories"]
    assert stories[0]["id"] == "timisoara-colours"
    progress = client.get("/stories/timisoara-colours/progress").get_json()
    assert progress == {
        "story": stories[0],
        "collected": 0,
        "total": 2,
        "progress": 0,
        "completed": False,
        "completion": None,
    }


def test_correct_answer_awards_fragment_once(client):
    initial = client.get("/locations/union-square/challenges").get_json()
    assert initial["total"] == 2
    assert initial["completed"] is False
    assert all(question["correctAnswer"] is None for question in initial["challenges"])

    first = client.post("/challenges/union-square-gate/solve", json={"answer": "  Yellow "})
    assert first.get_json()["correct"] is True
    assert first.get_json()["alreadyCollected"] is False
    assert first.get_json()["placeCompleted"] is False
    after_first = client.get("/locations/union-square/challenges").get_json()
    assert after_first["completedCount"] == 1
    assert after_first["completed"] is False
    assert all(question["correctAnswer"] is None for question in after_first["challenges"])
    assert client.get("/collection").get_json()["collected"] == 0

    second = client.post(
        "/challenges/union-square-facades-gate/solve",
        json={"answer": "warm colours"},
    )
    assert second.get_json()["alreadyCollected"] is False
    assert second.get_json()["placeCompleted"] is True
    completed = client.get("/locations/union-square/challenges").get_json()
    assert completed["completed"] is True
    assert all(question["completed"] for question in completed["challenges"])
    assert [question["correctAnswer"] for question in completed["challenges"]] == [
        "Yellow",
        "Their warm colours",
    ]

    repeated = client.post("/challenges/union-square-gate/solve", json={"answer": "yellow"})
    assert repeated.get_json()["alreadyCollected"] is True
    assert client.get("/collection").get_json()["collected"] == 1


def test_collection_tracks_discovery_place_time_and_badges(client):
    collection = client.get("/collection").get_json()
    assert all(not badge["unlocked"] for badge in collection["badges"])

    client.post("/challenges/union-square-gate/solve", json={"answer": "yellow"})
    client.post(
        "/challenges/union-square-facades-gate/solve",
        json={"answer": "warm colours"},
    )
    collection = client.get("/collection").get_json()
    fragment = collection["fragments"][0]
    assert fragment["locationName"] == "Piața Unirii"
    assert datetime.fromisoformat(fragment["collectedAt"]).tzinfo is not None
    assert next(badge for badge in collection["badges"] if badge["id"] == "first-discovery")[
        "unlocked"
    ]
    assert not next(badge for badge in collection["badges"] if badge["id"] == "storyteller")[
        "unlocked"
    ]

    client.post("/challenges/victory-square-gate/solve", json={"answer": "square"})
    client.post(
        "/challenges/victory-square-landmarks-gate/solve",
        json={"answer": "orthodox cathedral"},
    )
    collection = client.get("/collection").get_json()
    assert next(badge for badge in collection["badges"] if badge["id"] == "storyteller")[
        "unlocked"
    ]
    assert not next(badge for badge in collection["badges"] if badge["id"] == "city-explorer")[
        "unlocked"
    ]

    for challenge_id, answer in [
        ("maria-square-gate", "reformed church"),
        ("maria-square-gathering-gate", "tokes"),
        ("maria-square-protest-gate", "revolution"),
        ("liberty-square-gate", "liberty"),
        ("liberty-square-translation-gate", "freedom"),
        ("mocioni-square-gate", "iosefin"),
        ("mocioni-square-heritage-gate", "architectural and cultural"),
        ("traian-bridge-gate", "16 december 1989"),
        ("traian-bridge-chant-gate", "freedom"),
        ("traian-bridge-water-cannons-gate", "water cannons"),
        ("neptun-baths-gate", "four"),
        ("neptun-baths-casualties-gate", "over twenty"),
        ("neptun-baths-first-victim-gate", "irma rozalia popescu"),
        ("martirs-way-gate", "trolleybuses"),
        ("martirs-way-barricade-gate", "barricades"),
        ("martirs-way-youngest-victim-gate", "two years old"),
        ("heroes-cemetery-gate", "ten"),
        ("heroes-cemetery-exhumation-gate", "january"),
        ("heroes-cemetery-youngest-victim-gate", "13 years old"),
    ]:
        client.post(f"/challenges/{challenge_id}/solve", json={"answer": answer})
    collection = client.get("/collection").get_json()
    assert all(badge["unlocked"] for badge in collection["badges"])


def test_collection_localizes_story_and_challenge_content(client):
    headers = {"Accept-Language": "ro"}
    location = client.get("/locations/union-square", headers=headers).get_json()
    challenge = client.get("/challenges/union-square-gate", headers=headers).get_json()
    assert location["description"] == "O piață istorică în inima vechii Timișoare."
    assert challenge["prompt"] == "Ce culoare apare în porecla populară a Pieței Unirii?"

    client.post(
        "/challenges/union-square-gate/solve",
        json={"answer": "galben"},
        headers=headers,
    )
    client.post(
        "/challenges/union-square-facades-gate/solve",
        json={"answer": "culorile calde"},
        headers=headers,
    )
    fragment = client.get("/collection", headers=headers).get_json()["fragments"][0]
    assert fragment["title"] == "O piață de lumină"
    assert fragment["text"] == "Fațadele calde ale Pieței Unirii i-au adus numele de Piața Galbenă."


def test_story_completion_and_reward_are_returned_after_all_fragments(client):
    client.post("/challenges/union-square-gate/solve", json={"answer": "yellow"})
    client.post(
        "/challenges/union-square-facades-gate/solve",
        json={"answer": "warm colours"},
    )
    client.post("/challenges/victory-square-gate/solve", json={"answer": "square"})
    result = client.post(
        "/challenges/victory-square-landmarks-gate/solve",
        json={"answer": "orthodox cathedral"},
    ).get_json()
    assert result["storyCompleted"] is True
    assert result["completion"]["reward"] == "Union Square storyteller badge"
    progress = client.get("/stories/timisoara-colours/progress").get_json()
    assert progress["completed"] is True
    assert progress["completion"]["title"] == "The square comes alive"


def test_incorrect_answer_does_not_award_fragment(client):
    response = client.post("/challenges/union-square-gate/solve", json={"answer": "wrong"})
    assert response.get_json()["correct"] is False
    assert response.get_json()["correctAnswer"] is None
    assert client.get("/challenges/union-square-gate").get_json()["completed"] is False
    assert client.get("/challenges/union-square-gate").get_json()["correctAnswer"] is None
    assert client.get("/collection").get_json()["collected"] == 0


def test_collection_is_scoped_to_user(client):
    client.post(
        "/challenges/union-square-gate/solve",
        json={"answer": "yellow"},
        headers={"X-User-Id": "user-a"},
    )
    client.post(
        "/challenges/union-square-facades-gate/solve",
        json={"answer": "warm colours"},
        headers={"X-User-Id": "user-a"},
    )
    assert client.get("/collection", headers={"X-User-Id": "user-a"}).get_json()["collected"] == 1
    assert client.get("/collection", headers={"X-User-Id": "user-b"}).get_json()["collected"] == 0


def test_invalid_answer_and_unknown_challenge(client):
    assert client.post("/challenges/union-square-gate/solve", json={}).status_code == 400
    assert client.post("/challenges/union-square-gate/solve", json=[]).status_code == 400
    assert client.get("/challenges/missing").status_code == 404


def test_guest_can_only_complete_union_square(client):
    headers = {"X-Guest-Id": "guest-a"}
    for challenge_id in [
        "victory-square-gate",
        "maria-square-gate",
        "liberty-square-gate",
        "mocioni-square-gate",
        "traian-bridge-gate",
        "neptun-baths-gate",
        "martirs-way-gate",
        "heroes-cemetery-gate",
    ]:
        blocked = client.post(
            f"/challenges/{challenge_id}/solve",
            json={"answer": "anything"},
            headers=headers,
        )
        assert blocked.status_code == 403
    assert client.get("/collection", headers=headers).get_json()["collected"] == 0

    allowed = client.post(
        "/challenges/union-square-gate/solve",
        json={"answer": "yellow"},
        headers=headers,
    )
    assert allowed.get_json()["correct"] is True
    assert allowed.get_json()["placeCompleted"] is False
    second_allowed = client.post(
        "/challenges/union-square-facades-gate/solve",
        json={"answer": "warm colours"},
        headers=headers,
    )
    assert second_allowed.get_json()["placeCompleted"] is True
    assert client.get("/collection", headers=headers).get_json()["collected"] == 1


def test_api_requires_verified_account_or_guest_identity(tmp_path):
    client = create_app(
        {
            "PROGRESS_PATH": tmp_path / "progress.json",
            "SUPABASE_URL": "https://example.supabase.co",
        }
    ).test_client()

    assert client.get("/collection").status_code == 401
    assert client.get("/collection", headers={"X-User-Id": "spoofed"}).status_code == 401
    assert client.get("/collection", headers={"X-Guest-Id": "guest-a"}).status_code == 200


def test_account_progress_is_loaded_from_supabase_and_public_lookup_is_opt_in(
    tmp_path, monkeypatch
):
    secret = "test-signing-secret-that-is-at-least-32-bytes"
    user_id = "00000000-0000-0000-0000-000000000010"
    config = {
        "PROGRESS_PATH": tmp_path / "progress.json",
        "SUPABASE_URL": "https://example.supabase.co",
        "SUPABASE_SECRET_KEY": "test-server-secret",
        "SUPABASE_JWT_SECRET": secret,
    }
    client = create_app(config).test_client()

    class FakeResponse:
        def __init__(self, value):
            self.body = json.dumps(value).encode("utf-8")

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return None

        def read(self):
            return self.body

    avatar_path = f"{user_id}/123456-avatar"

    def fake_urlopen(req, timeout):
        assert timeout == 15
        if "/profiles?" in req.full_url:
            assert "select=id,username,is_public,avatar_path" in req.full_url
            return FakeResponse(
                [
                    {
                        "id": user_id,
                        "username": "city_walker",
                        "is_public": True,
                        "avatar_path": avatar_path,
                    }
                ]
            )
        if "/storage/v1/object/sign/avatars/" in req.full_url:
            assert req.get_method() == "POST"
            assert req.full_url.endswith(f"/{user_id}/123456-avatar")
            return FakeResponse(
                {
                    "signedURL": (
                        f"/object/sign/avatars/{user_id}/123456-avatar?token=test-token"
                    )
                }
            )
        if "/player_challenge_completions?" in req.full_url:
            return FakeResponse(
                [
                    {"challenge_id": "union-square-gate"},
                    {"challenge_id": "union-square-facades-gate"},
                ]
            )
        if "/player_collected_fragments?" in req.full_url:
            return FakeResponse(
                [
                    {
                        "fragment_id": "union-square-fragment-1",
                        "collected_at": "2026-12-15T12:00:00+00:00",
                    }
                ]
            )
        raise AssertionError(f"Unexpected Supabase request: {req.full_url}")

    monkeypatch.setattr(app_module, "urlopen", fake_urlopen)
    token = jwt.encode(
        {
            "sub": user_id,
            "aud": "authenticated",
            "iss": "https://example.supabase.co/auth/v1",
            "exp": int(time.time()) + 60,
        },
        secret,
        algorithm="HS256",
    )
    headers = {"Authorization": f"Bearer {token}"}

    result = client.get("/players/city_walker", headers=headers)
    assert result.status_code == 200
    profile = result.get_json()
    assert profile["username"] == "city_walker"
    assert profile["avatarUrl"] == (
        f"https://example.supabase.co/storage/v1/object/sign/avatars/{user_id}/123456-avatar"
        "?token=test-token"
    )
    assert profile["collected"] == 1
    assert profile["fragments"][0]["title"] == "A square of light"
    assert "email" not in profile
    assert "collectedAt" not in json.dumps(profile)
    assert "locationName" not in json.dumps(profile)
    assert client.get("/players/city_walker", headers={"X-Guest-Id": "guest-a"}).status_code == 403

    avatar_path = "another-user/123456-avatar"
    mismatched_avatar = client.get("/players/city_walker", headers=headers)
    assert mismatched_avatar.status_code == 200
    assert mismatched_avatar.get_json()["avatarUrl"] is None

    def private_profile_urlopen(req, timeout):
        if "/profiles?" in req.full_url:
            return FakeResponse(
                [
                    {
                        "id": user_id,
                        "username": "city_walker",
                        "is_public": False,
                        "avatar_path": f"{user_id}/123456-avatar",
                    }
                ]
            )
        raise AssertionError("Private profile lookup should not sign photos or read progress.")

    monkeypatch.setattr(app_module, "urlopen", private_profile_urlopen)
    hidden = client.get("/players/city_walker", headers=headers)
    assert hidden.status_code == 404


def test_account_challenge_completion_uses_atomic_supabase_rpc(tmp_path, monkeypatch):
    secret = "test-signing-secret-that-is-at-least-32-bytes"
    user_id = "00000000-0000-0000-0000-000000000011"
    config = {
        "PROGRESS_PATH": tmp_path / "progress.json",
        "SUPABASE_URL": "https://example.supabase.co",
        "SUPABASE_SECRET_KEY": "test-server-secret",
        "SUPABASE_JWT_SECRET": secret,
    }
    client = create_app(config).test_client()

    class FakeResponse:
        def __init__(self, value):
            self.body = json.dumps(value).encode("utf-8")

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return None

        def read(self):
            return self.body

    def fake_urlopen(req, timeout):
        if "/player_challenge_completions?" in req.full_url:
            return FakeResponse([])
        if "/player_collected_fragments?" in req.full_url:
            return FakeResponse([])
        if "/rpc/record_player_challenge_completion" in req.full_url:
            payload = json.loads(req.data)
            assert payload["p_user_id"] == user_id
            assert payload["p_challenge_id"] == "union-square-gate"
            assert set(payload["p_location_challenge_ids"]) == {
                "union-square-gate",
                "union-square-facades-gate",
            }
            assert payload["p_fragment_ids"] == ["union-square-fragment-1"]
            return FakeResponse([{"already_completed": False, "place_completed": False}])
        raise AssertionError(f"Unexpected Supabase request: {req.full_url}")

    monkeypatch.setattr(app_module, "urlopen", fake_urlopen)
    token = jwt.encode(
        {
            "sub": user_id,
            "aud": "authenticated",
            "iss": "https://example.supabase.co/auth/v1",
            "exp": int(time.time()) + 60,
        },
        secret,
        algorithm="HS256",
    )
    response = client.post(
        "/challenges/union-square-gate/solve",
        json={"answer": "yellow"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 200
    assert response.get_json()["correct"] is True
    assert response.get_json()["placeCompleted"] is False


def test_account_progress_requires_supabase_secret_key_in_production(tmp_path):
    secret = "test-signing-secret-that-is-at-least-32-bytes"
    config = {
        "PROGRESS_PATH": tmp_path / "progress.json",
        "SUPABASE_URL": "https://example.supabase.co",
        "SUPABASE_JWT_SECRET": secret,
    }
    client = create_app(config).test_client()
    token = jwt.encode(
        {
            "sub": "00000000-0000-0000-0000-000000000012",
            "aud": "authenticated",
            "iss": "https://example.supabase.co/auth/v1",
            "exp": int(time.time()) + 60,
        },
        secret,
        algorithm="HS256",
    )

    response = client.get("/collection", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 503
    assert response.get_json()["error"] == (
        "Persistent progress storage is not configured on the API."
    )


def test_supabase_account_progress_uses_verified_user_id(tmp_path):
    secret = "test-signing-secret-that-is-at-least-32-bytes"
    config = {
        "PROGRESS_PATH": tmp_path / "progress.json",
        "SUPABASE_URL": "https://example.supabase.co",
        "SUPABASE_JWT_SECRET": secret,
        "TESTING": True,
    }
    client = create_app(config).test_client()

    def account_headers(user_id):
        token = jwt.encode(
            {
                "sub": user_id,
                "aud": "authenticated",
                "iss": "https://example.supabase.co/auth/v1",
                "exp": int(time.time()) + 60,
            },
            secret,
            algorithm="HS256",
        )
        return {"Authorization": f"Bearer {token}"}

    client.post(
        "/challenges/union-square-gate/solve",
        json={"answer": "yellow"},
        headers=account_headers("account-a"),
    )
    client.post(
        "/challenges/union-square-facades-gate/solve",
        json={"answer": "warm colours"},
        headers=account_headers("account-a"),
    )
    own_collection = client.get("/collection", headers=account_headers("account-a"))
    other_collection = client.get("/collection", headers=account_headers("account-b"))

    assert own_collection.get_json()["collected"] == 1
    assert other_collection.get_json()["collected"] == 0


def test_duplicate_challenge_does_not_increase_collection(client):
    client.post("/challenges/union-square-gate/solve", json={"answer": "yellow"})
    client.post("/challenges/union-square-gate/solve", json={"answer": "yellow"})
    assert client.get("/collection").get_json()["collected"] == 0
    client.post(
        "/challenges/union-square-facades-gate/solve",
        json={"answer": "warm colours"},
    )
    client.post("/challenges/union-square-gate/solve", json={"answer": "yellow"})
    collection = client.get("/collection").get_json()
    assert collection["collected"] == 1
    assert sum(fragment["collected"] for fragment in collection["fragments"]) == 1


def test_progress_survives_backend_restart(tmp_path):
    config = {"PROGRESS_PATH": tmp_path / "progress.json", "TESTING": True}
    first_client = create_app(config).test_client()
    first_client.post("/challenges/union-square-gate/solve", json={"answer": "yellow"})
    first_client.post(
        "/challenges/union-square-facades-gate/solve",
        json={"answer": "warm colours"},
    )
    first_timestamp = first_client.get("/collection").get_json()["fragments"][0]["collectedAt"]

    restarted_client = create_app(config).test_client()
    collection = restarted_client.get("/collection").get_json()
    assert collection["collected"] == 1
    assert collection["fragments"][0]["collected"] is True
    assert collection["fragments"][0]["collectedAt"] == first_timestamp


def test_legacy_progress_without_timestamps_remains_readable(tmp_path):
    progress_path = tmp_path / "progress.json"
    progress_path.write_text(
        json.dumps(
            {
                "collected": {"00000000-0000-0000-0000-000000000001": ["union-square-fragment-1"]},
                "completed": {"00000000-0000-0000-0000-000000000001": ["union-square-gate"]},
            }
        ),
        encoding="utf-8",
    )
    client = create_app({"PROGRESS_PATH": progress_path, "TESTING": True}).test_client()
    collection = client.get("/collection").get_json()
    assert collection["collected"] == 1
    assert collection["fragments"][0]["collectedAt"] is None
