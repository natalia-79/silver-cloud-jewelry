# Build context: repository root
FROM node:22-alpine AS build
WORKDIR /repo/web/commission-studio
COPY web/commission-studio/package.json web/commission-studio/package-lock.json ./
RUN npm ci --ignore-scripts
COPY web/commission-studio/ ./
RUN npm run build

FROM nginx:1.27-alpine
RUN rm /etc/nginx/conf.d/default.conf
COPY web/commission-studio/nginx/default.conf.template /etc/nginx/studio/default.conf.template
COPY web/commission-studio/nginx/studio-headers.conf /etc/nginx/snippets/studio-headers.conf
COPY web/commission-studio/nginx/start.sh /usr/local/bin/studio-start
COPY --from=build /repo/commission-studio /usr/share/nginx/html/commission-studio
COPY index.html /usr/share/nginx/html/index.html
COPY styles /usr/share/nginx/html/styles
COPY js /usr/share/nginx/html/js
COPY assets /usr/share/nginx/html/assets
RUN chmod 755 /usr/local/bin/studio-start
EXPOSE 8080
USER 101
ENTRYPOINT ["/usr/local/bin/studio-start"]
