import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from app.auth import verify_with_jwks

ISS = "https://example-project.supabase.co/auth/v1"


class FakeJwks:
    """Stands in for PyJWKClient: returns our test public key."""

    def __init__(self, public_key):
        self.public_key = public_key

    def get_signing_key_from_jwt(self, _token):
        return type("K", (), {"key": self.public_key})()


@pytest.fixture
def keys():
    priv = ec.generate_private_key(ec.SECP256R1())
    return priv, FakeJwks(priv.public_key())


def make(priv, **over):
    claims = {"sub": "user-1", "aud": "authenticated", "iss": ISS, "role": "authenticated", "exp": int(time.time()) + 600, "email": "a@x.com"}
    claims.update(over)
    return jwt.encode(claims, priv, algorithm="ES256", headers={"kid": "k1"})


def test_valid_token(keys):
    priv, jwks = keys
    assert verify_with_jwks(make(priv), jwks, ISS)["sub"] == "user-1"


@pytest.mark.parametrize(
    "over, err",
    [
        ({"exp": int(time.time()) - 120}, jwt.ExpiredSignatureError),
        ({"aud": "anon"}, jwt.InvalidAudienceError),
        ({"iss": "https://evil.example/auth/v1"}, jwt.InvalidIssuerError),
    ],
)
def test_rejects_bad_claims(keys, over, err):
    priv, jwks = keys
    with pytest.raises(err):
        verify_with_jwks(make(priv, **over), jwks, ISS)


def test_rejects_token_signed_by_another_key(keys):
    _, jwks = keys
    other = ec.generate_private_key(ec.SECP256R1())
    with pytest.raises(jwt.InvalidSignatureError):
        verify_with_jwks(make(other), jwks, ISS)
