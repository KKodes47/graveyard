# Graveyard Chrome extension

Chrome does not let a web page read or change your bookmarks. This extension does that for the
Graveyard app running on your own computer, and nothing else.

## Install (unpacked)

1. Start the app: `npm run dev` in the project folder, then open http://localhost:5173.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select this `extension` folder.
4. Refresh the Graveyard tab.
5. Click the extension icon → **Import bookmarks and open Graveyard**.
6. Decide in the app, open **Apply**, and confirm the delete in this popup. A page script cannot skip that step.

After pulling a new version, click **Reload** on the Graveyard card in `chrome://extensions`
(the card shows the version, currently **0.6.0**) and refresh the app tab.

## What it can and can't do

- It only accepts messages from the local app (`http://localhost:5173` and `http://127.0.0.1:5173`).
- Every message is checked against a strict schema, its origin, and a one-time nonce (no replays).
- Accepted messages: `ping`, `apply`, `restore`, `visits`, `health`. `apply` and `restore` only queue work; nothing changes until you confirm in the popup.
- A live bookmark backup is taken and verified before any delete. **Restore** puts back only the deletes that succeeded, once.
- Nothing is sent to any server. Bookmark IDs stay on this machine.

## Permissions

| Permission | Why |
| --- | --- |
| `bookmarks` | Read your bookmarks for import; delete and restore after you confirm. |
| `storage` | Keep the verified backups and the delete journal. |
| `scripting` | Hand an import to the open Graveyard tab if its content script hasn't started yet. |
| `activeTab` | Save the current tab from the popup. |
| `history` *(optional)* | Find bookmarks you never opened. Asked for from the popup, only if you use it. |
| `http(s)://*/*` *(optional)* | Check whether bookmarked links are dead. Asked for from the popup, only if you use it. |

There is no `tabs` permission.
