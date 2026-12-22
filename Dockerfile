FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY qa/*.cjs qa/baseline.json qa/
COPY KosherLens/Web KosherLens/Web
COPY server/*.cjs server/ajdut-records.json server/
COPY dashboard dashboard
RUN ln -s ../KosherLens/Web server/dist && npm run qa:release
ENV HOST=0.0.0.0
RUN mkdir -p catalog-state staging/Web && chown node:node catalog-state
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server/server.cjs"]
