## Decisions

Use the installed PEM for its listener, explicit trust for overrides and the sibling's public leaf from its existing private report. Never open a filename supplied by a peer. Check the URL against the certificate and require the same leaf during a fresh TLS handshake. This supports self-signed listeners. An expired or replaced certificate requires refreshed trust. Browser authentication and the unauthenticated health check stay unchanged.
