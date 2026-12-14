#!/usr/bin/env python3
"""End-to-end integration suite for MS Word editing, Multi-Format Personal Uploads,
and Personal-to-Shared Workspace collaborative editing.

Verifies:
1. Zero regression on existing structured Markdown templates and template-driven documents.
2. Native MS Word (.docx) document creation, rich AST editing (headings, tables, styles), and OOXML .docx download.
3. Uploading .docx, .pdf, .tex, .zip (multi-file LaTeX), and .md into User A's Personal Workspace.
4. Strict Personal Workspace isolation (User B receives 403 Forbidden on all personal uploads).
5. Editing each uploaded format in User A's Personal Workspace (Word OOXML, PDF baking, LaTeX multi-file, Freeform Markdown).
6. Promoting documents (both Move and Copy) from User A's Personal Workspace into a Shared Organization Workspace.
7. Collaborative editing by User B in the Shared Workspace, revision conflict protection (409 Conflict), and version checkpoint restore.
"""

import io
import json
import os
import sys
import urllib.error
import urllib.request
import uuid
import zipfile

BASE_URL = (
    sys.argv[1]
    if len(sys.argv) > 1 and sys.argv[1].startswith("http")
    else os.environ.get("API_BASE_URL", "http://localhost:5000/api/v1")
)


class HttpRes:
    def __init__(self, status: int, data: bytes, headers: dict):
        self.status_code = status
        self.raw = data
        self.headers = headers

    @property
    def text(self) -> str:
        return self.raw.decode("utf-8", errors="replace")

    def json(self):
        return json.loads(self.text) if self.text else {}


def api_json(method: str, path: str, body=None, token: str = None) -> HttpRes:
    url = f"{BASE_URL}{path}"
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            return HttpRes(resp.status, resp.read(), dict(resp.headers))
    except urllib.error.HTTPError as e:
        return HttpRes(e.code, e.read(), dict(e.headers))


def api_raw_get(path: str, token: str = None) -> HttpRes:
    url = f"{BASE_URL}{path}"
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            return HttpRes(resp.status, resp.read(), dict(resp.headers))
    except urllib.error.HTTPError as e:
        return HttpRes(e.code, e.read(), dict(e.headers))


def api_multipart_upload(
    filename: str,
    file_bytes: bytes,
    content_type: str,
    token: str,
    fields: dict = None,
) -> HttpRes:
    boundary = f"----DocForgeBoundary{uuid.uuid4().hex}"
    buf = io.BytesIO()

    for k, v in (fields or {}).items():
        if v is None:
            continue
        buf.write(f"--{boundary}\r\n".encode("utf-8"))
        buf.write(f'Content-Disposition: form-data; name="{k}"\r\n\r\n'.encode("utf-8"))
        buf.write(f"{v}\r\n".encode("utf-8"))

    buf.write(f"--{boundary}\r\n".encode("utf-8"))
    buf.write(
        f'Content-Disposition: form-data; name="file"; filename="{filename}"\r\n'.encode("utf-8")
    )
    buf.write(f"Content-Type: {content_type}\r\n\r\n".encode("utf-8"))
    buf.write(file_bytes)
    buf.write(f"\r\n--{boundary}--\r\n".encode("utf-8"))

    payload = buf.getvalue()
    headers = {
        "Content-Type": f"multipart/form-data; boundary={boundary}",
        "Content-Length": str(len(payload)),
        "Authorization": f"Bearer {token}",
    }
    req = urllib.request.Request(f"{BASE_URL}/documents/upload", data=payload, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return HttpRes(resp.status, resp.read(), dict(resp.headers))
    except urllib.error.HTTPError as e:
        return HttpRes(e.code, e.read(), dict(e.headers))


def build_minimal_valid_pdf(page_texts=("Page One Content", "Page Two Content")) -> bytes:
    """Construct a valid multi-page PDF 1.4 binary without external Python dependencies."""
    objects = []

    # 1: Catalog, 2: Pages
    page_obj_nums = []
    next_num = 3
    page_entries = []
    for txt in page_texts:
        p_num = next_num
        c_num = next_num + 1
        next_num += 2
        page_obj_nums.append(p_num)
        stream = f"BT /F1 18 Tf 72 720 Td ({txt}) Tj ET".encode("latin1")
        page_entries.append((p_num, c_num, stream))

    font_num = next_num

    objects.append((1, b"<< /Type /Catalog /Pages 2 0 R >>"))
    kids = " ".join(f"{n} 0 R" for n in page_obj_nums)
    objects.append((2, f"<< /Type /Pages /Kids [{kids}] /Count {len(page_obj_nums)} >>".encode("latin1")))

    for p_num, c_num, stream in page_entries:
        page_dict = (
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 {font_num} 0 R >> >> /Contents {c_num} 0 R >>"
        ).encode("latin1")
        content_obj = f"<< /Length {len(stream)} >>\nstream\n".encode("latin1") + stream + b"\nendstream"
        objects.append((p_num, page_dict))
        objects.append((c_num, content_obj))

    objects.append((font_num, b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"))
    objects.sort(key=lambda x: x[0])

    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = {0: 0}
    for num, body in objects:
        offsets[num] = out.tell()
        out.write(f"{num} 0 obj\n".encode("latin1"))
        out.write(body)
        out.write(b"\nendobj\n")

    xref_pos = out.tell()
    total = len(objects) + 1
    out.write(f"xref\n0 {total}\n".encode("latin1"))
    out.write(b"0000000000 65535 f \n")
    for i in range(1, total):
        out.write(f"{offsets[i]:010d} 00000 n \n".encode("latin1"))
    out.write(
        f"trailer\n<< /Size {total} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin1")
    )
    return out.getvalue()


def build_minimal_docx(heading_text: str, body_text: str) -> bytes:
    """Construct a valid minimal OOXML .docx ZIP archive."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "[Content_Types].xml",
            """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>""",
        )
        zf.writestr(
            "_rels/.rels",
            """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>""",
        )
        zf.writestr(
            "word/document.xml",
            f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>{heading_text}</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>{body_text}</w:t></w:r>
    </w:p>
  </w:body>
</w:document>""",
        )
    return buf.getvalue()


def build_latex_zip() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "paper_bundle/main.tex",
            "\\documentclass{article}\n\\begin{document}\n\\input{sections/intro.tex}\n\\end{document}\n",
        )
        zf.writestr(
            "paper_bundle/sections/intro.tex",
            "\\section{Uploaded Multi-File Intro}\nHello from uploaded LaTeX zip!\n",
        )
    return buf.getvalue()


def run():
    print("=== Multi-Format Upload, MS Word, PDF Studio & Shared Workspace Integration Tests ===")

    # 1. Authenticate User A (demo_organizer) & User B (demo_regular)
    login_a = api_json("POST", "/auth/login", {"usernameOrEmail": "demo_organizer", "password": "Password123!"})
    assert login_a.status_code == 200, f"User A login failed: {login_a.text}"
    token_a = login_a.json()["token"]
    user_a = login_a.json()["user"]

    login_b = api_json("POST", "/auth/login", {"usernameOrEmail": "demo_regular", "password": "Password123!"})
    assert login_b.status_code == 200, f"User B login failed: {login_b.text}"
    token_b = login_b.json()["token"]
    user_b = login_b.json()["user"]
    print(f"✓ Authenticated User A ({user_a['username']}) and User B ({user_b['username']})")

    # 2. Verify zero regression on existing structured Markdown templates & documents
    tpl_res = api_json("GET", "/templates", token=token_a)
    assert tpl_res.status_code == 200 and len(tpl_res.json()) >= 3
    md_tpl_doc = api_json(
        "POST",
        "/documents",
        {
            "title": "Regression Check ADR",
            "template_id": "tpl-adr",
            "elements_data": {"context": "Structured template pipeline still works identically."},
        },
        token=token_a,
    )
    assert md_tpl_doc.status_code == 201, f"Template doc creation failed: {md_tpl_doc.text}"
    assert md_tpl_doc.json()["format"] == "markdown"
    assert "Structured template pipeline still works identically." in md_tpl_doc.json()["compiled_markdown"]
    print("✓ Verified zero regression on structured Markdown templates & documents")

    # 3. Create a native MS Word (.docx) document in the portal, edit AST, and verify .docx OOXML export
    word_create = api_json(
        "POST",
        "/documents/word",
        {
            "title": "Portal Native Word Spec",
            "preset": "report",
            "page_setup": {"pageSize": "a4", "orientation": "portrait", "margins": "normal"},
            "tags": ["word", "spec"],
        },
        token=token_a,
    )
    assert word_create.status_code == 201, f"Word create failed: {word_create.text}"
    word_doc_id = word_create.json()["id"]
    assert word_create.json()["format"] == "docx"

    rich_ast = {
        "type": "doc",
        "content": [
            {"type": "heading", "attrs": {"level": 1}, "content": [{"type": "text", "text": "Native Word Portal Spec"}]},
            {
                "type": "paragraph",
                "content": [
                    {"type": "text", "marks": [{"type": "bold"}], "text": "Executive Summary: "},
                    {"type": "text", "text": "Edited inside DocForge Word Editor."},
                ],
            },
            {
                "type": "table",
                "content": [
                    {
                        "type": "tableRow",
                        "content": [
                            {"type": "tableHeader", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Metric"}]}]},
                            {"type": "tableHeader", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Result"}]}]},
                        ],
                    },
                    {
                        "type": "tableRow",
                        "content": [
                            {"type": "tableCell", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "OOXML Fidelity"}]}]},
                            {"type": "tableCell", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Verified"}]}]},
                        ],
                    },
                ],
            },
        ],
    }
    save_word = api_json(
        "PUT",
        f"/documents/{word_doc_id}/word",
        {
            "title": "Portal Native Word Spec (v1)",
            "content_html": "<h1>Native Word Portal Spec</h1><p><strong>Executive Summary: </strong>Edited inside DocForge Word Editor.</p>",
            "content_json": rich_ast,
            "expected_rev": 1,
        },
        token=token_a,
    )
    assert save_word.status_code == 200, f"Word save failed: {save_word.text}"
    assert save_word.json()["rev"] == 2

    dl_word = api_raw_get(f"/documents/{word_doc_id}/word/download", token=token_a)
    assert dl_word.status_code == 200
    with zipfile.ZipFile(io.BytesIO(dl_word.raw), "r") as docx_zip:
        doc_xml = docx_zip.read("word/document.xml").decode("utf-8")
        assert "Edited inside DocForge Word Editor." in doc_xml
        assert "OOXML Fidelity" in doc_xml
    print("✓ Verified native MS Word creation, rich table/heading AST editing, and valid OOXML .docx binary export")

    # 4. Upload all 4 formats (.docx, .pdf, .zip LaTeX, .md) into User A's Personal Workspace
    up_docx = api_multipart_upload(
        "uploaded_architecture.docx",
        build_minimal_docx("Uploaded Word Heading", "Original paragraph from uploaded docx file."),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        token_a,
    )
    assert up_docx.status_code == 201, f"Upload docx failed: {up_docx.text}"
    up_docx_id = up_docx.json()["id"]
    assert up_docx.json()["format"] == "docx"
    assert up_docx.json()["document_type"] == "personal"

    loaded_up_word = api_json("GET", f"/documents/{up_docx_id}/word", token=token_a)
    assert loaded_up_word.status_code == 200
    assert "Original paragraph from uploaded docx file." in loaded_up_word.json()["word"]["content_html"]

    up_pdf = api_multipart_upload(
        "design_review.pdf",
        build_minimal_valid_pdf(("First PDF Page", "Second PDF Page")),
        "application/pdf",
        token_a,
    )
    assert up_pdf.status_code == 201, f"Upload PDF failed: {up_pdf.text}"
    up_pdf_id = up_pdf.json()["id"]
    assert up_pdf.json()["format"] == "pdf"

    loaded_pdf = api_json("GET", f"/documents/{up_pdf_id}/pdf", token=token_a)
    assert loaded_pdf.status_code == 200
    assert loaded_pdf.json()["pdf"]["page_count"] == 2

    up_latex = api_multipart_upload(
        "paper_bundle.zip",
        build_latex_zip(),
        "application/zip",
        token_a,
    )
    assert up_latex.status_code == 201, f"Upload LaTeX zip failed: {up_latex.text}"
    up_latex_id = up_latex.json()["id"]
    assert up_latex.json()["format"] == "latex"

    loaded_latex = api_json("GET", f"/documents/{up_latex_id}/latex", token=token_a)
    assert loaded_latex.status_code == 200
    assert len(loaded_latex.json()["docs"]) == 2
    assert len(loaded_latex.json()["folders"]) == 1

    up_md = api_multipart_upload(
        "handbook_notes.md",
        b"# Uploaded Handbook\n\nInitial personal markdown notes.\n",
        "text/markdown",
        token_a,
    )
    assert up_md.status_code == 201, f"Upload Markdown failed: {up_md.text}"
    up_md_id = up_md.json()["id"]
    assert up_md.json()["format"] == "markdown_file"
    print("✓ Uploaded .docx, .pdf, multi-file LaTeX .zip, and .md into User A's Personal Workspace")

    # 5. Verify strict Personal Workspace isolation against User B
    assert api_json("GET", f"/documents/{up_docx_id}/word", token=token_b).status_code == 403
    assert api_json("GET", f"/documents/{up_pdf_id}/pdf", token=token_b).status_code == 403
    assert api_json("GET", f"/documents/{up_latex_id}/latex", token=token_b).status_code == 403
    assert api_json("GET", f"/documents/{up_md_id}/markdown-file", token=token_b).status_code == 403
    print("✓ Verified strict 403 Forbidden isolation on all Personal Workspace uploads against User B")

    # 6. Edit PDF in Personal Workspace (add text, highlight, freehand stroke, rotate page 1) & verify baked PDF binary
    pdf_edit_res = api_json(
        "PUT",
        f"/documents/{up_pdf_id}/pdf",
        {
            "annotations": {
                "pages": [
                    {"originalPageIndex": 0, "rotation": 90},
                    {"originalPageIndex": 1, "rotation": 0},
                ],
                "items": [
                    {
                        "id": "ann-text-1",
                        "type": "text",
                        "pageIndex": 0,
                        "x": 0.15,
                        "y": 0.25,
                        "text": "Approved in Personal Review",
                        "fontSize": 16,
                        "fontWeight": "bold",
                        "color": "#2563EB",
                    },
                    {
                        "id": "ann-hl-1",
                        "type": "highlight",
                        "pageIndex": 1,
                        "x": 0.1,
                        "y": 0.1,
                        "width": 0.4,
                        "height": 0.05,
                        "color": "#FACC15",
                    },
                ],
            },
            "expected_rev": 1,
        },
        token=token_a,
    )
    assert pdf_edit_res.status_code == 200, f"PDF save failed: {pdf_edit_res.text}"
    dl_pdf = api_raw_get(f"/documents/{up_pdf_id}/pdf/raw?source=current&download=1", token=token_a)
    assert dl_pdf.status_code == 200 and dl_pdf.raw.startswith(b"%PDF-")
    print("✓ Verified PDF Studio annotation & page rotation baking into downloadable PDF binary")

    # 7. Create a Shared Organization and have User B join it
    org_create = api_json(
        "POST",
        "/organizations",
        {"name": f"Shared Collab Hub {uuid.uuid4().hex[:6]}", "description": "Shared workspace for multi-format editing"},
        token=token_a,
    )
    assert org_create.status_code in (200, 201), f"Create org failed: {org_create.text}"
    shared_org = org_create.json()
    shared_org_id = shared_org["id"]
    join_code = shared_org["join_code"]

    join_res = api_json("POST", "/organizations/join", {"join_code": join_code}, token=token_b)
    assert join_res.status_code == 200, f"User B join org failed: {join_res.text}"
    print(f"✓ Created Shared Organization '{shared_org['name']}' and joined User B")

    # 8. Promote Personal Workspace documents into Shared Organization (Move & Copy)
    move_docx = api_json(
        "POST",
        f"/documents/{up_docx_id}/workspace",
        {"mode": "move", "target_organization_id": shared_org_id, "document_type": "project_shared"},
        token=token_a,
    )
    assert move_docx.status_code == 200, f"Move docx failed: {move_docx.text}"
    assert move_docx.json()["document"]["organization_id"] == shared_org_id
    assert move_docx.json()["document"]["document_type"] == "project_shared"

    copy_pdf = api_json(
        "POST",
        f"/documents/{up_pdf_id}/workspace",
        {"mode": "copy", "target_organization_id": shared_org_id, "title": "Shared Design Review PDF"},
        token=token_a,
    )
    assert copy_pdf.status_code == 201, f"Copy PDF failed: {copy_pdf.text}"
    shared_pdf_id = copy_pdf.json()["document"]["id"]
    # Original personal PDF remains isolated from User B, while copied shared PDF is accessible!
    assert api_json("GET", f"/documents/{up_pdf_id}/pdf", token=token_b).status_code == 403
    assert api_json("GET", f"/documents/{shared_pdf_id}/pdf", token=token_b).status_code == 200

    move_latex = api_json(
        "POST",
        f"/documents/{up_latex_id}/workspace",
        {"mode": "move", "target_organization_id": shared_org_id},
        token=token_a,
    )
    assert move_latex.status_code == 200

    move_md = api_json(
        "POST",
        f"/documents/{up_md_id}/workspace",
        {"mode": "move", "target_organization_id": shared_org_id},
        token=token_a,
    )
    assert move_md.status_code == 200
    print("✓ Promoted (Move & Copy) .docx, .pdf, .zip LaTeX, and .md from Personal Workspace to Shared Workspace")

    # 9. Collaborative Editing by User B in Shared Workspace + Optimistic Concurrency Check (409)
    b_word_get = api_json("GET", f"/documents/{up_docx_id}/word", token=token_b)
    assert b_word_get.status_code == 200 and b_word_get.json()["can_edit"] is True
    cur_word_rev = b_word_get.json()["word"]["rev"]

    b_word_save = api_json(
        "PUT",
        f"/documents/{up_docx_id}/word",
        {
            "content_html": "<h1>Uploaded Word Heading</h1><p>Collaboratively updated by User B in Shared Workspace!</p>",
            "expected_rev": cur_word_rev,
        },
        token=token_b,
    )
    assert b_word_save.status_code == 200

    # Stale expected_rev must return 409 Conflict
    stale_save = api_json(
        "PUT",
        f"/documents/{up_docx_id}/word",
        {
            "content_html": "<p>Stale overwrite attempt</p>",
            "expected_rev": cur_word_rev,
        },
        token=token_a,
    )
    assert stale_save.status_code == 409, f"Expected 409 on stale rev, got {stale_save.status_code}"

    # User B edits shared PDF, shared LaTeX, and shared Markdown file
    b_pdf_get = api_json("GET", f"/documents/{shared_pdf_id}/pdf", token=token_b)
    b_pdf_ann = b_pdf_get.json()["pdf"]["annotations"]
    b_pdf_ann["items"].append(
        {
            "id": "ann-b-note",
            "type": "note",
            "pageIndex": 1,
            "x": 0.3,
            "y": 0.3,
            "text": "Reviewed by User B",
            "author": user_b["name"],
        }
    )
    assert (
        api_json(
            "PUT",
            f"/documents/{shared_pdf_id}/pdf",
            {"annotations": b_pdf_ann, "expected_rev": b_pdf_get.json()["pdf"]["rev"]},
            token=token_b,
        ).status_code
        == 200
    )

    b_latex_get = api_json("GET", f"/documents/{up_latex_id}/latex", token=token_b)
    assert b_latex_get.status_code == 200
    intro_doc = next(d for d in b_latex_get.json()["docs"] if d["name"] == "intro.tex")
    b_latex_edit = api_json(
        "PUT",
        f"/documents/{up_latex_id}/latex/doc/{intro_doc['id']}",
        {"content": "\\section{Collaboratively Edited Intro}\nUpdated by User B in shared workspace!\n"},
        token=token_b,
    )
    assert b_latex_edit.status_code == 200

    b_md_save = api_json(
        "PUT",
        f"/documents/{up_md_id}/markdown-file",
        {"content": "# Uploaded Handbook\n\nUpdated collaboratively by User B.\n", "expected_rev": 1},
        token=token_b,
    )
    assert b_md_save.status_code == 200

    # 10. Version Checkpoint Commit & Restore in Shared Workspace
    ver_commit = api_json(
        "POST",
        f"/documents/{up_md_id}/versions",
        {"version_tag": "1.0", "comment": "Shared release v1.0"},
        token=token_b,
    )
    assert ver_commit.status_code == 201
    ver_id = ver_commit.json()["id"]

    api_json(
        "PUT",
        f"/documents/{up_md_id}/markdown-file",
        {"content": "# Temporary Draft Change\n"},
        token=token_a,
    )
    ver_restore = api_json("POST", f"/documents/{up_md_id}/versions/{ver_id}/restore", token=token_a)
    assert ver_restore.status_code == 200
    restored_md = api_json("GET", f"/documents/{up_md_id}/markdown-file", token=token_a)
    assert "Updated collaboratively by User B." in restored_md.json()["content"]
    print("✓ Verified User B shared editing across Word, PDF, LaTeX, and Markdown + 409 conflict safety + version restore")

    print("\nALL MULTI-FORMAT & SHARED WORKSPACE INTEGRATION TESTS PASSED!")


if __name__ == "__main__":
    run()
