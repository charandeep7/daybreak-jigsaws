# Daybreak Jigsaws

Run `npm ci` and `npm run dev`. The Worker serves static assets from public/ and routes /coop/ WebSockets to one SQLite-backed Durable Object per room.
Run `node smoke.cjs http://localhost:8787` with Chrome installed to check desktop and touch play.

Run `npx wrangler whoami` to check the account for charandeep.net, then `npm run deploy` to publish the Worker on jigsaw.charandeep.net.

Solo progress saves in localStorage per picture, difficulty and piece count. Uploads require a name and confirmation. The 3:2 crop is saved in IndexedDB on this browser. No photo is sent to a server. Deleting an uploaded puzzle removes its image and all of its saved boards. Clearing site data also removes saved photos and progress.

## Online co-op

Choose a collection puzzle, size and difficulty. Select **Co-op** and **Create room**. Send the invite link to a friend, or have them enter the code under **Co-op**. The player counter reopens the invite. Treat the link as private. Anyone with the code can take an open seat. Rooms expire 24 hours after creation.

The host’s orientation determines the shared layout. Each player controls their own view. The timer starts when the second player joins and continues through disconnects. Contributions count pieces by seat, including hints. The server validates moves and holds a group for up to 20 seconds after the last drag update. Only completed moves persist. Reload the invite to resume. Restart and shuffle are solo controls.

Run `node coop-smoke.cjs http://localhost:8787` against Wrangler with Chrome installed. It opens separate browser contexts for a desktop host, a touch guest, and a third player. The test creates temporary rooms on the target server.

## Photography

The numbered JPEGs are resized images from Unsplash, in this order.
1. https://images.unsplash.com/photo-1470770841072-f978cf4d019e
2. https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05
3. https://images.unsplash.com/photo-1518791841217-8f162f1e1131
4. https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e
5. https://images.unsplash.com/photo-1507525428034-b723cf961d3e
6. https://images.unsplash.com/photo-1490750967868-88aa4486c946
7. https://images.unsplash.com/photo-1502602898657-3e91760cbb34
8. https://images.unsplash.com/photo-1472396961693-142e6e269027
9. https://images.unsplash.com/photo-1501785888041-af3ef285b470
10. https://images.unsplash.com/photo-1490806843957-31f4c9a91c65
11. https://images.unsplash.com/photo-1516483638261-f4dbaf036963
12. https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1

13. https://images.unsplash.com/photo-1515859005217-8a1f08870f59

Outdoor views use images 5 and 9 along with these photos.

- https://images.unsplash.com/photo-1491555103944-7c647fd857e6
- https://images.unsplash.com/photo-1473448912268-2022ce9509d8

- https://images.unsplash.com/photo-1464822759023-fed622ff2c3b
- https://images.unsplash.com/photo-1499678329028-101435549a4e

The table uses [Wood Table Large](https://polyhaven.com/a/wood_table_large) and [Wood Table 001](https://polyhaven.com/a/wood_table_001) from Poly Haven. The locally hosted Three.js modules, Lucide icons, and fonts include their licenses in public.

## 3D controls

The game requires WebGL 2. Pick a camera preset from 3D view. Drag an empty area to orbit and tilt. Right-drag or Shift-drag to pan, pinch or scroll to zoom, and use Fit to return to the default framing. Tap a piece in Expert to turn it a quarter turn. Hint places the selected piece or a random remaining piece, including any connected neighbors. Drag pieces together to form groups. A matching group will snap into the board as one unit.
