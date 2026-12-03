ARG BASE_IMAGE
FROM ${BASE_IMAGE}
COPY --chmod=0555 worker.py /amee-worker
COPY --chmod=0444 model.gguf /opt/amee/model.gguf
COPY --chmod=0444 model-config.json /opt/amee/model-config.json
USER 65534:65534
ENTRYPOINT ["/amee-worker"]
