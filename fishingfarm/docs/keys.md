# Twitch Accounts and Credentials

Every player is a Twitch account in the `homkasfishingbot` channel. Players, their tokens,
and the Twitch application's client ID and secret are all stored in the SQLite database. No
Twitch credentials go in env files.

## 1. Create the Twitch application once

Create an application at https://dev.twitch.tv/console/apps with the client type
**Confidential** and category **Application Integration**. Twitch requires an OAuth redirect
URL, but the device code flow below never uses it; `http://localhost:3000` is fine.

Store its client ID and secret:

```sh
bun run db:migrate
bun run twitch:app --client-id CLIENT_ID --client-secret CLIENT_SECRET
```

Without flags, `twitch:app` reads `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` from the
environment, then asks. It checks the pair with Twitch before storing it. Once stored, the two
variables can be removed from env files.

## 2. Add a player

```sh
bun run players:add @gazdazubb --main
bun run players:add @some_bot
```

The script prints a `twitch.tv/activate` link and a code. Open the link in a browser that is
logged in as **that** account and confirm. It uses Twitch's device code flow, because the
localhost redirect of the authorization-code flow never reached a local listener here. The
script checks that Twitch authorized the expected login, then stores the player and its token
with the `chat:read` and `chat:edit` scopes.

- The first player, or one added with `--main`, is the main player. Its connection reads chat,
  and control requests without a `playerId` go to it.
- A player ID is the lowercase `@login`. The numeric Twitch user ID is stored beside it.
- Restart both runtimes after adding a new player.

## 3. Re-authorize a player

When Twitch revokes a grant (for example after a password change or a login from somewhere
unusual), the logs say `needs re-authorization` and chat for that account is suspended. Run
`players:add` for the same login again. A running twitch runtime reconnects that account within
a minute; no restart is needed.

Device-code refresh tokens expire after 30 days without a refresh. A player that has been
disabled longer than that needs to be re-authorized.

## Other commands

```sh
bun run players:list               # players, main flag, and credential state
bun run players:disable @some_bot  # keeps the credential; restart the runtimes to apply
bun run players:enable @some_bot
```

## In Docker

The image contains only the built files, so run the compiled scripts through the `migrate`
service, which mounts the same database:

```sh
sh ./scripts/docker-compose-prod.sh run --rm migrate bun run dist/cli/twitch-app-cli.js
sh ./scripts/docker-compose-prod.sh run --rm migrate bun run dist/cli/players-cli.js add @some_bot
```

## Checking a token by hand

```sh
curl -s 'https://id.twitch.tv/oauth2/validate' -H "Authorization: OAuth ACCESS_TOKEN"
```

The response names the `login`, `user_id`, and `scopes`. The token manager makes the same call
at startup and every hour.
