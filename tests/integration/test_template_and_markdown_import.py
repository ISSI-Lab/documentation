"""Integration tests for ADR-0016: Template Upload Syntax & Markdown-to-Form Import.

Run against a live DocForge server:
    python3 tests/integration/test_template_and_markdown_import.py
"""

import os
import sys
import urllib.request
import urllib.error
import json

BASE_URL = os.environ.get("DOCFORGE_API_URL", "http://localhost:3939/api/v1")


def request(method, path, body=None, token=None):
    url = f"{BASE_URL}{path}"
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req) as resp:
            ctype = resp.headers.get("Content-Type", "")
            raw = resp.read().decode("utf-8")
            return resp.status, (json.loads(raw) if "application/json" in ctype else raw)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw


def login(username="alice", password="password123"):
    status, data = request("POST", "/auth/login", {"username": username, "password": password})
    assert status == 200, f"Login failed ({status}): {data}"
    return data["token"], data["user"]


def test_template_import_requires_explicit_type(token):
    bad_md = """---
title: Missing Type Template
---

## 1. Executive Summary
Some description without explicit type directive.
"""
    status, res = request(
        "POST",
        "/templates/parse-import",
        {"content": bad_md, "filename": "bad.template.md"},
        token=token,
    )
    assert status == 200, f"Expected 200 dry-run response, got {status}: {res}"
    assert res["valid"] is False, "Expected invalid when explicit type directive is missing"
    assert len(res["errors"]) >= 1
    assert "type" in res["errors"][0]["message"].lower()


def test_template_import_export_and_document_matching(token):
    good_md = """---
schema_version: 1
title: Import Test Postmortem
description: Automated test blueprint
category: Operations
tags: [test, sre]
---

## 1. Policy <!-- @id: policy | type: pure_markdown -->
All incidents require follow-up.

## 2. Severity <!-- @id: severity | type: select | required: true | options: [Sev-1, Sev-2, Sev-3] | default: Sev-1 -->

## 3. Summary <!-- @id: summary | type: markdown | required: true -->

## 4. Iterations <!-- @id: iterations | type: iteration_container -->
<!-- @child type: key_value | key: Reason | description: Root cause -->
<!-- @child type: key_value | key: Todo | description: Action item -->
<!-- @child type: key_value | key: Response | description: Outcome -->
"""
    status, parsed = request(
        "POST",
        "/templates/parse-import",
        {"content": good_md, "filename": "postmortem.template.md"},
        token=token,
    )
    assert status == 200 and parsed["valid"] is True, f"Parse failed: {parsed}"

    # Create template
    status, tpl = request(
        "POST",
        "/templates",
        {**parsed["template"], "visibility": "private", "organization_id": None},
        token=token,
    )
    assert status == 201, f"Create template failed ({status}): {tpl}"
    tpl_id = tpl["id"]

    try:
        # Export round-trip
        status, exported_md = request("GET", f"/templates/{tpl_id}/export?format=md", token=token)
        assert status == 200 and "type: iteration_container" in exported_md

        # Blank form export
        status, blank_form = request("GET", f"/templates/{tpl_id}/export?format=blank_form", token=token)
        assert status == 200 and f"template_id: {tpl_id}" in blank_form

        # Messy markdown import preview with missing, extra, and extra iteration key
        messy_doc = f"""---
template_id: {tpl_id}
title: API Outage
tags: [sev-1]
---

## Summary
Gateway returned 502 for 10 minutes.

## Iterations

### Iteration #1
- **Reason:** Pool exhausted
- **Todo:** Restart workers
- **Response:** Recovered
- **Owner:** Alice

## Completely Extra Section
Preserved as unmapped section without blocking save.
"""
        status, preview = request(
            "POST",
            "/documents/import-preview",
            {"content": messy_doc, "template_id": tpl_id},
            token=token,
        )
        assert status == 200, f"Preview failed ({status}): {preview}"
        assert any(m["element_id"] == "summary" for m in preview["matched"])
        assert any(m["element_id"] == "severity" and m["status"] == "missing_required" for m in preview["missing"])
        assert any(ex["heading"] == "Completely Extra Section" for ex in preview["extra"])
        assert any(u["reason"] == "extra_iteration_key" for u in preview["unmapped_sections"])

        # Saving document with non-empty unmapped_sections succeeds (non-blocking)
        status, doc = request(
            "POST",
            "/documents",
            {
                "title": "API Outage",
                "template_id": tpl_id,
                "document_type": "personal",
                "elements_data": preview["elements_data"],
                "unmapped_sections": preview["unmapped_sections"],
            },
            token=token,
        )
        assert status == 201, f"Save with unmapped_sections failed ({status}): {doc}"
        assert len(doc.get("unmapped_sections", [])) >= 2

        # Clean up doc
        request("DELETE", f"/documents/{doc['id']}", token=token)
    finally:
        request("DELETE", f"/templates/{tpl_id}", token=token)


def main():
    token, _ = login()
    test_template_import_requires_explicit_type(token)
    test_template_import_export_and_document_matching(token)
    print("All template and markdown import integration tests passed.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        sys.exit(1)
