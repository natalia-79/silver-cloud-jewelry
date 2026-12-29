# Lightweight Nginx storefront container for Silver Cloud Jewelry
FROM nginx:1.27-alpine

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html /usr/share/nginx/html/index.html
COPY styles /usr/share/nginx/html/styles
COPY js /usr/share/nginx/html/js
COPY assets /usr/share/nginx/html/assets
COPY commission-studio /usr/share/nginx/html/commission-studio
COPY --chmod=755 docker/20-studio-resolver.sh /docker-entrypoint.d/20-studio-resolver.sh

EXPOSE 8080
