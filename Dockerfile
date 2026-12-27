FROM node:24-alpine
WORKDIR /app
COPY data data
COPY web web
COPY import.mjs ./
COPY server.mjs admin.html ./
ENV HOST=0.0.0.0 DB=/data/lens.sqlite
EXPOSE 8080
CMD ["node","server.mjs"]
