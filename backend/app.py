from __future__ import annotations

import json
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from threading import Lock
from typing import Any
from urllib.error import URLError

import jwt
from dotenv import load_dotenv
from flask import Flask, abort, jsonify, request
from jwt import PyJWKClient
from jwt.exceptions import PyJWKClientConnectionError, PyJWKClientError

DEFAULT_USER_ID = "00000000-0000-0000-0000-000000000001"

load_dotenv(Path(__file__).with_name(".env"))


@dataclass(frozen=True)
class Location:
    id: str
    name: str
    name_ro: str
    description: str
    description_ro: str
    latitude: float
    longitude: float
    challenge_id: str


@dataclass(frozen=True)
class Story:
    id: str
    title: str
    title_ro: str
    description: str
    description_ro: str
    completion_title: str
    completion_title_ro: str
    completion_text: str
    completion_text_ro: str
    reward: str
    reward_ro: str


@dataclass(frozen=True)
class Fragment:
    id: str
    story_id: str
    title: str
    title_ro: str
    text: str
    text_ro: str
    order: int


@dataclass(frozen=True)
class Challenge:
    id: str
    location_id: str
    prompt: str
    prompt_ro: str
    hint: str
    hint_ro: str
    correct_answer: str
    correct_answer_ro: str
    fragment_id: str
    answer_hashes: frozenset[str]


STORIES = [
    Story(
        id="timisoara-colours",
        title="Colours of the Union Square",
        title_ro="Culorile Pieței Unirii",
        description="A short story about the architecture and character of Piața Unirii.",
        description_ro="O poveste despre arhitectura și caracterul Pieței Unirii.",
        completion_title="The square comes alive",
        completion_title_ro="Piața prinde viață",
        completion_text=(
            "You assembled the story of a square whose colours preserve centuries of Timișoara."
        ),
        completion_text_ro=(
            "Ai reconstituit povestea unei piețe ale cărei culori păstrează secole din Timișoara."
        ),
        reward="Union Square storyteller badge",
        reward_ro="Insigna povestitorului din Piața Unirii",
    ),
    Story(
        id="city-finds-its-voice",
        title="A City Finds Its Voice",
        title_ro="Un oraș își face vocea auzită",
        description=(
            "Follow the places that remember the first protests of December 1989 "
            "and Timișoara’s shared memory."
        ),
        description_ro=(
            "Descoperă locurile care păstrează amintirea primelor proteste din "
            "decembrie 1989 și memoria colectivă a Timișoarei."
        ),
        completion_title="The city remembers",
        completion_title_ro="Orașul își amintește",
        completion_text=(
            "You followed the trail from the protests in Maria Square to the historic "
            "district of Iosefin."
        ),
        completion_text_ro=(
            "Ai urmat traseul de la protestele din Piața Maria până în cartierul "
            "istoric Iosefin."
        ),
        reward="Revolution route badge",
        reward_ro="Insigna traseului Revoluției",
    ),
    Story(
        id="voices-across-timisoara",
        title="Voices Across Timișoara",
        title_ro="Voci din toate colțurile Timișoarei",
        description=(
            "Follow the 1989 Revolution memorial route from Iosefin and Fabric "
            "to the southern and northern edges of the city."
        ),
        description_ro=(
            "Urmează traseul memorial al Revoluției din 1989, din Iosefin și Fabric "
            "până în sudul și nordul orașului."
        ),
        completion_title="The whole city remembers",
        completion_title_ro="Întregul oraș își amintește",
        completion_text=(
            "You followed the Revolution's story across neighborhoods and honored "
            "the people whose lives were changed in December 1989."
        ),
        completion_text_ro=(
            "Ai urmărit povestea Revoluției prin mai multe cartiere și ai păstrat "
            "vie amintirea celor ale căror vieți s-au schimbat în decembrie 1989."
        ),
        reward="Citywide storyteller",
        reward_ro="Povestitor al orașului",
    ),
]

LOCATIONS = [
    Location(
        id="union-square",
        name="Piața Unirii",
        name_ro="Piața Unirii",
        description="A historic square at the heart of old Timișoara.",
        description_ro="O piață istorică în inima vechii Timișoare.",
        latitude=45.7581,
        longitude=21.2300,
        challenge_id="union-square-gate",
    ),
    Location(
        id="victory-square",
        name="Piața Victoriei",
        name_ro="Piața Victoriei",
        description="A central promenade connecting the Opera and the Orthodox Cathedral.",
        description_ro="O promenadă centrală între Operă și Catedrala Mitropolitană.",
        latitude=45.7537,
        longitude=21.2257,
        challenge_id="victory-square-gate",
    ),
    Location(
        id="maria-square",
        name="Maria Square",
        name_ro="Piața Sfânta Maria",
        description=(
            "A starting point of the December 1989 Revolution, where people gathered "
            "in support of pastor László Tőkés."
        ),
        description_ro=(
            "Un loc emblematic al începutului Revoluției din decembrie 1989, unde "
            "oamenii s-au adunat în sprijinul pastorului László Tőkés."
        ),
        latitude=45.7483085,
        longitude=21.2187369,
        challenge_id="maria-square-gate",
    ),
    Location(
        id="liberty-square",
        name="Liberty Square",
        name_ro="Piața Libertății",
        description=(
            "A historic square included in Timișoara’s official 1989 Revolution route."
        ),
        description_ro=(
            "O piață istorică inclusă în traseul oficial al Revoluției din Timișoara."
        ),
        latitude=45.7556773,
        longitude=21.2272970,
        challenge_id="liberty-square-gate",
    ),
    Location(
        id="mocioni-square",
        name="Mocioni Square",
        name_ro="Piața Mocioni",
        description=(
            "A historic Iosefin square, in a district known for its architectural "
            "and cultural heritage."
        ),
        description_ro=(
            "O piață istorică din Iosefin, cartier cunoscut pentru patrimoniul său "
            "arhitectural și cultural."
        ),
        latitude=45.7461428,
        longitude=21.2151407,
        challenge_id="mocioni-square-gate",
    ),
    Location(
        id="traian-bridge",
        name="Traian Bridge",
        name_ro="Podul Traian",
        description=(
            "Clashes between demonstrators and police reached the bridge on "
            "the night of 16 December 1989."
        ),
        description_ro=(
            "În noaptea de 16 decembrie 1989, confruntările dintre demonstranți "
            "și forțele de ordine au ajuns până la pod."
        ),
        latitude=45.74928111214481,
        longitude=21.2203717860214,
        challenge_id="traian-bridge-gate",
    ),
    Location(
        id="neptun-baths",
        name="Neptun Baths – Decebal",
        name_ro="Băile Neptun – Decebal",
        description=(
            "A Fabric landmark near the site of the deadly 17 December 1989 "
            "shootings."
        ),
        description_ro=(
            "Un reper din Fabric, lângă locul în care, la 17 decembrie 1989, "
            "au avut loc împușcături mortale."
        ),
        latitude=45.75641612792512,
        longitude=21.241654146608674,
        challenge_id="neptun-baths-gate",
    ),
    Location(
        id="martirs-way",
        name="Martir’s Way",
        name_ro="Calea Martirilor",
        description=(
            "In southern Timișoara, residents blocked tanks and demonstrators "
            "faced gunfire on 17 December 1989."
        ),
        description_ro=(
            "În sudul Timișoarei, locuitorii au blocat tancurile, iar demonstranții "
            "s-au confruntat cu focuri de armă la 17 decembrie 1989."
        ),
        latitude=45.7317404,
        longitude=21.2379352,
        challenge_id="martirs-way-gate",
    ),
    Location(
        id="heroes-cemetery",
        name="Heroes’ Cemetery",
        name_ro="Cimitirul Eroilor",
        description=(
            "A memorial site north of the centre where ten victims of the "
            "Revolution were buried in December 1989."
        ),
        description_ro=(
            "Un loc de comemorare la nord de centru, unde zece victime ale "
            "Revoluției au fost înhumate în decembrie 1989."
        ),
        latitude=45.76843646825878,
        longitude=21.226137638964715,
        challenge_id="heroes-cemetery-gate",
    ),
]

FRAGMENTS = [
    Fragment(
        id="union-square-fragment-1",
        story_id="timisoara-colours",
        title="A square of light",
        title_ro="O piață de lumină",
        text="The warm facades of Piața Unirii helped earn it the name of the Yellow Square.",
        text_ro="Fațadele calde ale Pieței Unirii i-au adus numele de Piața Galbenă.",
        order=1,
    ),
    Fragment(
        id="union-square-fragment-2",
        story_id="timisoara-colours",
        title="Layers of the city",
        title_ro="Straturile orașului",
        text="The square preserves a visible conversation between several centuries of Timișoara.",
        text_ro="Piața păstrează dialogul vizibil dintre mai multe secole ale Timișoarei.",
        order=2,
    ),
    Fragment(
        id="revolution-fragment-1",
        story_id="city-finds-its-voice",
        title="The first gathering",
        title_ro="Prima adunare",
        text=(
            "On 16 December 1989, people gathered in Maria Square in support of "
            "pastor László Tőkés. The protest became the spark of the Revolution."
        ),
        text_ro=(
            "La 16 decembrie 1989, oamenii s-au adunat în Piața Maria în sprijinul "
            "pastorului László Tőkés. Protestul a devenit scânteia Revoluției."
        ),
        order=1,
    ),
    Fragment(
        id="revolution-fragment-2",
        story_id="city-finds-its-voice",
        title="A route of remembrance",
        title_ro="Un traseu al memoriei",
        text=(
            "The 1989 Revolution memorial route also marks Liberty Square, one of "
            "the places where the city remembers the events and those who took part."
        ),
        text_ro=(
            "Traseul memorial al Revoluției din 1989 include și Piața Libertății, "
            "unul dintre locurile în care orașul păstrează vie amintirea acelor "
            "evenimente și a celor care au participat."
        ),
        order=2,
    ),
    Fragment(
        id="revolution-fragment-3",
        story_id="city-finds-its-voice",
        title="Iosefin's story",
        title_ro="Povestea Iosefinului",
        text=(
            "Mocioni Square belongs to historic Iosefin. The neighborhood’s buildings "
            "and public spaces carry another chapter of Timișoara’s heritage."
        ),
        text_ro=(
            "Piața Mocioni se află în cartierul istoric Iosefin. Clădirile și spațiile "
            "publice ale cartierului spun un alt capitol din patrimoniul Timișoarei."
        ),
        order=3,
    ),
    Fragment(
        id="citywide-revolution-fragment-1",
        story_id="voices-across-timisoara",
        title="Clashes at the bridge",
        title_ro="Confruntările de la pod",
        text=(
            "On 16 December 1989, clashes between protesters and police reached "
            "the area around Traian Bridge. Water-cannon vehicles and troops "
            "were sent in, and street fighting followed."
        ),
        text_ro=(
            "La 16 decembrie 1989, confruntările dintre protestatari și poliție "
            "au ajuns în zona Podului Traian. Au fost trimise autospeciale cu "
            "tunuri de apă și trupe, iar apoi au izbucnit lupte de stradă."
        ),
        order=1,
    ),
    Fragment(
        id="citywide-revolution-fragment-2",
        story_id="voices-across-timisoara",
        title="A deadly evening in Fabric",
        title_ro="O seară tragică în Fabric",
        text=(
            "Near Decebal Bridge and Băile Neptun, demonstrators tried to reach "
            "the county party headquarters on 17 December. Security forces opened "
            "fire; four people were killed and more than twenty were wounded."
        ),
        text_ro=(
            "Lângă Podul Decebal și Băile Neptun, demonstranții au încercat să "
            "ajungă la sediul județean de partid în 17 decembrie. Forțele de "
            "ordine au deschis focul; patru oameni au fost uciși și peste "
            "douăzeci au fost răniți."
        ),
        order=2,
    ),
    Fragment(
        id="citywide-revolution-fragment-3",
        story_id="voices-across-timisoara",
        title="Barricades on Martir’s Way",
        title_ro="Baricade pe Calea Martirilor",
        text=(
            "On 17 December, residents of Calea Girocului used trolleybuses, "
            "cars, and other materials to block tanks heading toward the centre. "
            "Soldiers later opened fire on demonstrators in the neighborhood."
        ),
        text_ro=(
            "La 17 decembrie, locuitorii de pe Calea Girocului au folosit "
            "troleibuze, mașini și alte materiale pentru a bloca tancurile "
            "care se îndreptau spre centru. Mai târziu, soldații au deschis "
            "focul asupra demonstranților din cartier."
        ),
        order=3,
    ),
    Fragment(
        id="citywide-revolution-fragment-4",
        story_id="voices-across-timisoara",
        title="The cemetery remembers",
        title_ro="Cimitirul își amintește",
        text=(
            "Ten bodies were buried in the Heroes’ Cemetery on 28 December 1989. "
            "Families identified some of the victims, and the bodies were exhumed "
            "in January 1990."
        ),
        text_ro=(
            "La 28 decembrie 1989, zece trupuri au fost înhumate în Cimitirul "
            "Eroilor. Familiile au identificat unele dintre victime, iar "
            "trupurile au fost deshumate în ianuarie 1990."
        ),
        order=4,
    ),
]


def _answer_hash(answer: str) -> str:
    normalized = " ".join(answer.lower().split())
    return sha256(normalized.encode("utf-8")).hexdigest()


CHALLENGES = [
    Challenge(
        id="union-square-gate",
        location_id="union-square",
        prompt="Which colour gives Piața Unirii its popular nickname?",
        prompt_ro="Ce culoare apare în porecla populară a Pieței Unirii?",
        hint="Look closely at the facades surrounding the square.",
        hint_ro="Privește cu atenție fațadele din jurul pieței.",
        correct_answer="Yellow",
        correct_answer_ro="Galben",
        fragment_id="union-square-fragment-1",
        answer_hashes=frozenset({_answer_hash("yellow"), _answer_hash("galben")}),
    ),
    Challenge(
        id="victory-square-gate",
        location_id="victory-square",
        prompt="What kind of place connects the two ends of this central promenade?",
        prompt_ro="Ce fel de loc leagă cele două capete ale promenadei centrale?",
        hint="Think of a public space where people walk and gather.",
        hint_ro="Gândește-te la un spațiu public unde oamenii se plimbă și se adună.",
        correct_answer="A square",
        correct_answer_ro="O piață",
        fragment_id="union-square-fragment-2",
        answer_hashes=frozenset({_answer_hash("square"), _answer_hash("piață")}),
    ),
    Challenge(
        id="maria-square-gate",
        location_id="maria-square",
        prompt="Which church stood beside the square where the protests began?",
        prompt_ro="Ce biserică se află lângă piața unde au început protestele?",
        hint="The pastor supported by the first gathering served at this church.",
        hint_ro="Pastorul susținut de prima adunare slujea la această biserică.",
        correct_answer="The Reformed Church",
        correct_answer_ro="Biserica Reformată",
        fragment_id="revolution-fragment-1",
        answer_hashes=frozenset(
            {
                _answer_hash("reformed church"),
                _answer_hash("reformed"),
                _answer_hash("biserica reformată"),
                _answer_hash("biserica reformata"),
            }
        ),
    ),
    Challenge(
        id="liberty-square-gate",
        location_id="liberty-square",
        prompt="What word completes the Romanian name Piața Libertății?",
        prompt_ro="Ce cuvânt completează numele pieței: Piața ___?",
        hint="It is the Romanian word for freedom.",
        hint_ro="Este cuvântul românesc pentru libertate.",
        correct_answer="Libertății (freedom)",
        correct_answer_ro="Libertății",
        fragment_id="revolution-fragment-2",
        answer_hashes=frozenset(
            {
                _answer_hash("libertății"),
                _answer_hash("libertatii"),
                _answer_hash("liberty"),
                _answer_hash("freedom"),
            }
        ),
    ),
    Challenge(
        id="mocioni-square-gate",
        location_id="mocioni-square",
        prompt="Which historic district is associated with Mocioni Square?",
        prompt_ro="În ce cartier istoric se află Piața Mocioni?",
        hint="The district’s name starts with an I.",
        hint_ro="Numele cartierului începe cu litera I.",
        correct_answer="Iosefin",
        correct_answer_ro="Iosefin",
        fragment_id="revolution-fragment-3",
        answer_hashes=frozenset({_answer_hash("iosefin")}),
    ),
    Challenge(
        id="traian-bridge-gate",
        location_id="traian-bridge",
        prompt="On what date did clashes reach Traian Bridge?",
        prompt_ro="La ce dată au ajuns confruntările la Podul Traian?",
        hint="The clashes happened on the first night of protests.",
        hint_ro="Confruntările au avut loc în prima noapte a protestelor.",
        correct_answer="16 December 1989",
        correct_answer_ro="16 decembrie 1989",
        fragment_id="citywide-revolution-fragment-1",
        answer_hashes=frozenset(
            {
                _answer_hash("16 december 1989"),
                _answer_hash("december 16 1989"),
                _answer_hash("16 decembrie 1989"),
            }
        ),
    ),
    Challenge(
        id="neptun-baths-gate",
        location_id="neptun-baths",
        prompt="How many people were shot dead near Băile Neptun on 17 December?",
        prompt_ro="Câți oameni au fost uciși lângă Băile Neptun la 17 decembrie?",
        hint="The number is smaller than five.",
        hint_ro="Numărul este mai mic decât cinci.",
        correct_answer="Four people",
        correct_answer_ro="Patru persoane",
        fragment_id="citywide-revolution-fragment-2",
        answer_hashes=frozenset({_answer_hash("four"), _answer_hash("4"), _answer_hash("patru")}),
    ),
    Challenge(
        id="martirs-way-gate",
        location_id="martirs-way",
        prompt="Which public-transport vehicles were used to block tanks?",
        prompt_ro="Ce vehicule de transport public au fost folosite pentru a bloca tancurile?",
        hint="They run on overhead electric wires.",
        hint_ro="Sunt alimentate cu fire electrice aeriene.",
        correct_answer="Trolleybuses",
        correct_answer_ro="Troleibuze",
        fragment_id="citywide-revolution-fragment-3",
        answer_hashes=frozenset(
            {
                _answer_hash("trolleybuses"),
                _answer_hash("trolleybus"),
                _answer_hash("troleibuze"),
                _answer_hash("troleibuz"),
            }
        ),
    ),
    Challenge(
        id="heroes-cemetery-gate",
        location_id="heroes-cemetery",
        prompt="How many bodies were buried in the cemetery on 28 December 1989?",
        prompt_ro="Câte trupuri au fost înhumate în cimitir la 28 decembrie 1989?",
        hint="Nine were placed in a common grave, and one was buried separately.",
        hint_ro="Nouă au fost puse într-o groapă comună, iar unul a fost înhumat separat.",
        correct_answer="Ten people",
        correct_answer_ro="Zece persoane",
        fragment_id="citywide-revolution-fragment-4",
        answer_hashes=frozenset({_answer_hash("ten"), _answer_hash("10"), _answer_hash("zece")}),
    ),
]


def create_app(config: dict[str, Any] | None = None) -> Flask:
    app = Flask(__name__)
    if config:
        app.config.update(config)
    supabase_url = str(
        app.config.get("SUPABASE_URL", os.environ.get("SUPABASE_URL", ""))
    ).rstrip("/")
    jwt_secret = app.config.get("SUPABASE_JWT_SECRET", os.environ.get("SUPABASE_JWT_SECRET"))
    progress_path = Path(
        app.config.get("PROGRESS_PATH", Path(__file__).parent / "data" / "progress.json")
    )
    progress_lock = Lock()
    jwks_client = (
        PyJWKClient(f"{supabase_url}/auth/v1/.well-known/jwks.json") if supabase_url else None
    )

    def load_progress() -> tuple[
        dict[str, set[str]], dict[str, set[str]], dict[str, dict[str, str]]
    ]:
        if not progress_path.exists():
            return {}, {}, {}
        try:
            data = json.loads(progress_path.read_text(encoding="utf-8"))
            return (
                {user: set(ids) for user, ids in data.get("collected", {}).items()},
                {user: set(ids) for user, ids in data.get("completed", {}).items()},
                {
                    user: {
                        fragment_id: timestamp
                        for fragment_id, timestamp in timestamps.items()
                        if isinstance(timestamp, str)
                    }
                    for user, timestamps in data.get("collectedAt", {}).items()
                },
            )
        except (OSError, json.JSONDecodeError) as error:
            app.logger.error("Could not load progress from %s: %s", progress_path, error)
            return {}, {}, {}

    collected_by_user, completed_by_user, collected_at_by_user = load_progress()

    def save_progress() -> None:
        progress_path.parent.mkdir(parents=True, exist_ok=True)
        payload = {
            "collected": {user: sorted(ids) for user, ids in collected_by_user.items()},
            "completed": {user: sorted(ids) for user, ids in completed_by_user.items()},
            "collectedAt": {
                user: timestamps for user, timestamps in collected_at_by_user.items()
            },
        }
        temporary_path = progress_path.with_suffix(".tmp")
        temporary_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        temporary_path.replace(progress_path)

    def authenticated_user_id(token: str) -> str:
        if not supabase_url:
            abort(503, description="Account authentication is not configured on the API.")
        try:
            algorithm = jwt.get_unverified_header(token).get("alg")
            if algorithm == "HS256":
                if not jwt_secret:
                    abort(
                        503,
                        description="Configure SUPABASE_JWT_SECRET for this Supabase project.",
                    )
                signing_key = jwt_secret
            elif algorithm in {"ES256", "RS256"} and jwks_client:
                signing_key = jwks_client.get_signing_key_from_jwt(token).key
            else:
                abort(401, description="Invalid access token.")
            claims = jwt.decode(
                token,
                signing_key,
                algorithms=[algorithm],
                audience="authenticated",
                issuer=f"{supabase_url}/auth/v1",
                options={"require": ["exp"]},
            )
        except (URLError, PyJWKClientConnectionError) as error:
            app.logger.error("Could not retrieve Supabase signing keys: %s", error)
            abort(503, description="Could not verify the account session. Try again shortly.")
        except (jwt.PyJWTError, PyJWKClientError) as error:
            app.logger.info("Rejected Supabase access token: %s", error)
            abort(401, description="Invalid or expired account session.")

        user_id = claims.get("sub")
        if not isinstance(user_id, str) or not user_id:
            abort(401, description="The account session has no user identity.")
        return user_id

    def current_user_id() -> str:
        authorization = request.headers.get("Authorization", "")
        if authorization:
            scheme, _, token = authorization.partition(" ")
            if scheme.lower() != "bearer" or not token:
                abort(401, description="A valid bearer access token is required.")
            return authenticated_user_id(token)

        guest_id = request.headers.get("X-Guest-Id")
        if guest_id:
            return f"guest:{guest_id}"
        if app.config.get("TESTING"):
            return request.headers.get("X-User-Id", DEFAULT_USER_ID)
        abort(401, description="Sign in or start a guest session to access progress.")

    @app.errorhandler(400)
    @app.errorhandler(401)
    @app.errorhandler(403)
    @app.errorhandler(404)
    @app.errorhandler(503)
    def handle_http_error(error: Any) -> Any:
        return jsonify({"error": error.description}), error.code

    @app.get("/health")
    def health() -> Any:
        return jsonify({"status": "ok"})

    @app.get("/locations")
    def list_locations() -> Any:
        return jsonify(
            {"locations": [_location_response(location) for location in LOCATIONS]}
        )

    @app.get("/locations/<location_id>")
    def get_location(location_id: str) -> Any:
        location = next((item for item in LOCATIONS if item.id == location_id), None)
        if location is None:
            return jsonify({"error": "Location not found"}), 404
        return jsonify(_location_response(location))

    @app.get("/stories")
    def list_stories() -> Any:
        return jsonify({"stories": [_story_response(story) for story in STORIES]})

    @app.get("/stories/<story_id>/progress")
    def story_progress(story_id: str) -> Any:
        story = next((item for item in STORIES if item.id == story_id), None)
        if story is None:
            return jsonify({"error": "Story not found"}), 404
        user_fragments = collected_by_user.get(current_user_id(), set())
        fragments = [fragment for fragment in FRAGMENTS if fragment.story_id == story_id]
        collected = [fragment for fragment in fragments if fragment.id in user_fragments]
        completed = bool(fragments) and len(collected) == len(fragments)
        return jsonify(
            {
                "story": _story_response(story),
                "collected": len(collected),
                "total": len(fragments),
                "progress": len(collected) / len(fragments) if fragments else 0,
                "completed": completed,
                "completion": _completion_response(story) if completed else None,
            }
        )

    @app.get("/challenges/<challenge_id>")
    def get_challenge(challenge_id: str) -> Any:
        challenge = next((item for item in CHALLENGES if item.id == challenge_id), None)
        if challenge is None:
            return jsonify({"error": "Challenge not found"}), 404
        completed = challenge.id in completed_by_user.get(current_user_id(), set())
        return jsonify(
            {
                "id": challenge.id,
                "locationId": challenge.location_id,
                "prompt": _localized(challenge.prompt, challenge.prompt_ro),
                "hint": _localized(challenge.hint, challenge.hint_ro),
                "completed": completed,
                "correctAnswer": (
                    _localized(challenge.correct_answer, challenge.correct_answer_ro)
                    if completed
                    else None
                ),
            }
        )

    @app.post("/challenges/<challenge_id>/solve")
    def solve_challenge(challenge_id: str) -> Any:
        challenge = next((item for item in CHALLENGES if item.id == challenge_id), None)
        if challenge is None:
            return jsonify({"error": "Challenge not found"}), 404
        user_id = current_user_id()
        is_guest = bool(request.headers.get("X-Guest-Id")) and not request.headers.get(
            "Authorization"
        )
        if is_guest and challenge.location_id != "union-square":
            return jsonify(
                {
                    "error": _localized(
                        "Guests can only complete the Union Square challenge.",
                        "Oaspeții pot rezolva doar provocarea din Piața Unirii.",
                    )
                }
            ), 403
        payload = request.get_json(silent=True)
        if not isinstance(payload, dict):
            return jsonify(
                {
                    "error": _localized(
                        "A JSON object with an answer is required",
                        "Este necesar un obiect JSON cu un răspuns.",
                    )
                }
            ), 400
        answer = payload.get("answer")
        if not isinstance(answer, str) or not answer.strip():
            return jsonify(
                {
                    "error": _localized(
                        "A non-empty answer is required",
                        "Răspunsul nu poate fi gol.",
                    )
                }
            ), 400
        if _answer_hash(answer) not in challenge.answer_hashes:
            return jsonify(
                {
                    "correct": False,
                    "message": _localized(
                        "That answer is not correct yet.",
                        "Răspunsul nu este corect încă.",
                    ),
                    "correctAnswer": None,
                    "storyCompleted": False,
                    "completion": None,
                }
            )

        with progress_lock:
            completed = completed_by_user.setdefault(user_id, set())
            collected = collected_by_user.setdefault(user_id, set())
            collected_at = collected_at_by_user.setdefault(user_id, {})
            already_collected = challenge.id in completed
            completed.add(challenge.id)
            collected.add(challenge.fragment_id)
            collected_at.setdefault(
                challenge.fragment_id, datetime.now(timezone.utc).isoformat()
            )
            save_progress()
        story = next(
            story for story in STORIES if story.id == _fragment(challenge.fragment_id).story_id
        )
        story_fragments = [fragment for fragment in FRAGMENTS if fragment.story_id == story.id]
        story_completed = all(fragment.id in collected for fragment in story_fragments)
        return jsonify(
            {
                "correct": True,
                "alreadyCollected": already_collected,
                "message": (
                    _localized("Challenge completed.", "Provocare rezolvată.")
                    if not already_collected
                    else _localized("Fragment already collected.", "Fragment deja descoperit.")
                ),
                "correctAnswer": _localized(
                    challenge.correct_answer, challenge.correct_answer_ro
                ),
                "fragment": _fragment_response(challenge.fragment_id),
                "storyCompleted": story_completed,
                "completion": _completion_response(story) if story_completed else None,
            }
        )

    @app.get("/collection")
    def collection() -> Any:
        user_id = current_user_id()
        collected_ids = collected_by_user.get(user_id, set())
        completed_challenges = completed_by_user.get(user_id, set())
        collected_at = collected_at_by_user.get(user_id, {})
        all_fragment_ids = {fragment.id for fragment in FRAGMENTS}
        fragments = [
            {
                **_fragment_response(fragment.id),
                "collected": fragment.id in collected_ids,
                "text": (
                    _localized(fragment.text, fragment.text_ro)
                    if fragment.id in collected_ids
                    else None
                ),
                "collectedAt": collected_at.get(fragment.id),
            }
            for fragment in FRAGMENTS
        ]
        stories = []
        for story in STORIES:
            story_fragments = [fragment for fragment in FRAGMENTS if fragment.story_id == story.id]
            collected_count = sum(fragment.id in collected_ids for fragment in story_fragments)
            stories.append(
                {
                    **_story_response(story),
                    "collected": collected_count,
                    "total": len(story_fragments),
                    "progress": collected_count / len(story_fragments) if story_fragments else 0,
                    "completed": bool(story_fragments) and collected_count == len(story_fragments),
                    "completion": (
                        _completion_response(story)
                        if story_fragments and collected_count == len(story_fragments)
                        else None
                    ),
                }
            )
        return jsonify(
            {
                "fragments": fragments,
                "stories": stories,
                "badges": _badge_responses(completed_challenges, stories),
                "collected": len(collected_ids.intersection(all_fragment_ids)),
                "total": len(FRAGMENTS),
                "progress": (
                    len(collected_ids.intersection(all_fragment_ids)) / len(FRAGMENTS)
                    if FRAGMENTS
                    else 0
                ),
            }
        )

    return app


def _location_response(location: Location) -> dict[str, Any]:
    return {
        "id": location.id,
        "name": _localized(location.name, location.name_ro),
        "description": _localized(location.description, location.description_ro),
        "latitude": location.latitude,
        "longitude": location.longitude,
        "challengeId": location.challenge_id,
    }


def _story_response(story: Story) -> dict[str, Any]:
    return {
        "id": story.id,
        "title": _localized(story.title, story.title_ro),
        "description": _localized(story.description, story.description_ro),
    }


def _completion_response(story: Story) -> dict[str, str]:
    return {
        "title": _localized(story.completion_title, story.completion_title_ro),
        "text": _localized(story.completion_text, story.completion_text_ro),
        "reward": _localized(story.reward, story.reward_ro),
    }


def _fragment(fragment_id: str) -> Fragment:
    return next(fragment for fragment in FRAGMENTS if fragment.id == fragment_id)


def _fragment_response(fragment_id: str) -> dict[str, Any]:
    fragment = _fragment(fragment_id)
    challenge = next(challenge for challenge in CHALLENGES if challenge.fragment_id == fragment_id)
    location = next(location for location in LOCATIONS if location.id == challenge.location_id)
    return {
        "id": fragment.id,
        "storyId": fragment.story_id,
        "title": _localized(fragment.title, fragment.title_ro),
        "text": _localized(fragment.text, fragment.text_ro),
        "order": fragment.order,
        "locationName": _localized(location.name, location.name_ro),
    }


def _localized(english: str, romanian: str) -> str:
    language = request.headers.get("Accept-Language", "en").split(",", maxsplit=1)[0]
    language = language.split("-", maxsplit=1)[0].strip().lower()
    return romanian if language == "ro" else english


def _badge_responses(
    completed_challenges: set[str], stories: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    completed_story = any(story["completed"] for story in stories)
    story_progress = max((story["progress"] for story in stories), default=0)
    revolution_story = next(
        (story for story in stories if story["id"] == "city-finds-its-voice"), None
    )
    locations_goal = max(len(LOCATIONS), 1)
    return [
        {
            "id": "first-discovery",
            "unlocked": bool(completed_challenges),
            "progress": min(len(completed_challenges), 1),
            "target": 1,
        },
        {
            "id": "storyteller",
            "unlocked": completed_story,
            "progress": story_progress,
            "target": 1,
        },
        {
            "id": "city-explorer",
            "unlocked": len(completed_challenges) >= locations_goal,
            "progress": min(len(completed_challenges), locations_goal),
            "target": locations_goal,
        },
        {
            "id": "revolution-storyteller",
            "unlocked": bool(revolution_story and revolution_story["completed"]),
            "progress": revolution_story["progress"] if revolution_story else 0,
            "target": 1,
        },
    ]


app = create_app()
