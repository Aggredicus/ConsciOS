ARG BASE_IMAGE
FROM ${BASE_IMAGE}
COPY --chmod=0555 worker.mjs /amee-worker
USER 65534:65534
ENTRYPOINT ["/amee-worker"]
