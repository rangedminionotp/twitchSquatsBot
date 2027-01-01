"""Verify local EventSub callbacks and dispatch each notification once."""
import hashlib
import hmac
import json
import time
from datetime import datetime


MAX_MESSAGE_AGE_SECONDS = 600
MESSAGE_ID_HEADER = "Twitch-Eventsub-Message-Id"
MESSAGE_TIMESTAMP_HEADER = "Twitch-Eventsub-Message-Timestamp"
MESSAGE_SIGNATURE_HEADER = "Twitch-Eventsub-Message-Signature"
MESSAGE_TYPE_HEADER = "Twitch-Eventsub-Message-Type"
HMAC_PREFIX = "sha256="


def build_hmac(message_id, timestamp, raw_body, secret):
    message = message_id.encode("utf-8") + timestamp.encode("utf-8") + raw_body
    digest = hmac.new(
        secret.encode("utf-8"),
        message,
        hashlib.sha256,
    ).hexdigest()
    return HMAC_PREFIX + digest


def is_valid_signature(headers, raw_body, secret):
    message_id = headers.get(MESSAGE_ID_HEADER, "")
    timestamp = headers.get(MESSAGE_TIMESTAMP_HEADER, "")
    signature = headers.get(MESSAGE_SIGNATURE_HEADER, "")

    if not message_id or not timestamp or not signature:
        return False, "missing signature headers"

    expected_signature = build_hmac(message_id, timestamp, raw_body, secret)
    if not hmac.compare_digest(expected_signature, signature):
        return False, "signature mismatch"
    return True, "ok"


def is_recent_message(headers):
    timestamp = headers.get(MESSAGE_TIMESTAMP_HEADER, "")
    if not timestamp:
        return False, "missing timestamp"

    try:
        if timestamp.endswith("Z"):
            seconds_text, _, fractional_and_zone = timestamp[:-1].partition(".")
            if fractional_and_zone:
                fractional_seconds = fractional_and_zone[:6]
                normalized = f"{seconds_text}.{fractional_seconds}+00:00"
            else:
                normalized = f"{timestamp[:-1]}+00:00"
        else:
            normalized = timestamp

        event_time = datetime.fromisoformat(normalized).timestamp()
    except ValueError:
        return False, f"invalid timestamp format: {timestamp}"

    age_seconds = abs(time.time() - event_time)
    if age_seconds > MAX_MESSAGE_AGE_SECONDS:
        return False, f"message too old age_seconds={age_seconds:.2f}"
    return True, "ok"


def handle_callback(request, secret, notify):
    raw_body = request.rfile.read(int(request.headers.get("Content-Length", "0")))

    if not secret:
        request.send_response(500)
        request.end_headers()
        return

    signature_valid, signature_reason = is_valid_signature(request.headers, raw_body, secret)
    if not signature_valid:
        print(
            json.dumps(
                {
                    "verification_error": "invalid_signature",
                    "reason": signature_reason,
                }
            ),
            flush=True,
        )
        request.send_response(403)
        request.end_headers()
        return

    message_recent, recent_reason = is_recent_message(request.headers)
    if not message_recent:
        print(
            json.dumps(
                {
                    "verification_error": "stale_message",
                    "reason": recent_reason,
                }
            ),
            flush=True,
        )
        request.send_response(403)
        request.end_headers()
        return

    message_id = request.headers.get(MESSAGE_ID_HEADER)
    if message_id in request.seen_message_ids:
        request.send_response(204)
        request.end_headers()
        return
    request.seen_message_ids.add(message_id)

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except json.JSONDecodeError:
        request.send_response(400)
        request.end_headers()
        return

    message_type = request.headers.get(MESSAGE_TYPE_HEADER, "")

    if message_type == "webhook_callback_verification":
        challenge = payload.get("challenge", "").encode("utf-8")
        request.send_response(200)
        request.send_header("Content-Type", "text/plain")
        request.send_header("Content-Length", str(len(challenge)))
        request.end_headers()
        request.wfile.write(challenge)
        return

    if message_type == "revocation":
        print(
            json.dumps(
                {
                    "revoked": True,
                    "subscription_type": payload.get("subscription", {}).get("type"),
                    "status": payload.get("subscription", {}).get("status"),
                }
            )
        )
        request.send_response(204)
        request.end_headers()
        return

    if message_type != "notification":
        request.send_response(204)
        request.end_headers()
        return

    notify({**payload, "message_id": message_id})
    request.send_response(204)
    request.end_headers()
