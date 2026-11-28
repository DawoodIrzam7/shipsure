import pytest
from pydantic import ValidationError

from app.schemas.documents import DocumentInput, PageText, ValidateDocumentsRequest


def test_document_input_valid():
    doc = DocumentInput(name="a.pdf", pages=[PageText(page=1, text="Hello")])
    assert doc.name == "a.pdf"


def test_document_input_rejects_empty_name():
    with pytest.raises(ValidationError):
        DocumentInput(name="", pages=[PageText(page=1, text="x")])


def test_validate_request_max_documents():
    docs = [
        DocumentInput(name=f"{i}.pdf", pages=[PageText(page=1, text="t")])
        for i in range(11)
    ]
    with pytest.raises(ValidationError):
        ValidateDocumentsRequest(documents=docs)