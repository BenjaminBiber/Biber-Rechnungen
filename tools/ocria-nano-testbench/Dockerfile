FROM python:3.12-slim

# Das Modell OCRia-nano-1 steht unter der "OCRia-nano-1 Model License" (nicht Apache-2.0 wie LiteParse).
# Interne Evaluierung ist frei; kommerzieller Einsatz ab 2 Mio. $ Umsatz/Finanzierung braucht eine Lizenz.
# Der Build bricht ab, solange die Lizenz nicht ausdrücklich angenommen ist.
ARG OCRIA_NANO_ACCEPT_LICENSE=no
RUN if [ "$OCRIA_NANO_ACCEPT_LICENSE" != "yes" ]; then \
      echo "OCRia-nano-1: Lizenz nicht angenommen. Mit --build-arg OCRIA_NANO_ACCEPT_LICENSE=yes bauen (siehe README)." >&2; \
      exit 1; \
    fi

RUN useradd --create-home --uid 10001 app && mkdir /data && chown app:app /data
WORKDIR /srv

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

USER app
RUN lit models pull ocria-nano@1.0.0 && lit models list

COPY --chown=app:app app/ ./app/

ENV SAMPLES_DIR=/samples \
    MESSUNGEN_DATEI=/data/messungen.jsonl
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health')"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
