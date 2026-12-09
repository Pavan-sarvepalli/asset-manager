"""Exercise the disposable Compose stack using a synthetic asset."""
import http.cookiejar
import json
import os
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request, build_opener
from uuid import uuid4


def main():
    base_url = os.getenv("SMOKE_BASE_URL", "http://127.0.0.1:8090").rstrip("/")
    client = build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def request(path, method="GET", data=None):
        body = json.dumps(data).encode() if data is not None else None
        return client.open(Request(
            base_url + path, data=body, method=method,
            headers={"Content-Type": "application/json"},
        ), timeout=10)

    with request("/") as response:
        if response.status != 200:
            raise RuntimeError("The frontend did not return HTTP 200")

    try:
        with request("/api/assets"):
            raise RuntimeError("Anonymous access was accepted")
    except HTTPError as error:
        if error.code != 401:
            raise

    with request("/api/login", "POST", {
        "username": os.environ["SMOKE_USERNAME"],
        "password": os.environ["SMOKE_PASSWORD"],
    }) as response:
        if response.status != 200:
            raise RuntimeError("Login did not return HTTP 200")

    name = f"Smoke asset {uuid4()}"
    with request("/api/assets", "POST", {"name": name}) as response:
        asset_id = json.load(response)["id"]

    asset_path = f"/api/assets/{asset_id}"
    try:
        with request(asset_path + "/assign", "POST", {"user_name": "Smoke assignee"}) as response:
            if json.load(response)["current_user"] != "Smoke assignee":
                raise RuntimeError("The asset assignment did not persist")
        with request(asset_path + "/history") as response:
            history = json.load(response)
            if not history or history[0]["user_name"] != "Smoke assignee":
                raise RuntimeError("The assignment is missing from history")
    finally:
        with request(asset_path, "DELETE"):
            pass
    print("Frontend, anonymous access denial, login, asset creation, assignment, and history passed.")


if __name__ == "__main__":
    main()
