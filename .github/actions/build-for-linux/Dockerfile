# bullseye 是 Debian 11（glibc 2.31），Rollup 4.62+ 的原生二进制要求 GLIBC_2.32，
# 升级到 bookworm（Debian 12，glibc 2.36）
FROM rust:bookworm
COPY entrypoint.sh /entrypoint.sh
RUN chmod a+x /entrypoint.sh
ENTRYPOINT ["/entrypoint.sh"] 