# Spec Delta

## Purpose

Provides reliable ingestion of wardrobe garments, handling client-side image optimization, format normalization, size limit enforcement, and structured error responses.

## ADDED Requirements

### Requirement: Client-side image optimization and normalization
The frontend application SHALL downscale images exceeding maximum bounds and compress image payloads to stay under 4MB before dispatching upload requests.

#### Scenario: High-resolution image selection
- **WHEN** a user selects an image file larger than 4MB or with dimensions exceeding 2000 pixels
- **THEN** the system scales the image and converts it into compressed WebP or JPEG format under 4MB before sending the request.

#### Scenario: Smartphone HEIC format normalization
- **WHEN** a user selects a file with HEIC or HEIF image format
- **THEN** the system converts the image into standard JPEG or WebP data before upload submission.

### Requirement: Structured JSON upload error responses
The backend server SHALL return structured JSON error envelopes for all upload error conditions, including entity size rejections and unsupported media types.

#### Scenario: Request entity exceeds allowed payload size
- **WHEN** an incoming upload payload exceeds the configured maximum content length
- **THEN** the system returns an HTTP 413 response with Content-Type application/json containing an error code and description.

#### Scenario: Unsupported media type submitted
- **WHEN** an upload contains invalid magic bytes or an unsupported file extension
- **THEN** the system returns an HTTP 415 response with Content-Type application/json detailing the supported formats.

### Requirement: Resilient client error message extraction
The frontend API client SHALL safely parse server responses, extracting human-readable error descriptions without throwing uncaught JSON syntax parse errors.

#### Scenario: Server returns HTML error page
- **WHEN** a network gateway, reverse proxy, or backend server returns an HTML error document instead of JSON
- **THEN** the client catches the non-JSON body and formats an informative user-facing error message without crashing.

