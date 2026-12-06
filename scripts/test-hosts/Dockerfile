FROM busybox:1.37.0
ARG RUNTIME
COPY runtime /usr/local/bin/${RUNTIME}
ENV SHELL=/bin/sh USER=example LOGNAME=example LANG=C.UTF-8
CMD ["tail", "-f", "/dev/null"]
