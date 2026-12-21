FROM node:24-alpine
WORKDIR /app
COPY KosherLens/Web KosherLens/Web
COPY server/*.cjs server/
COPY dashboard dashboard
ENV HOST=0.0.0.0
RUN mkdir -p catalog-state staging/Web && chown node:node catalog-state
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server/server.cjs"]
