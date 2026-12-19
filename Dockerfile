FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    TESSERACT_CMD=/usr/bin/tesseract \
    OMP_THREAD_LIMIT=1 \
    OCR_TIMEOUT_SECONDS=120 \
    OCR_DPI=200 \
    OCR_TESSERACT_CONFIG="--oem 1 --psm 3"

WORKDIR /app

# Install Tesseract OCR with English language data and verify availability at build time.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        tesseract-ocr \
        tesseract-ocr-eng \
    && rm -rf /var/lib/apt/lists/* \
    && test -x "${TESSERACT_CMD}" \
    && "${TESSERACT_CMD}" --list-langs | grep -qx "eng"

# Install Python dependencies first to leverage Docker layer caching.
COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt

# Copy backend application source from repository root build context.
COPY backend/app /app/app

# Run as a non-root user for safer production execution.
RUN useradd --create-home --shell /usr/sbin/nologin appuser \
    && chown -R appuser:appuser /app
USER appuser

EXPOSE 10000

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000}"]
