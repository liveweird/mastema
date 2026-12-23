# Mastema

A dark fantasy dungeon crawler for the browser. Light is scarce, every fight is dangerous, and each run explores a randomly generated dungeon.

**Status:** early development. There is no playable game yet: so far three rooms, lit by torches, with nobody in them.

![A dark stone room lit by a single torch](e2e/__screenshots__/torch-room.png)

You need Docker, Make and a current Chrome. Nothing else is installed on your machine.

## See it and work on it

- `make dev` shows the game at http://localhost:5180: the duel room, or add `?room=practice` or `?room=torch-room`
- `make check` runs every check
- `make test` runs the unit tests
- `make e2e` runs the browser tests
- `make e2e-update` redraws the reference screenshots
- `make format` reformats the code
- `make contracts` regenerates the types from the schemas
- `make install` updates the lock file after a dependency change
- `make shell` opens a shell in the container
- `make stop` stops the containers
- `make clean` also removes the volume, images and reports
- `make light-room` shows the lighting speed test at the same address, `make light-room-stop` stops it
- `make help` lists the targets

The first run downloads a large image and installs the dependencies.

More: [roadmap](docs/roadmap.md), [backlog](BACKLOG.md), [decisions](docs/adr/), [glossary](docs/glossary.md).

The code is under the [MIT licence](LICENSE). Each asset keeps its own licence.
