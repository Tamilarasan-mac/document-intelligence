# Document Intelligence

> A local document Q&A service that extracts text, indexes it in pgvector, and returns answers grounded in uploaded files.

[![Java](https://img.shields.io/badge/Java-21-orange)](https://www.oracle.com/java/)
[![Spring Boot](https://img.shields.io/badge/Spring%20Boot-4.0.2-6DB33F)](https://spring.io/projects/spring-boot)

Document Intelligence provides a bundled web UI, a REST API, and an MCP server for uploading documents, searching their contents, and asking questions with retrieval-augmented generation (RAG). Text extraction, embeddings, vector search, and chat inference are configured to run with local services.

## Features

- Upload PDF, DOCX, and TXT files up to 10 MB.
- Extract text with Apache Tika and split it into searchable chunks.
- Generate embeddings with Ollama and store chunks in PostgreSQL with pgvector.
- Search the top five semantically similar chunks.
- Ask questions answered from retrieved document text, with source filenames and chunk references.
- Expose document search and Q&A as MCP tools.
- Bundle an atomic-blue themed web UI served at `http://localhost:8080/` for uploads, chat, search, and source inspection.

## Architecture

```mermaid
flowchart LR
    Client[REST client] --> API[Spring Boot API]
    MCP[MCP client] -->|stdio| Tools[MCP tools]
    Tools --> RAG[RAG service]
    API --> Ingest[Document ingestion]
    API --> RAG
    Ingest --> Validate[Validate file and content]
    Validate --> Tika[Apache Tika text extraction]
    Tika --> Chunk[Token-based chunking]
    Chunk --> Embed[Ollama embeddings<br/>nomic-embed-text]
    Embed --> PG[(PostgreSQL + pgvector)]
    RAG --> PG
    RAG --> Chat[Ollama chat<br/>qwen2.5:3b]
    Chat --> RAG
    RAG --> API
    API --> Client
```

### Request flow

1. The upload endpoint checks the filename, extension, file size, and detected content type.
2. Apache Tika extracts text. The chunking service creates chunks with source filename and document ID metadata.
3. Spring AI creates embeddings through Ollama and stores the chunks in the pgvector store.
4. Search retrieves up to five similar chunks. Ask sends those chunks and the question to the configured Ollama chat model, with instructions to answer only from the supplied context.
5. The response includes the retrieved source chunks for inspection.

Uploads are processed synchronously by the API request. The repository does not include a job queue or original-file storage service: uploaded files are extracted and indexed immediately, and only the resulting chunks and metadata are persisted in PostgreSQL.

## Screenshots

No screenshot assets are checked into the repository. Start the application and open `http://localhost:8080/` to use the bundled web UI; the architecture diagram above shows the service flow.

## Requirements

- Java 21
- Maven 3.9+ (optional — the repository includes the Maven Wrapper `./mvnw` / `mvnw.cmd`, which downloads Maven 3.10.0 automatically)
- Docker with Docker Compose (for the provided PostgreSQL + pgvector service)
- Ollama running locally, with the configured chat and embedding models downloaded
- macOS, Linux, or Windows with WSL for the shell examples below

## Frontend UI Chatbox

A modern, responsive, atomic-blue themed web chat interface is bundled directly in `src/main/resources/static/` and served automatically by Spring Boot at root: `http://localhost:8080/`.

Features:
- **Interactive Chatbox**: Ask questions with sanitized markdown rendering, auto-generated conversation titles, and typing/processing indicators.
- **Edit & Resubmit**: Edit previously sent user prompts inline and regenerate responses.
- **Copy Message**: One-click copy for user questions, assistant answers, and search results with toast notifications.
- **Stop & Retry**: Cancel generation in-flight with the **Stop** button, and re-trigger queries on stopped, errored, or completed answers with the **Retry** action.
- **RAG & Search Toggle**: Switch between full AI question answering (`/api/documents/ask`) and semantic chunk search (`/api/documents/search`) directly from the chat toolbar.
- **Upload Documents View**: Drag-and-drop or browse for PDF, DOCX, or TXT documents, with upload progress, validation messages, and an in-session indexed document list.
- **Source Chunk Inspector**: Click any retrieved source pill or inspect button to view its chunk ID, origin file, and exact context text in a dedicated modal.
- **Sidebar Navigation & Views**: Move between Chat, Chat History, Document Library, Semantic Search, Upload Documents, and Settings. The sidebar collapses to a rail on desktop and becomes a slide-out drawer on smaller screens.
- **Semantic Search Console**: Run direct pgvector queries from a dedicated view with expandable result cards, content highlighting, copy, and source inspection.
- **Settings & Accessibility**: Reduced-motion toggle (persisted in `localStorage`), sidebar preference, keyboard shortcuts (`Enter` to send, `Shift+Enter` for a new line, `Ctrl/⌘+K` to focus the composer, `Esc` to close overlays), and focus management in the source modal.

Chat history and the indexed document list are kept in memory for the current browser session, since the backend exposes no listing endpoints; upload responses and search/ask results are the only data sources for those views.

## Setup

### 1. Clone the repository

```bash
git clone https://github.com/Tamilarasan-mac/document-intelligence.git
cd document-intelligence
```

### 2. Start PostgreSQL with pgvector

```bash
docker compose up -d postgres
```

Compose starts `pgvector/pgvector:pg17` and creates a local database named `document_db` on port `5432`. You can verify the container is healthy with `docker compose ps`. The development credentials are `document_user` / `document_password`; change them before using this setup beyond local development.

### 3. Install and prepare Ollama models

Install Ollama for your operating system from [ollama.com](https://ollama.com/download) and make sure the Ollama service is running (`ollama serve` if it does not start automatically). Then pull the models configured in `src/main/resources/application.yml`:

```bash
ollama pull qwen2.5:3b
ollama pull nomic-embed-text
```

The service expects Ollama at `http://localhost:11434` by default.

### 4. Run the application

Ensure Java 21 is active (`java -version`), then start the Spring Boot application.

macOS/Linux:

```bash
./mvnw spring-boot:run
```

Windows (PowerShell):

```powershell
.\mvnw.cmd spring-boot:run
```

The Maven Wrapper downloads and uses Maven 3.10.0 on first run (requires network access to `repo.maven.apache.org`). If you already have Maven 3.9+ installed, `mvn spring-boot:run` works the same way and skips the wrapper download.

Spring AI initializes the PostgreSQL vector-store schema automatically on startup. Once running:

- **Web UI**: open `http://localhost:8080/` in your browser to upload documents, search chunks, and ask questions.
- **REST API**: available at `http://localhost:8080/api/documents`.

## Configuration

The defaults are in [`application.yml`](src/main/resources/application.yml).

| Setting | Default | Purpose |
|---|---|---|
| PostgreSQL URL | `jdbc:postgresql://localhost:5432/document_db` | pgvector database connection |
| PostgreSQL username | `document_user` | Database user |
| PostgreSQL password | `document_password` | Local Compose database password; change for other environments |
| Ollama URL | `http://localhost:11434` | Chat and embedding model service |
| Chat model | `qwen2.5:3b` | Generates answers from retrieved chunks |
| Embedding model | `nomic-embed-text` | Embeds document chunks and search queries |
| Upload limit | `10MB` | Maximum multipart request and document size |

These defaults live in `application.yml`, and every value can be overridden without changing code using standard Spring Boot mechanisms — environment variables (e.g. `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD`, `SPRING_AI_OLLAMA_BASE_URL`) or command-line properties such as `--spring.datasource.url=...`.

## REST API

Base URL: `http://localhost:8080/api/documents`

### Upload a document

```bash
curl --request POST \
  --url http://localhost:8080/api/documents/upload \
  --header "Accept: application/json" \
  --form "file=@./sample.pdf"
```

Supported filename extensions are `.pdf`, `.docx`, and `.txt`. The endpoint validates that the detected file content matches its extension and rejects empty files and files over 10 MB.

Example response (`201 Created`):

```json
{
  "documentId": "2e4dc020-b6a3-45c7-b2aa-e29cda56a973",
  "filename": "sample.pdf",
  "totalChunks": 4,
  "message": "Document uploaded and indexed successfully"
}
```

### Search indexed documents

```bash
curl --request POST \
  --url http://localhost:8080/api/documents/search \
  --header "Content-Type: application/json" \
  --data '{"question":"What is the payment due date?"}'
```

The endpoint returns up to five matching chunks:

```json
[
  {
    "chunkId": "a-chunk-id",
    "source": "sample.pdf",
    "content": "Payment is due within 30 days of the invoice date."
  }
]
```

### Ask a question

```bash
curl --request POST \
  --url http://localhost:8080/api/documents/ask \
  --header "Content-Type: application/json" \
  --data '{"question":"What is the payment due date?"}'
```

Example response:

```json
{
  "question": "What is the payment due date?",
  "answer": "The payment is due within 30 days of the invoice date. (Source: sample.pdf)",
  "sources": [
    {
      "chunkId": "a-chunk-id",
      "filename": "sample.pdf",
      "content": "Payment is due within 30 days of the invoice date."
    }
  ]
}
```

The answer is generated from the retrieved context. The `sources` array contains the retrieved chunks; check those passages when validating an answer.

### Responses and errors

| Status | Meaning |
|---:|---|
| `200` | Search or question request completed |
| `201` | Document extracted and indexed |
| `400` | Invalid question, unsupported or mismatched file, empty document, or document over the size limit |
| `500` | Document processing failed |

Errors raised while validating or processing a document or question return a JSON `error` field, for example: `{ "error": "Only PDF, DOCX and TXT files are supported" }`. Request-body validation failures (such as a blank `question`) are rejected by Spring's validation layer with `400 Bad Request` and Spring's standard problem-detail response body instead of an `error` field.

## MCP server

The application also declares an MCP server with two tools:

- `search_documents(question)` returns relevant text passages and their source filenames.
- `ask_documents(question)` returns a generated answer and source references.

The server is configured for stdio transport in `application.yml`. MCP clients launch the Spring application as a local process and communicate over stdin/stdout. The repository's Logback configuration sends logs to stderr so stdout remains available to the MCP transport. The host must also be able to reach PostgreSQL and Ollama.

## Development

Run the test suite:

```bash
./mvnw test
```

Start PostgreSQL first (`docker compose up -d postgres`): the suite includes a full Spring context load test (`DocumentIntelligenceApplicationTests`) that connects to the database and fails if it is not running. The remaining unit tests cover document ingestion validation, chunking behavior, and RAG service behavior. Build the application package with:

```bash
./mvnw package
```

## Security notes

- The Compose database credentials are intended for local development and are not production secrets.
- Uploaded files are parsed and indexed; the application does not persist the original file as an object. Extracted chunks and metadata remain in PostgreSQL until deleted from the vector store/database.
- RAG answers can be wrong. Review the returned source passages for important decisions.

## License

No `LICENSE` file is present in the repository at the time this README was prepared. Add the intended license before describing the project as open source or adding a license badge.
