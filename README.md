# Daybreak Jigsaws

Solve a 3D jigsaw at your own pace or share the table with a friend. Play in a desktop or mobile browser with WebGL 2.

**[Play Daybreak](https://jigsaw.charandeep.net)** · [Invite a friend](#invite-a-friend) · [Controls](#controls) · [Run locally](#run-locally)

[![Rue du Soleil, a 48-piece puzzle on the wooden table in the Alpine lodge](docs/images/daybreak.jpg)](https://jigsaw.charandeep.net)

## Choose a puzzle

Open **Gallery** to pick one of 13 photographs. Choose **6, 12, 24, 48, 54, or 96 pieces**, then pick a difficulty and a scene. For a quick first game, try 12 pieces on Relaxed.

| Difficulty | Board | How pieces fit |
| --- | --- | --- |
| **Relaxed** | Faint photo and outlines | Pieces snap into place from farther away. |
| **Classic** | Outlines only | Line up the edges more closely. |
| **Expert** | Blank board | Tap loose pieces to rotate them, then drag them into place. |

Choose **Play solo** to start. To continue later, select the same picture, size, and difficulty on the same browser and choose **Resume solo**.

| Two players solving *Alpine Stillness* | Six table settings to choose from |
| :---: | :---: |
| [![Shared table with two players connected and 12 of 24 pieces placed](docs/images/co-op.jpg)](docs/images/co-op.jpg) | [![Scene picker showing Alpine lodge, Ocean deck, Twilight, Lake terrace, Forest hideout, and Snow peaks](docs/images/scenes.jpg)](docs/images/scenes.jpg) |

## Invite a friend

1. For a collection puzzle, select **Co-op → Create room**. For a [personal photo](#use-your-own-photo), choose **Co-op → Share photo & create room**.
2. Send your friend the invite link. They can open it directly or paste it into **Co-op** and select **Join**. Collection puzzles also accept a 10-character room code. Photo puzzles require the full link.
3. When the counter reads **2/2**, the timer starts. You can both move pieces at once, and each of you can zoom or rotate the view independently.

A piece or group stays locked while your partner moves it. When you finish, the game shows your shared time and how many pieces each player placed, including hints.

### Play another round together

After a solve, either player can choose **Next puzzle**. Pick a size and difficulty, then choose a collection picture, a saved photo, or **Upload photo**. Confirm the choice to start on both screens. The first confirmed selection wins if both players choose at once. If you selected **Admire puzzle**, use **Next puzzle** on the toolbar.

The original invite opens the current board. Each round starts with a fresh timer and piece counts. Changing puzzles keeps the original room expiry. Select **Leave room** to return to solo play.

**Coming back later?** Select the player counter to copy the invite again. Reopen the link to resume the last saved move. Rooms expire **24 hours after creation**, and the timer keeps running through disconnects. Keep the link private because anyone with it can take an open seat.

## Controls

| Action | Mouse or touch |
| --- | --- |
| Place a piece | Drag it to the board. In Relaxed and Classic, you can also tap a piece and then its destination. |
| Build a group | Join matching edges anywhere on the table, then move the group as one. |
| Rotate a piece | In Expert, click or tap a single loose piece to turn it 90°. |
| Lock the view | Tap the padlock beside **3D view** to freeze the camera while you move pieces. Tap it again to unlock. |
| Music and effects | The music note toggles an original instrumental loop. The speaker controls puzzle sounds separately. Music starts off and remembers your choice on this device. |
| Orbit or tilt | Drag an empty area of the table. |
| Pan | Right-drag or hold **Shift** while dragging. |
| Zoom or reset the view | Scroll, pinch, or use **− / +**. Select **Fit** to see the whole table. |
| Get help | **Preview** shows the picture. **Guide** toggles the reference image on the board. **Hint** places the selected group or a random remaining piece. |

**Shuffle** separates loose groups. **Restart** clears the current puzzle. Both are available only in solo play.

## Use your own photo

Choose **Upload**, crop your photo to 3:2, and give the puzzle a name. Solo play keeps the photo on your device.

For two players, select **Co-op → Share photo & create room**. The browser compresses and encrypts a copy of the crop before sending it to private storage. Your original file and puzzle name stay local. The guest can reopen the puzzle without the host online.

**Keep the link and room code private.** The link contains the room key. Someone joining a collection round by code can receive the key from the other seated player through an encrypted exchange. This gives them access to later photo rounds. Anyone with the link can access the photo when a seat is open and could keep a copy. The game does not add it to the guest’s gallery. Photo access ends when the board changes or the room expires. Removing the host’s local puzzle does not revoke an active invite.

The browser stores photos in IndexedDB and solo progress in localStorage. Deleting a puzzle under **Gallery → My photos** removes its image and all its saved boards. Clearing site data also removes local photos and progress.

## Run locally

Install Node.js 22.19 or newer and npm. From the repository root, run the following commands.

```sh
npm ci
npm run dev
```

Open [localhost:8787](http://localhost:8787). To try co-op on one computer, create a room and open its invite in a second browser window.

### How co-op works

[Three.js](public/app.js) renders the scene in each browser. The [Cloudflare Worker](worker.js) routes WebSocket connections at `/coop/<code>` to one SQLite-backed Durable Object per room.

- The host’s screen orientation sets the shared layout. Both clients and the server use the same [board and snapping rules](public/board.js).
- The [WebSocket client](public/coop.js) sends live cursor and drag updates. The server checks moves, releases stale locks after 20 seconds, and saves committed moves.
- WebSocket hibernation lets idle rooms sleep while players stay connected. An alarm deletes the room after 24 hours.

### Photo storage

[Photo sharing](public/share.js) uses a fresh AES-256-GCM key per room and a new random 96-bit IV per upload over HTTPS or localhost. The key stays in the URL fragment. Photo-first rooms use a truncated SHA-256 digest as the room ID. Collection-first rooms retain their short code. R2 stores only the IV and ciphertext. Switching boards discards the previous photo. The room alarm deletes the remaining object after 24 hours and the server checks expiry on access.

Local Wrangler uses simulated R2. For a separate deployment, configure a private Standard bucket as `PHOTOS` and add a one-day lifecycle rule for `rooms/` as backup cleanup. Uploads are limited to 1 MiB each, 30 per source IP and 1,000 overall per UTC day. Each photo allows 100 downloads.

### Test and deploy

With Chrome installed and the local server running, open a second terminal.

```sh
# Solo play on desktop and touch screens
node smoke.cjs http://localhost:8787

# Two players, a rejected third player, rejoining, and Expert rotation
node coop-smoke.cjs http://localhost:8787

# Encrypted sample photo, host-independent rejoin, camera lock and music
node photo-smoke.cjs http://localhost:8787
```

The co-op test creates temporary rooms on the target server. For deployment, review the Worker name, custom domain, and Durable Object binding in [wrangler.jsonc](wrangler.jsonc). The current configuration targets **jigsaw.charandeep.net**. Check the account with `npx wrangler whoami` before running `npm run deploy`.

<details>
<summary><strong>Photography, textures, and licenses</strong></summary>

**Puzzle photography** from Unsplash, in gallery order

[Alpine Stillness](https://images.unsplash.com/photo-1470770841072-f978cf4d019e) · [Highland Mist](https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05) · [Soft Paws](https://images.unsplash.com/photo-1518791841217-8f162f1e1131) · [Kyoto at Dusk](https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e) · [Morning Tide](https://images.unsplash.com/photo-1507525428034-b723cf961d3e) · [Golden Bloom](https://images.unsplash.com/photo-1490750967868-88aa4486c946) · [Paris in Pink](https://images.unsplash.com/photo-1502602898657-3e91760cbb34) · [Valley Pines](https://images.unsplash.com/photo-1472396961693-142e6e269027) · [Lake of Dreams](https://images.unsplash.com/photo-1501785888041-af3ef285b470) · [Fuji in Bloom](https://images.unsplash.com/photo-1490806843957-31f4c9a91c65) · [Italian Riviera](https://images.unsplash.com/photo-1516483638261-f4dbaf036963) · [The Boathouse](https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1) · [Rue du Soleil](https://images.unsplash.com/photo-1515859005217-8a1f08870f59)

**Outdoor views** use Morning Tide and Lake of Dreams alongside four additional Unsplash photographs.

[Photo 1](https://images.unsplash.com/photo-1491555103944-7c647fd857e6) · [Photo 2](https://images.unsplash.com/photo-1473448912268-2022ce9509d8) · [Photo 3](https://images.unsplash.com/photo-1464822759023-fed622ff2c3b) · [Photo 4](https://images.unsplash.com/photo-1499678329028-101435549a4e)

**Table textures** from Poly Haven · [Wood Table Large](https://polyhaven.com/a/wood_table_large) · [Wood Table 001](https://polyhaven.com/a/wood_table_001)

**Bundled licenses** · [Three.js](public/three-LICENSE.txt) · [Lucide](public/icons-LICENSE.txt) · [DM Sans](public/dm-sans-LICENSE.txt) · [Fraunces](public/fraunces-LICENSE.txt)

</details>
