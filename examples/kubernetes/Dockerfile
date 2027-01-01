# The image of the market. Build the program first, for any processor of this kind:
#
#     BLOOD_CPU=generic blood build kvasir.examples.market.main --release -o examples/kubernetes/market
#     docker build -t kvasir-market:1 examples/kubernetes
#
# The system in the image must not be older than the one that has built the program.
FROM ubuntu:24.04
COPY market /market
# Nobody needs more rights than that.
USER 1000:1000
ENTRYPOINT ["/market"]
