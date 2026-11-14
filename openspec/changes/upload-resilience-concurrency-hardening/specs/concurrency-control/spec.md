# Spec Delta

## Purpose

Maintains database connection integrity under concurrent background workloads and prevents race conditions during client authentication token renewal.

## ADDED Requirements

### Requirement: SQLite WAL mode and connection timeout
The backend database connection engine SHALL configure SQLite instances with Write-Ahead Logging (WAL) and a busy timeout to permit concurrent reads and writes.

#### Scenario: Concurrent background processing and status polling
- **WHEN** background computer vision workers execute database writes while API requests query job statuses
- **THEN** both read and write queries succeed concurrently without raising database locked operational errors.

### Requirement: Single-flight authentication token renewal
The frontend API client SHALL serialize concurrent token refresh operations through a single-flight mutex to avoid duplicate refresh calls.

#### Scenario: Multiple concurrent requests with expired access tokens
- **WHEN** several parallel API requests receive HTTP 401 unauthorized status codes
- **THEN** the client issues a single token refresh request and resumes all pending calls once new credentials are established.

### Requirement: Resilient background job failure tracking
The background task execution subsystem SHALL mark asynchronous jobs as failed and store diagnostic metadata if an execution error occurs.

#### Scenario: Worker thread encounters unhandled exception
- **WHEN** an unexpected exception occurs within a computer vision processing thread
- **THEN** the system updates the AsyncJob status to FAILED with error details, alerting polling clients immediately.

