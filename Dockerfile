FROM node:22-alpine
WORKDIR /app
COPY server.mjs ./
COPY site/ ./site/
RUN mkdir /data && chown node:node /data
USER node
ENV DATA_DIR=/data PORT=8080
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/api/stats || exit 1
CMD ["node", "server.mjs"]
