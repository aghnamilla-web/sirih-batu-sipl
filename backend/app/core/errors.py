"""API error type and the error body {code, message, detail} (PRD 2.4.4)."""
from __future__ import annotations

from typing import Any

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class ApiError(Exception):
    def __init__(self, status_code: int, code: str, message: str, detail: Any = None,
                 headers: dict[str, str] | None = None):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.detail = detail
        self.headers = headers


def error_body(code: str, message: str, detail: Any = None) -> dict:
    body = {"code": code, "message": message}
    if detail is not None:
        body["detail"] = detail
    return body


async def api_error_handler(_: Request, exc: ApiError) -> JSONResponse:
    return JSONResponse(error_body(exc.code, exc.message, exc.detail), status_code=exc.status_code,
                        headers={"Cache-Control": "no-store", **(exc.headers or {})})


async def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    errors = [{"loc": list(e.get("loc", [])), "msg": e.get("msg"), "type": e.get("type")} for e in exc.errors()]
    if request.url.path.endswith("/inspect"):
        body = error_body("INVALID_COORDINATE",
                          "Koordinat tidak valid. lat harus -90..90 dan lon harus -180..180.", errors)
    else:
        body = error_body("INVALID_PARAMETER", "Parameter permintaan tidak valid.", errors)
    return JSONResponse(body, status_code=422, headers={"Cache-Control": "no-store"})
