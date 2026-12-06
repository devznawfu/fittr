FROM python:3.11-slim

WORKDIR /app

# Install system dependencies (build-essential, libpq-dev for psycopg2/pgvector)
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libpq-dev \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt requirements-cv.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# CV models (SAM2 + OpenFashionCLIP). CPU torch: the CUDA wheels add ~2 GB and
# Docker on a laptop has no GPU by default. Weights are NOT baked in: they live
# in backend/cv_weights/ (bind-mounted at /app/cv_weights). Download once with
#   docker compose run --rm backend flask --app run cv-download
RUN pip install --no-cache-dir torch==2.14.1 torchvision==0.29.1 --index-url https://download.pytorch.org/whl/cpu  && pip install --no-cache-dir -r requirements-cv.txt

COPY . .

EXPOSE 5000

CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--workers", "2", "--threads", "4", "run:app"]

