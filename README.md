# Mastema

A dark fantasy dungeon crawler for the browser. Light is scarce, every fight is dangerous, and each run explores a randomly generated dungeon.

**Status:** early development. There is no playable game yet, only a lighting speed test and the toolchain.

You need Docker, Make and a current Chrome. Nothing else is installed on your machine.

## Play with the speed test

- `make light-room` builds the test room and serves it at http://localhost:5180
- `make light-room-stop` stops it

## Work on the code

- `make dev` shows the game, so far one lit room, at http://localhost:5180
- `make check` runs every check
- `make test` runs the unit tests
- `make e2e` runs the browser tests
- `make format` reformats the code
- `make contracts` regenerates the types from the schemas
- `make install` updates the lock file after a dependency change
- `make shell` opens a shell in the container
- `make stop` stops the containers
- `make clean` also removes the volume, images and reports
- `make help` lists the targets

The first run downloads a large image and installs the dependencies.

More: [roadmap](docs/roadmap.md), [backlog](BACKLOG.md), [decisions](docs/adr/).

The code is under the [MIT licence](LICENSE). Each asset keeps its own licence.
