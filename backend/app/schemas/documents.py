from pydantic import BaseModel, Field


class PageText(BaseModel):
    page: int = Field(ge=1)
    text: str = Field(max_length=20_000)


class DocumentInput(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    pages: list[PageText] = Field(min_length=1, max_length=500)


class ValidateDocumentsRequest(BaseModel):
    project_id: str | None = None
    documents: list[DocumentInput] = Field(min_length=1, max_length=10)


class ValidateDocumentsResponse(BaseModel):
    ok: bool
    document_count: int
    total_characters: int
    message: str