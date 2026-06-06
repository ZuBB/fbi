# Twitch IRC OAuth Token Setup (for tmi.js or Raw IRC)

## Goal

Obtain a Twitch User Access Token that can:

- Read chat messages
- Send chat messages
- Be refreshed automatically
- Be used with tmi.js
- Be used with raw IRC (irc.chat.twitch.tv:6697)

---

## 1. Create a Twitch Application

Open:

https://dev.twitch.tv/console/apps

Create a new application.

Suggested settings:

txt Name: Fishing Bot OAuth Redirect URLs: http://localhost:3000  Category: Application Integration 

After creation, save:

txt CLIENT_ID CLIENT_SECRET 

---

## 2. Authorize the User

Open the following URL in a browser:

txt https://id.twitch.tv/oauth2/authorize?response_type=code&client_id=CLIENT_ID&redirect_uri=http://localhost:3000&scope=chat:read+chat:edit 

Replace:

txt CLIENT_ID 

with your actual Client ID.

After approval Twitch redirects to:

txt http://localhost:3000/?code=SOME_CODE 

Copy:

txt SOME_CODE 

---

## 3. Exchange Authorization Code for Tokens

```sh
curl -s -X POST 'https://id.twitch.tv/oauth2/token' \   -d 'client_id=CLIENT_ID' \   -d 'client_secret=CLIENT_SECRET' \   -d 'code=SOME_CODE' \   -d 'grant_type=authorization_code' \   -d 'redirect_uri=http://localhost:3000' 
```

Example response:

json {   "access_token": "...",   "refresh_token": "...",   "expires_in": 14400,   "scope": [     "chat:read",     "chat:edit"   ],   "token_type": "bearer" } 

Store:

txt ACCESS_TOKEN REFRESH_TOKEN 

---

## 4. Validate the Token

sh curl -s 'https://id.twitch.tv/oauth2/validate' \   -H "Authorization: OAuth ACCESS_TOKEN" 

Expected response:

json {   "client_id": "...",   "login": "your_login",   "user_id": "123456",   "scopes": [     "chat:read",     "chat:edit"   ] } 

Verify:

- login is correct
- scopes contain:
  - chat:read
  - chat:edit
