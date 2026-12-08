import json
import time
from datetime import datetime

import jwt
import pytest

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
        ("neptun-baths-gate", "patru"),
        ("martirs-way-gate", "troleibuze"),
        ("heroes-cemetery-gate", "zece"),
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
        ("liberty-square-gate", "libertății"),
        ("mocioni-square-gate", "Iosefin"),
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


def test_location_and_unknown_location(client):
    assert client.get("/locations/union-square").get_json()["name"] == "Piața Unirii"
    assert client.get("/locations/missing").status_code == 404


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
    unopened_challenge = client.get("/challenges/union-square-gate").get_json()
    assert unopened_challenge["completed"] is False
    assert unopened_challenge["correctAnswer"] is None

    first = client.post("/challenges/union-square-gate/solve", json={"answer": "  Yellow "})
    assert first.get_json()["correct"] is True
    assert first.get_json()["alreadyCollected"] is False
    assert first.get_json()["correctAnswer"] == "Yellow"
    second = client.post("/challenges/union-square-gate/solve", json={"answer": "yellow"})
    assert second.get_json()["alreadyCollected"] is True
    saved_challenge = client.get("/challenges/union-square-gate").get_json()
    assert saved_challenge["completed"] is True
    assert saved_challenge["correctAnswer"] == "Yellow"
    assert client.get("/collection").get_json()["collected"] == 1


def test_collection_tracks_discovery_place_time_and_badges(client):
    collection = client.get("/collection").get_json()
    assert all(not badge["unlocked"] for badge in collection["badges"])

    client.post("/challenges/union-square-gate/solve", json={"answer": "yellow"})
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
    collection = client.get("/collection").get_json()
    assert next(badge for badge in collection["badges"] if badge["id"] == "storyteller")[
        "unlocked"
    ]
    assert not next(badge for badge in collection["badges"] if badge["id"] == "city-explorer")[
        "unlocked"
    ]

    for challenge_id, answer in [
        ("maria-square-gate", "reformed church"),
        ("liberty-square-gate", "liberty"),
        ("mocioni-square-gate", "iosefin"),
        ("traian-bridge-gate", "16 december 1989"),
        ("neptun-baths-gate", "four"),
        ("martirs-way-gate", "trolleybuses"),
        ("heroes-cemetery-gate", "ten"),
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
    fragment = client.get("/collection", headers=headers).get_json()["fragments"][0]
    assert fragment["title"] == "O piață de lumină"
    assert fragment["text"] == "Fațadele calde ale Pieței Unirii i-au adus numele de Piața Galbenă."


def test_story_completion_and_reward_are_returned_after_all_fragments(client):
    client.post("/challenges/union-square-gate/solve", json={"answer": "yellow"})
    result = client.post(
        "/challenges/victory-square-gate/solve", json={"answer": "square"}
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


def test_supabase_account_progress_uses_verified_user_id(tmp_path):
    secret = "test-signing-secret-that-is-at-least-32-bytes"
    config = {
        "PROGRESS_PATH": tmp_path / "progress.json",
        "SUPABASE_URL": "https://example.supabase.co",
        "SUPABASE_JWT_SECRET": secret,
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
    own_collection = client.get("/collection", headers=account_headers("account-a"))
    other_collection = client.get("/collection", headers=account_headers("account-b"))

    assert own_collection.get_json()["collected"] == 1
    assert other_collection.get_json()["collected"] == 0


def test_duplicate_challenge_does_not_increase_collection(client):
    client.post("/challenges/union-square-gate/solve", json={"answer": "yellow"})
    client.post("/challenges/union-square-gate/solve", json={"answer": "yellow"})
    collection = client.get("/collection").get_json()
    assert collection["collected"] == 1
    assert sum(fragment["collected"] for fragment in collection["fragments"]) == 1


def test_progress_survives_backend_restart(tmp_path):
    config = {"PROGRESS_PATH": tmp_path / "progress.json", "TESTING": True}
    first_client = create_app(config).test_client()
    first_client.post("/challenges/union-square-gate/solve", json={"answer": "yellow"})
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
