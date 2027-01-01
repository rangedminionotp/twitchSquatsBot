"""Shared one-way lookup keys for opaque tokens."""
import hashlib


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()
