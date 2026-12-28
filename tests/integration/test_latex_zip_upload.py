#!/usr/bin/env python3
"""Integration test for LaTeX editor ZIP auto-unzip, conflict renaming (_copy),
and single .tex / LaTeX-related / binary file uploads.
"""

import base64
import io
import json
import os
import urllib.error
import urllib.request
import zipfile

BASE_URL = os.environ.get("API_BASE_URL", "http://localhost:5000/api/v1")


class Response:
    def __init__(self, status_code, body_bytes):
        self.status_code = status_code
        self.text = body_bytes.decode("utf-8", errors="replace") if body_bytes else ""

    def json(self):
        return json.loads(self.text) if self.text else {}


def request_json(method, path, body=None, token=None):
    url = f"{BASE_URL}{path}"
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return Response(resp.status, resp.read())
    except urllib.error.HTTPError as e:
        return Response(e.code, e.read())


def request_multipart(path, filename, file_bytes, content_type, fields=None, token=None):
    boundary = "----DocForgeLatexZipTestBoundary"
    parts = []
    for k, v in (fields or {}).items():
        if v is None:
            continue
        parts.append(
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="{k}"\r\n\r\n'
            f"{v}\r\n".encode("utf-8")
        )
    parts.append(
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="file"; filename="{filename}"\r\n'
        f"Content-Type: {content_type}\r\n\r\n".encode("utf-8")
        + file_bytes
        + b"\r\n"
    )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    body = b"".join(parts)

    headers = {
        "Content-Type": f"multipart/form-data; boundary={boundary}",
        "Content-Length": str(len(body)),
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"

    req = urllib.request.Request(f"{BASE_URL}{path}", data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            return Response(resp.status, resp.read())
    except urllib.error.HTTPError as e:
        return Response(e.code, e.read())


def build_zip(entries):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for name, data in entries.items():
            zf.writestr(name, data)
    return buf.getvalue()


def run():
    print("=== Testing LaTeX Editor ZIP Auto-Unzip & File Uploads ===")

    login_resp = request_json("POST", "/auth/login", {"usernameOrEmail": "demo_organizer", "password": "Password123!"})
    if login_resp.status_code != 200:
        login_resp = request_json("POST", "/auth/login", {"usernameOrEmail": "demo_user", "password": "Password123!"})
    assert login_resp.status_code == 200, f"Login failed: {login_resp.text}"
    token = login_resp.json()["token"]
    print("✓ Authenticated")

    tpl_resp = request_json("GET", "/templates", token=token)
    assert tpl_resp.status_code == 200 and len(tpl_resp.json()) > 0, f"Get templates failed: {tpl_resp.text}"
    tpl_id = tpl_resp.json()[0]["id"]

    create_doc_resp = request_json("POST", "/documents", {
        "title": "LaTeX ZIP Upload Test",
        "template_id": tpl_id,
        "format": "latex",
        "tags": ["test", "latex-zip"],
    }, token=token)
    assert create_doc_resp.status_code in (200, 201), f"Create doc failed: {create_doc_resp.text}"
    doc_id = create_doc_resp.json()["id"]
    print(f"✓ Created LaTeX doc: {doc_id}")

    try:
        # 1. ZIP with only assets (no .tex file allowed!)
        assets_zip = build_zip({
            "figures/plot.png": b"\x89PNG\r\n\x1a\nfake-plot",
            "figures/logo.svg": b"<svg></svg>",
            "__MACOSX/._plot.png": b"junk",
            ".DS_Store": b"junk",
        })
        r1 = request_multipart(
            f"/documents/{doc_id}/latex/upload",
            "assets_only.zip",
            assets_zip,
            "application/zip",
            token=token,
        )
        assert r1.status_code == 201, f"Assets-only zip upload failed: {r1.text}"
        d1 = r1.json()
        assert d1["unzipped"] is True
        assert len(d1["created_docs"]) == 0
        assert len(d1["created_files"]) == 2
        assert d1["skipped_count"] >= 2
        assert any(f["path"] == "figures/plot.png" for f in d1["created_files"])
        print("✓ Assets-only ZIP auto-unzipped and skipped __MACOSX/dotfiles")

        # 2. Mixed ZIP with .tex, .bib, nested folder, and conflict with existing main.tex + figures/plot.png
        mixed_zip = build_zip({
            "main.tex": "\\documentclass{article}\n\\begin{document}Uploaded\\end{document}\n",
            "refs.bib": "@article{key,title={Test}}\n",
            "sections/sub/intro.tex": "\\section{Intro}\nHello.\n",
            "figures/plot.png": b"\x89PNG\r\n\x1a\nplot-v2",
        })
        r2 = request_multipart(
            f"/documents/{doc_id}/latex/upload",
            "bundle.zip",
            mixed_zip,
            "application/zip",
            token=token,
        )
        assert r2.status_code == 201, f"Mixed zip upload failed: {r2.text}"
        d2 = r2.json()
        assert d2["unzipped"] is True
        assert d2["renamed_count"] == 2, f"Expected 2 renamed files, got {d2}"
        doc_paths = {d["path"] for d in d2["created_docs"]}
        file_paths = {f["path"] for f in d2["created_files"]}
        assert "main_copy.tex" in doc_paths, f"Expected main_copy.tex in {doc_paths}"
        assert "refs.bib" in doc_paths, f"Expected refs.bib in {doc_paths}"
        assert "sections/sub/intro.tex" in doc_paths, f"Expected sections/sub/intro.tex in {doc_paths}"
        assert "figures/plot_copy.png" in file_paths, f"Expected figures/plot_copy.png in {file_paths}"
        print("✓ Mixed ZIP extracted .tex/.bib to docs, preserved nesting, renamed conflicts with _copy")

        # 3. Third conflict gets _copy_2
        r3 = request_multipart(
            f"/documents/{doc_id}/latex/upload",
            "bundle_again.zip",
            build_zip({"main.tex": "\\section{Third}\n"}),
            "application/zip",
            token=token,
        )
        assert r3.status_code == 201, f"Third zip upload failed: {r3.text}"
        assert r3.json()["created_docs"][0]["path"] == "main_copy_2.tex"
        print("✓ Subsequent conflict renamed to main_copy_2.tex")

        # 4. Upload ZIP targeting a specific folder
        fld_resp = request_json("POST", f"/documents/{doc_id}/latex/folder", {"name": "appendix"}, token=token)
        assert fld_resp.status_code == 201, f"Create folder failed: {fld_resp.text}"
        fld_id = fld_resp.json()["id"]

        r4 = request_multipart(
            f"/documents/{doc_id}/latex/upload",
            "appendix_pack.zip",
            build_zip({
                "extra.tex": "\\section{Extra}\n",
                "img/diag.png": b"\x89PNG\r\n\x1a\ndiag",
            }),
            "application/zip",
            fields={"folder_id": fld_id},
            token=token,
        )
        assert r4.status_code == 201, f"Folder-targeted zip upload failed: {r4.text}"
        d4 = r4.json()
        assert any(d["path"] == "appendix/extra.tex" and d["folder_id"] == fld_id for d in d4["created_docs"])
        assert any(f["path"] == "appendix/img/diag.png" for f in d4["created_files"])
        print("✓ ZIP uploaded to target folder extracted under that folder")

        # 5. Single .tex and .bib uploads land in editable latex_docs
        r5 = request_multipart(
            f"/documents/{doc_id}/latex/upload",
            "chapter.tex",
            b"\\section{Chapter}\n",
            "application/x-tex",
            fields={"folder_id": fld_id},
            token=token,
        )
        assert r5.status_code == 201, f"Single .tex upload failed: {r5.text}"
        d5 = r5.json()
        assert d5["entity_type"] == "doc"
        assert d5["path"] == "appendix/chapter.tex"

        r5_dup = request_multipart(
            f"/documents/{doc_id}/latex/upload",
            "chapter.tex",
            b"\\section{Chapter Copy}\n",
            "application/x-tex",
            fields={"folder_id": fld_id},
            token=token,
        )
        assert r5_dup.status_code == 201
        assert r5_dup.json()["path"] == "appendix/chapter_copy.tex"
        print("✓ Single .tex upload saved as editable doc and duplicate renamed with _copy")

        # 6. Legacy JSON base64 upload still works for binary assets
        r6 = request_json("POST", f"/documents/{doc_id}/latex/upload", {
            "name": "legacy.png",
            "folder_id": fld_id,
            "data_base64": base64.b64encode(b"legacy-png-bytes").decode("utf-8"),
            "mime_type": "image/png",
        }, token=token)
        assert r6.status_code == 201, f"Legacy JSON upload failed: {r6.text}"
        assert r6.json()["path"] == "appendix/legacy.png"
        assert r6.json()["entity_type"] == "file"
        print("✓ Legacy JSON base64 binary upload still works")

        # 7. Corrupted and empty ZIP return 400
        r7_bad = request_multipart(
            f"/documents/{doc_id}/latex/upload",
            "corrupt.zip",
            b"not-a-zip-file",
            "application/zip",
            token=token,
        )
        assert r7_bad.status_code == 400, f"Expected 400 for corrupt zip, got {r7_bad.status_code}"

        r7_empty = request_multipart(
            f"/documents/{doc_id}/latex/upload",
            "empty.zip",
            build_zip({".DS_Store": b"ignored"}),
            "application/zip",
            token=token,
        )
        assert r7_empty.status_code == 400, f"Expected 400 for empty zip, got {r7_empty.status_code}"
        print("✓ Corrupted and empty ZIPs cleanly rejected with HTTP 400")

        # 8. Confirm workspace state
        ws = request_json("GET", f"/documents/{doc_id}/latex", token=token).json()
        assert any(d["path"] == "main.tex" for d in ws["docs"])
        assert any(d["path"] == "main_copy.tex" for d in ws["docs"])
        assert any(d["path"] == "main_copy_2.tex" for d in ws["docs"])
        assert any(d["path"] == "refs.bib" for d in ws["docs"])
        assert any(f["path"] == "figures/plot.png" for f in ws["files"])
        assert any(f["path"] == "figures/plot_copy.png" for f in ws["files"])
        assert any(f["path"] == "appendix/legacy.png" for f in ws["files"])
        print("✓ Final workspace state verified")

        # 9. Verify syntax check compiles single .bib / .tex upload cleanly via /compile
        c_resp = request_json("POST", f"/documents/{doc_id}/latex/compile", {}, token=token)
        assert c_resp.status_code == 200 and c_resp.json().get("success"), f"Compile failed: {c_resp.text}"
        print("✓ LaTeX project still compiles cleanly to PDF after ZIP and .tex uploads")

    finally:
        request_json("DELETE", f"/documents/{doc_id}", token=token)
        print("✓ Cleaned up test document")

    print("\nALL LATEX ZIP UPLOAD TESTS PASSED SUCCESSFULLY!")


if __name__ == "__main__":
    run()
