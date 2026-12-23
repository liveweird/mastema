# The one image for every tool: Node, Chromium and SwiftShader, the same on the Mac and in CI.
# The tag and @playwright/test change together.
FROM mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199

ENV PATH=/workspace/node_modules/.bin:$PATH
WORKDIR /workspace
COPY --chmod=755 docker/entrypoint.sh /usr/local/bin/entrypoint

ENTRYPOINT ["entrypoint"]
CMD ["bash"]
