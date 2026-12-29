#!/bin/sh
set -eu
dns="$(awk '/^nameserver[[:space:]]/ { print $2; exit }' /etc/resolv.conf)"
if [ -z "$dns" ]; then
    echo "No DNS resolver found in /etc/resolv.conf" >&2
    exit 1
fi
case "$dns" in
    *:*) dns="[$dns]" ;;
esac
printf 'resolver %s valid=10s ipv6=off;\n' "$dns" > /tmp/studio-resolver.conf
