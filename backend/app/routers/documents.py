from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, Response
from sqlalchemy.orm import Session
from uuid import UUID
from pydantic import BaseModel

from ..database import get_db
from ..models.user import User
from ..models.note import Note
from ..models.highlight import Highlight
from ..models.tag import Tag
from ..schemas.document import DocumentResponse, DocumentUpdate
from ..services.auth_service import get_current_user
from ..services.document_service import (create_document, delete_document, get_document, get_documents, update_document, update_cover_image,)

router = APIRouter()


@router.get("/", response_model=List[DocumentResponse])
def list_documents(current_user: User = Depends(get_current_user), db: Session = Depends(get_db), ):
    return get_documents(db, current_user.id)


@router.post("/", response_model=DocumentResponse, status_code=201)
async def upload_document(
    title: str = Form(...),
    file: UploadFile = File(...),
    author: Optional[str] = Form(None),
    subject: Optional[str] = Form(None),
    publisher: Optional[str] = Form(None),
    year: Optional[int] = Form(None),
    reference: Optional[str] = Form(None),
    cover: Optional[UploadFile] = File(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are accepted")
    return await create_document(db, current_user.id, title, file, author, subject, publisher, year, reference, cover or None)


@router.get("/{document_id}", response_model=DocumentResponse)
def get_doc(document_id: UUID, current_user: User = Depends(get_current_user), db: Session = Depends(get_db), ):
    return get_document(db, current_user.id, document_id)


@router.put("/{document_id}", response_model=DocumentResponse)
def update_doc(document_id: UUID, data: DocumentUpdate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db), ):
    return update_document(db, current_user.id, document_id, data)


@router.post("/{document_id}/cover", response_model=DocumentResponse)
async def upload_cover(
    document_id: UUID,
    cover: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await update_cover_image(db, current_user.id, document_id, cover)


@router.delete("/{document_id}", status_code=204)
def delete_doc(
    document_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    delete_document(db, current_user.id, document_id)


@router.get("/{document_id}/file")
def serve_document(
    document_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_document(db, current_user.id, document_id)
    return FileResponse(doc.file_path, media_type="application/pdf", filename=doc.filename)



def _safe_filename(name: str) -> str:
    return "".join(c for c in name if c.isalnum() or c in " -_").strip() or "export"


def _build_markdown(doc, notes: list, highlights: list) -> str:
    lines = [f"# {doc.title}"]
    meta_parts = []
    if doc.author:
        meta_parts.append(f"**Autor:** {doc.author}")
    if doc.year:
        meta_parts.append(f"**Año:** {doc.year}")
    if doc.publisher:
        meta_parts.append(f"**Editorial:** {doc.publisher}")
    if meta_parts:
        lines.append("  ".join(meta_parts))
    if doc.reference:
        lines.append(f"\n**Referencia APA:**\n> {doc.reference}")

    if highlights:
        lines.append("\n---\n\n## Highlights")
        for h in sorted(highlights, key=lambda x: x.page_number):
            lines.append(f"\n### Página {h.page_number}")
            lines.append(f"> {h.selected_text}")

    if notes:
        lines.append("\n---\n\n## Notas")
        for n in sorted(notes, key=lambda x: (x.page_number or 0)):
            page = f"Página {n.page_number}" if n.page_number else "Sin página"
            lines.append(f"\n### {page}")
            if n.quote:
                lines.append(f"> {n.quote}")
            if n.content:
                lines.append(f"\n{n.content}")
            if n.tags:
                lines.append("\n" + " ".join(f"#{t.name}" for t in n.tags))

    return "\n".join(lines)


@router.get("/{document_id}/export")
def export_document_notes(
    document_id: UUID,
    include_notes: bool = Query(True),
    include_highlights: bool = Query(True),
    tag_ids: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_document(db, current_user.id, document_id)

    notes: list = []
    highlights: list = []

    if include_notes:
        q = db.query(Note).filter(Note.document_id == document_id, Note.user_id == current_user.id)
        if tag_ids:
            ids = [UUID(tid.strip()) for tid in tag_ids.split(",") if tid.strip()]
            if ids:
                q = q.filter(Note.tags.any(Tag.id.in_(ids)))
        notes = q.order_by(Note.page_number).all()

    if include_highlights:
        highlights = (
            db.query(Highlight)
            .filter(Highlight.document_id == document_id, Highlight.user_id == current_user.id)
            .order_by(Highlight.page_number)
            .all()
        )

    content = _build_markdown(doc, notes, highlights)
    filename = _safe_filename(doc.title) + ".md"
    return Response(
        content=content.encode("utf-8"),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


class BulkExportRequest(BaseModel):
    document_ids: List[UUID]
    include_notes: bool = True
    include_highlights: bool = True
    tag_ids: List[UUID] = []


@router.post("/bulk-export")
def export_bulk_notes(
    body: BulkExportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from ..models.document import Document as DocModel
    sections: list[str] = []

    for doc_id in body.document_ids:
        doc = db.query(DocModel).filter(DocModel.id == doc_id, DocModel.user_id == current_user.id).first()
        if not doc:
            continue

        notes: list = []
        highlights: list = []

        if body.include_notes:
            q = db.query(Note).filter(Note.document_id == doc_id, Note.user_id == current_user.id)
            if body.tag_ids:
                q = q.filter(Note.tags.any(Tag.id.in_(body.tag_ids)))
            notes = q.order_by(Note.page_number).all()

        if body.include_highlights:
            highlights = (
                db.query(Highlight)
                .filter(Highlight.document_id == doc_id, Highlight.user_id == current_user.id)
                .order_by(Highlight.page_number)
                .all()
            )

        sections.append(_build_markdown(doc, notes, highlights))

    content = "\n\n---\n\n".join(sections) if sections else "# Sin contenido"
    return Response(
        content=content.encode("utf-8"),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="export.md"'},
    )
