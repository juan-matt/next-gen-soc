from datetime import datetime

from jwt import decode


def verify_jwt(token: str, secret_key: str):
    return decode(token, secret_key, algorithms=["HS256"])


def get_timestamp():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")
