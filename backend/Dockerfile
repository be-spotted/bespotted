FROM rust:1.95-bookworm AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY migrations ./migrations
RUN cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl ffmpeg tar \
    && groupadd --gid 10001 bespotted \
    && useradd --uid 10001 --gid 10001 --system --no-create-home bespotted \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/target/release/bespotted-api /usr/local/bin/bespotted-api
RUN install -d -o bespotted -g bespotted /app/uploads /app/uploads/.processing /run/media-worker
USER bespotted
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl --fail --silent http://127.0.0.1:8787/health/ready >/dev/null || exit 1
CMD ["bespotted-api"]
