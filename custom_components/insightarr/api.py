"""Read-only Insightarr client. Keep credentials and server responses out of errors."""
import asyncio
import re

from aiohttp import ClientError, ClientSSLError
from yarl import URL

DOMAIN = "insightarr"


class Problem(Exception):
    """Fixed, safe translation key."""


def endpoint(raw):
    try:
        url = URL(raw.strip())
        if (url.scheme != "https" or not url.host or url.user is not None or url.password is not None
                or url.query_string or url.fragment or not url.port):
            raise ValueError
        return str(url).rstrip("/")
    except (ValueError, UnicodeError):
        raise Problem("invalid_url") from None


class Client:
    def __init__(self, session, url, key):
        self.session = session
        self.url = endpoint(url)
        if not re.fullmatch(r"ia_[a-zA-Z0-9_-]{43}", key):
            raise Problem("invalid_auth")
        self._key = key

    async def get(self, path, **params):
        try:
            async with asyncio.timeout(10), self.session.get(
                f"{self.url}/api/v1/{path}", params=params, allow_redirects=False,
                headers={"Authorization": f"Bearer {self._key}"},
            ) as response:
                if response.status == 401:
                    raise Problem("invalid_auth")
                if response.status == 403:
                    raise Problem("permissions")
                if response.status == 404:
                    raise Problem("unsupported")
                if response.status != 200 and not (response.status == 503 and path == "health"):
                    raise Problem("cannot_connect")
                data = await response.json()
                if not isinstance(data, dict) or type(data.get("generatedAt")) is not int:
                    raise Problem("unsupported")
                return data
        except ClientSSLError:
            raise Problem("certificate") from None
        except (ClientError, TimeoutError, ValueError):
            raise Problem("cannot_connect") from None

    async def inventory(self):
        rows = {}
        page = await self.get("services", names="true", limit=100, offset=0)
        installation = page.get("installation")
        scopes = page.get("scopes")
        if (not isinstance(installation, str) or not re.fullmatch("[0-9a-f]{32}", installation)
                or not isinstance(scopes, list) or not all(isinstance(s, str) for s in scopes)):
            raise Problem("unsupported")
        if not {"status", "services"}.issubset(scopes):
            raise Problem("permissions")
        total = page.get("total")
        if type(total) is not int or total < 0:
            raise Problem("unsupported")
        while True:
            items = page.get("items")
            if (page.get("offset") != len(rows) or not isinstance(items, list)
                    or page.get("total") != total or page.get("installation") != installation
                    or page.get("scopes") != scopes):
                raise Problem("cannot_connect")
            for row in items:
                if not isinstance(row, dict) or type(row.get("id")) is not int or row["id"] in rows:
                    raise Problem("unsupported")
                rows[row["id"]] = row
            if len(rows) == total:
                return installation, set(scopes), rows
            if not items or len(rows) > total:
                raise Problem("cannot_connect")
            page = await self.get("services", names="true", limit=100, offset=len(rows))

    async def snapshot(self, expected):
        installation, scopes, services = await self.inventory()
        if expected != installation:
            raise Problem("wrong_installation")
        summary = await self.get("status")
        extra = {}
        for scope, path in (("alerts","alerts"), ("health","health"), ("scheduling","scheduling/status")):
            if scope in scopes:
                try:
                    extra[scope] = await self.get(path, **({"limit": 1} if scope == "alerts" else {}))
                except Problem as ex:
                    if str(ex) == "invalid_auth":
                        raise
                    # An independent endpoint failure must not retain old measurements.
        return services, summary, extra
