const { WebSocketServer } = require("ws");
const http = require("http");

// Create a simple HTTP fallback server to satisfy Render's health checks
const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain", "Access-Control-Allow-Origin": "*" });
  res.end("Cyber Arena 3D WebSocket Gateway Active!");
});

const wss = new WebSocketServer({ noServer: true });

// Track active rooms and client connections
// Each room maps to a Set of active WebSocket client connections
const rooms = new Map();

wss.on("connection", (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const roomId = url.searchParams.get("room") || "lobby-neon-sandbox";
  
  // Assign the room and user details to this client connection
  ws.room = roomId;
  ws.userId = null;

  // Initialize room set if it doesn't exist yet
  if (!rooms.has(roomId)) {
    rooms.set(roomId, new Set());
  }
  rooms.get(roomId).add(ws);

  ws.on("message", (message) => {
    try {
      const data = JSON.parse(message);

      // Register player profiles to their socket connections
      if (data.type === "register") {
        ws.userId = data.userId;
      }

      // Broadcast coordinates, combat frames, or chats to everyone else in this specific room
      const roomClients = rooms.get(ws.room);
      if (roomClients) {
        for (const client of roomClients) {
          if (client !== ws && client.readyState === ws.OPEN) {
            client.send(message.toString());
          }
        }
      }
    } catch (e) {
      console.error("Frame parsing failure:", e);
    }
  });

  ws.on("close", () => {
    const roomClients = rooms.get(ws.room);
    if (roomClients) {
      roomClients.delete(ws);
      
      // Notify remaining players in the room that this player left
      if (ws.userId) {
        const leavePayload = JSON.stringify({ type: "removed", userId: ws.userId });
        for (const client of roomClients) {
          if (client.readyState === ws.OPEN) {
            client.send(leavePayload);
          }
        }
      }

      // Clean up empty rooms to save memory
      if (roomClients.size === 0) {
        rooms.delete(ws.room);
      }
    }
  });

  ws.on("error", (error) => {
    console.error("Socket error encountered:", error);
  });
});

server.on("upgrade", (request, socket, head) => {
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit("connection", ws, request);
  });
});

// Start our server on the port provided by Render (or fallback to 3000 locally)
const PORT = process.env.PORT || 3000;
server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server is running and listening on port ${PORT}`);
});