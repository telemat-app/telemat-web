# Telemat for the web: where things are

Telemat is Element Web with the chats of other messengers made at home in it. This is the map: what each feature is made
of here, in Telemat for Android (`telemat-app/telemat-android`) and on the server (`telemat-app/telemat-server`).

## Rules

1. **Our code is in our files.** Logic in `apps/web/src/telemat`, one module per feature with its test beside it;
   components are `Telemat*.tsx` in Element's folders. Element's own files only get the line that calls ours, marked
   `// Telemat:` with the reason, so merging a new Element stays easy: `git grep "Telemat:"` lists every touchpoint.
2. **Our modules don't depend on each other in circles** (`architecture.test.ts` checks it). What's shared by both
   apps and the server is written down in `telemat-server/docs/FORMAT.md`.
3. **What the app works without can't break it.** Backgrounds, bars and the like are inside `TelematOptional`.
4. **Work that goes through all the chats is done through `calmly()`**, as accounts here have thousands of them.
5. A rule that exists in both apps has the same name and the same test cases in both (`personMatch.ts` and
   `PersonMatch.kt`, `housekeeping.ts` and `Housekeeping.kt`…).

## Checking

| What                                               | How                                                                               | Time       |
| -------------------------------------------------- | --------------------------------------------------------------------------------- | ---------- |
| One module                                         | `pnpm exec vitest run --project 'element-web (unit)' apps/web/src/telemat/people` | seconds    |
| Telemat and the parts it changes most              | `node telemat/check.mjs --fast`                                                   | 2 min      |
| Everything: types, format, all unit tests          | `node telemat/check.mjs`                                                          | 6 min      |
| As a person would, in a browser, desktop and phone | `node telemat/scenarios/run.mjs [same-person …]`                                  | 1 min each |
| A big account while a bridge brings in old chats   | `node telemat/scenarios/run.mjs big-account`, `BROWSER=firefox` too               | 2 min      |
| Android                                            | `tools/telemat/check.sh` in telemat-android                                       | 5 min      |

`known-failures.json` has Element's tests that expect what Telemat does differently on purpose. After such a change, run
`check.mjs --accept` and look at what's new in the list before committing it.

## Features

| Feature                                      | Web (`src/telemat/…`)                                             | Android                                         | Server                            |
| -------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------- | --------------------------------- |
| Which messenger a chat is on                 | `origin`, `inboxes`, `nativeChats`                                | `api/telemat/Bridges.kt`, `home/inbox`          | bridges' room topics              |
| Which of one's own accounts                  | `accountProfiles`, `TelematAccountBadge`                          | `OwnAccount.kt`, `OwnAccountBadge.kt`           | `bridge_login.py`                 |
| One person on several messengers             | `people`, `peopleRows`, `personMatch`, `personChooser`            | `People.kt`, `PersonMatch.kt`, `home/people`    | account data                      |
| Own names for chats                          | `chatNames`                                                       | `names/ChatNameSheet.kt`, `telemat/ChatName.kt` | account data                      |
| Bridge housekeeping hidden, no technical IDs | `housekeeping`; js-sdk patch `shownUserId`                        | `Housekeeping.kt`, `UserId.shown`               |                                   |
| Connecting messengers                        | `bridgeLogin`, `accounts`, `connections`                          | `preferences/accounts`                          | `bridge_login.py`, `tab_login.py` |
| Backgrounds                                  | `wallpaper`, `ornaments.json`                                     | `Wallpaper.kt`                                  | `ornaments/`                      |
| Calm, quiet hours, digests                   | `calm`, `quietHours`, `digestNotice`                              | `Calm.kt`, `NotifyHours.kt`                     | account data                      |
| Reminders, "no answer needed"                | `reminders`, `unanswered`                                         | `Reminders.kt`, `home/unanswered`               | account data                      |
| Birthdays                                    | `birthdays`, `birthdayNotice`                                     | `Birthday.kt`, `ChatBirthday.kt`                | Telegram bridge                   |
| Undo sending, not delivered                  | `undoSend`, `delivery`                                            | `SendUndo.kt`, `Delivery.kt`                    | bridges' notices                  |
| Scheduled messages                           | `scheduled`                                                       | `home/scheduled`                                | delayed events                    |
| Deleted messages kept                        | `deletedMessages`                                                 | `DeletedMessages.kt`                            | `keep_deleted.py`                 |
| Transcripts, translation, catch me up        | `transcripts`, `assistant`, `catchUp`                             | `Assistant.kt`, `CatchUpView.kt`                | `stt_proxy.py`, `assistant.py`    |
| Calls: recording, notes                      | `callTools`, `callTranscription`, `callSettings`                  | `call/impl/telemat`                             | `call-tap.js`                     |
| Shared reels and posts                       | `sharedPost`, `TelematSharedPost`                                 | `SharedPost.kt`, `SharedPostView.kt`            |                                   |
| Search in a chat                             | `chatSearch`                                                      | `chatsearch/`                                   | `chat_search.py`                  |
| Phone layout, iPhone                         | `phone`, `phoneBack`, `swipeTabs`, `swipeReply`, `install`        |                                                 |                                   |
| A quick first start                          | `quickStart`, `lastScreen`, `ownKeys`                             |                                                 |                                   |
| Many chats at once                           | `calmly`; js-sdk patch (`getVisibleRooms`, a pause between syncs) |                                                 | `batch_send.py`                   |
| Updates                                      | `appUpdate`, `whatsNew`                                           | `home/update`                                   | `release.json`, GitHub releases   |

Patches to the js-sdk are in `patches/matrix-js-sdk.patch`. English words that differ from Element's come from
`apps/web/scripts/telemat-naming.mjs`.
