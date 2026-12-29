#!/bin/sh
set -eu

# Resolve upstreams at request time so one unavailable service cannot prevent startup.
dns="$(awk '/^nameserver[[:space:]]/ { print $2; exit }' /etc/resolv.conf)"
if [ -z "$dns" ]; then
    echo "No DNS resolver found in /etc/resolv.conf" >&2
    exit 1
fi
case "$dns" in
    *:*) dns="[$dns]" ;;
esac

sed "s/__STUDIO_DNS__/$dns/g" /etc/nginx/studio/default.conf.template > /tmp/studio-server.conf

cat > /tmp/studio-nginx.conf <<'EOF'
pid /tmp/studio-nginx.pid;
error_log /tmp/studio-error.log warn;
events { worker_connections 1024; }
http {
    include /etc/nginx/mime.types;
    default_type application/octet-stream;
    access_log /dev/stdout;
    client_body_temp_path /tmp/studio-client;
    proxy_temp_path /tmp/studio-proxy;
    fastcgi_temp_path /tmp/studio-fastcgi;
    uwsgi_temp_path /tmp/studio-uwsgi;
    scgi_temp_path /tmp/studio-scgi;
    include /tmp/studio-server.conf;
}
EOF

exec nginx -c /tmp/studio-nginx.conf -g 'daemon off;'
