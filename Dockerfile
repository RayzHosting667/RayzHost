# Build with --build-arg BASE_IMAGE=ubuntu:24.04 or ubuntu:22.04 or debian:12
ARG BASE_IMAGE=ubuntu:24.04
FROM ${BASE_IMAGE}

ENV DEBIAN_FRONTEND=noninteractive
ARG NODE_MAJOR=22

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl gnupg openssh-server sudo bash \
    && mkdir -p /etc/ssh /run/sshd \
    && curl -fsSL https://deb.nodesource.com/setup_${NODE_MAJOR}.x | bash - \
    && apt-get update && apt-get install -y --no-install-recommends nodejs \
    && npm install -g pm2 \
    && apt-get clean && rm -rf /var/lib/apt/lists/*

COPY docker/entrypoint.sh /usr/local/bin/rayz-entrypoint
RUN chmod +x /usr/local/bin/rayz-entrypoint \
    && mkdir -p /root/.ssh /run/sshd \
    && printf '\nPermitRootLogin yes\nPasswordAuthentication yes\nPubkeyAuthentication yes\nUsePAM yes\n' >> /etc/ssh/sshd_config

EXPOSE 22
ENTRYPOINT ["/usr/local/bin/rayz-entrypoint"]
