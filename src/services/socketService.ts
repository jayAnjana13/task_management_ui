import { io, Socket } from "socket.io-client";
import { storage } from "@/lib/utils";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || " ";

class SocketService {
  private socket: Socket | null = null;
  private listeners: Map<string, Set<Function>> = new Map();

  // Connect to WebSocket server
  connect(): Socket {
    if (this.socket) {
      if (!this.socket.active) {
        this.socket.connect();
      }
      return this.socket;
    }

    this.socket = io(WS_URL, {
      // Evaluated on every connection attempt, so reconnects use the current token
      auth: (callback) => callback({ token: storage.get("accessToken") }),
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });

    this.socket.on("connect", () => {
      console.log("Connected to WebSocket server");
    });

    this.socket.on("disconnect", (reason) => {
      console.log("Disconnected from WebSocket server:", reason);
    });

    this.socket.on("connect_error", (error) => {
      console.error("WebSocket connection error:", error);
    });

    this.socket.on("error", (error) => {
      console.error("WebSocket error:", error);
      this.emit("socket-error", error);
    });

    return this.socket;
  }

  // Disconnect from WebSocket server
  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.listeners.clear();
  }

  // Get socket instance
  getSocket(): Socket | null {
    return this.socket;
  }

  // Check if connected
  isConnected(): boolean {
    return this.socket?.connected || false;
  }

  // Join a project room
  joinProject(projectId: string): void {
    this.socket?.emit("join-project", projectId);
  }

  // Leave a project room
  leaveProject(projectId: string): void {
    this.socket?.emit("leave-project", projectId);
  }

  // Send a message
  sendMessage(projectId: string, content: string, replyToId?: string): void {
    this.socket?.emit("send-message", { projectId, content, replyToId });
  }

  // Send a direct message
  sendDirectMessage(
    recipientId: string,
    content: string,
    replyToId?: string,
  ): Promise<void> {
    const socket = this.socket;
    if (!socket?.connected) {
      return Promise.reject(new Error("Chat is disconnected. Please reconnect before sending."));
    }

    return new Promise((resolve, reject) => {
      socket.timeout(10000).emit(
        "send-direct-message",
        { recipientId, content, replyToId },
        (error: Error | null, result?: { success: boolean; message?: string }) => {
          if (error || !result) {
            reject(new Error("Could not confirm delivery. Check the conversation before retrying."));
          } else if (!result.success) {
            reject(new Error(result.message || "Failed to send direct message."));
          } else {
            resolve();
          }
        },
      );
    });
  }

  // Edit a message
  editMessage(messageId: string, content: string): void {
    this.socket?.emit("edit-message", { messageId, content });
  }

  // Delete a message
  deleteMessage(messageId: string, projectId?: string): void {
    this.socket?.emit("delete-message", { messageId, projectId });
  }

  // Start typing indicator
  startTyping(projectId: string): void {
    this.socket?.emit("typing-start", projectId);
  }

  // Start typing indicator in direct chat
  startDirectTyping(recipientId: string): void {
    this.socket?.emit("typing-start", { recipientId });
  }

  // Stop typing indicator
  stopTyping(projectId: string): void {
    this.socket?.emit("typing-stop", projectId);
  }

  // Stop typing indicator in direct chat
  stopDirectTyping(recipientId: string): void {
    this.socket?.emit("typing-stop", { recipientId });
  }

  // Get active users in a project
  getActiveUsers(projectId: string): void {
    this.socket?.emit("get-active-users", projectId);
  }

  // Subscribe to events
  on<T = any>(event: string, callback: (data: T) => void): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(callback);
    this.socket?.on(event, callback);
  }

  // Unsubscribe from events
  off(event: string, callback?: Function): void {
    if (callback) {
      this.listeners.get(event)?.delete(callback);
      this.socket?.off(event, callback as any);
    } else {
      this.listeners.delete(event);
      this.socket?.off(event);
    }
  }

  // Emit custom event (for internal use)
  private emit(event: string, data: any): void {
    this.listeners.get(event)?.forEach((callback) => callback(data));
  }
}

// Export singleton instance
export const socketService = new SocketService();

// Hook-friendly wrapper
export function useSocketEvents(
  events: Record<string, (data: any) => void>,
  deps: any[] = [],
) {
  // This should be used within useEffect in components
  return {
    subscribe: () => {
      Object.entries(events).forEach(([event, handler]) => {
        socketService.on(event, handler);
      });
    },
    unsubscribe: () => {
      Object.entries(events).forEach(([event, handler]) => {
        socketService.off(event, handler);
      });
    },
  };
}
