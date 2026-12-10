from os import getenv

from dotenv import load_dotenv
from fastapi import FastAPI, Depends, HTTPException
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from uvicorn import run

from mitre_attack_connector import fetch_tactics, fetch_data_sources
from utils import verify_jwt

load_dotenv()
AUTH_KEY = getenv("AUTH_KEY")

app = FastAPI()
security = HTTPBearer()


def authenticate(authorization: HTTPAuthorizationCredentials = Depends(security)):
    try:
        verify_jwt(authorization.credentials, AUTH_KEY)
    except Exception:
        raise HTTPException(status_code=401)


@app.get("/mitre_attack_tactics")
def mitre_attack_tactics(_: None = Depends(authenticate)):
    tactics = fetch_tactics()
    if tactics is None:
        raise HTTPException(status_code=502, detail="Failed to fetch MITRE ATT&CK tactics.")
    return tactics


@app.get("/mitre_attack_data_sources")
def mitre_attack_data_sources(_: None = Depends(authenticate)):
    data_sources = fetch_data_sources()
    if data_sources is None:
        raise HTTPException(status_code=502, detail="Failed to fetch MITRE ATT&CK data sources.")
    return data_sources


if __name__ == "__main__":
    # TLS inside the Docker network when the service certificate is mounted
    # (docker/tls/gen-internal-certs.sh). Without it: plain HTTP (local dev).
    cert, key = getenv("INTERNAL_TLS_CERT"), getenv("INTERNAL_TLS_KEY")
    tls = {"ssl_certfile": cert, "ssl_keyfile": key} if cert and key else {}
    run(app, host=getenv("HOST", "127.0.0.1"), port=3001, **tls)
