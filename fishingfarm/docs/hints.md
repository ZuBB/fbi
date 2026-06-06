## 5. Use with tmi.js

Install:

sh pnpm add tmi.js 

Example:

js import tmi from 'tmi.js';  const client = new tmi.Client({   connection: {     secure: true,     reconnect: true,   },   identity: {     username: process.env.TWITCH_LOGIN,     password: `oauth:${process.env.TWITCH_ACCESS_TOKEN}`,   },   channels: ['channel_name'], });  await client.connect();  client.on('message', (channel, tags, message) => {   console.log({     id: tags.id,     timestamp: tags['tmi-sent-ts'],     username: tags.username,     message,   }); }); 

Notes:

- username must match the account that owns the token.
- password must be:

txt oauth:ACCESS_TOKEN 

---

## 6. Refresh Token

Before expiration, refresh the token:

sh curl -s -X POST 'https://id.twitch.tv/oauth2/token' \   -d 'client_id=CLIENT_ID' \   -d 'client_secret=CLIENT_SECRET' \   -d 'grant_type=refresh_token' \   -d 'refresh_token=REFRESH_TOKEN' 

Response:

json {   "access_token": "...",   "refresh_token": "...",   "expires_in": 14400 } 

Save:

txt access_token refresh_token expires_at 

The refresh token may change after refresh.

---

## 7. Suggested Storage

json {   "clientId": "...",   "clientSecret": "...",   "accessToken": "...",   "refreshToken": "...",   "expiresAt": "2026-06-06T15:00:00.000Z" } 

---

## 8. Suggested Bot Architecture

txt Twitch IRC     ⇅ Chatter     ├── receives messages     ├── pushes to incomingChatQueue     └── sends messages from outgoingChatQueue  incomingChatQueue     ↓ Processor     ↓ Decider     ↓ outgoingChatQueue     ↓ Chatter 

Responsibilities:

### Chatter

- Maintains Twitch connection
- Handles reconnects
- Reads chat
- Sends chat
- Refreshes token when needed

### Processor

Transforms:

txt raw chat message 

into:

txt game event command notification fish caught etc. 

### Decider

Produces actions:

txt send message start quest claim reward update state 

and pushes outgoing chat messages into:

txt outgoingChatQueue 

---

## 9. Useful Chat Metadata

With Twitch IRC tags enabled, messages contain:

txt id tmi-sent-ts user-id display-name badges 

Examples:

txt id=2af047b8-0a89-42b8-809a-62c3fbfd0d46 tmi-sent-ts=1633092244622 

Usage:

js const messageId = tags.id; const sentAt = new Date(Number(tags['tmi-sent-ts'])); 

This provides a stable message ID and a server-side timestamp from Twitch.