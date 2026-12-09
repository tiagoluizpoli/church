# PROTOTYPE, temporary: the gallery baked into a Caddy image, so each deploy
# builds a new image and recreates the container.
FROM caddy:2-alpine
COPY index.html separadores.html /srv/
COPY out/*.png /srv/out/
CMD ["caddy", "file-server", "--root", "/srv", "--listen", ":80"]
