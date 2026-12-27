"""Run via: Get-Content deploy/render/test-scram.py -Raw | docker exec -i sahayak-render-proof-web python -
Synthetic-only verifier and SQL parameter proof (no real secret values).
"""
import asyncio
import base64
import hashlib
import hmac

from bootstrap import generated_secret, password_literal, scram_password

password = "FictionalQA2026_" + "z" * 40
salt = bytes(range(16))
verifier = scram_password(password, salt=salt)
algo, work, keys = verifier.split("$")
count, encoded_salt = work.split(":")
stored, server = keys.split(":")
assert algo == "SCRAM-SHA-256"
assert int(count) == 4096
assert base64.b64decode(encoded_salt) == salt
derived = hashlib.pbkdf2_hmac("sha256", password.encode("ascii"), salt, 4096)
client_key = hmac.new(derived, b"Client Key", hashlib.sha256).digest()
assert base64.b64decode(stored) == hashlib.sha256(client_key).digest()
assert base64.b64decode(server) == hmac.new(derived, b"Server Key", hashlib.sha256).digest()
assert scram_password(password) != scram_password(password)
for bad in ("short", "x"*31, "x"*32+" ", "తెలుగు"*20):
    assert not generated_secret(bad)
    try:
        scram_password(bad)
    except RuntimeError:
        pass
    else:
        raise AssertionError("invalid credential accepted")

class RecordingSQL:
    def __init__(self):
        self.statement = []
    async def fetchval(self, query, parameter):
        self.statement.append((query, parameter))
        return "'" + parameter + "'"

recording = RecordingSQL()
literal = asyncio.run(password_literal(recording, password))
assert len(recording.statement) == 1
query, parameter = recording.statement[0]
assert query == "SELECT quote_literal($1::text)"
assert parameter.startswith("SCRAM-SHA-256$")
assert password not in query and password not in parameter and password not in literal
# Bootstrap uses only this literal for CREATE/ALTER ROLE; no plaintext in their SQL inputs.
for command in ("CREATE ROLE sahayak_app LOGIN PASSWORD ", "ALTER ROLE sahayak_app PASSWORD "):
    assert password not in command + literal
print("SCRAM verifier, random salt, invalid password and no plaintext SQL parameter: passed")
