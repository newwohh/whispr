import React, { useContext, useEffect, useRef, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  IconButton,
  TextField,
  Typography,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from "@mui/material";
import { motion } from "framer-motion";
import { v4 as uuid } from "uuid";
import Background from "../components/Background/Background";
import { ChatsContext } from "../context/ChatContext";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import PublicRoundedIcon from "@mui/icons-material/PublicRounded";
import SendRoundedIcon from "@mui/icons-material/SendRounded";
import DoneRoundedIcon from "@mui/icons-material/DoneRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import { useNavigate } from "react-router-dom";
import { titleHandler } from "../actions/actions";
import { createChatSocket, fetchChatHistory, formatMessageTime, MAX_MESSAGE_LENGTH, mergeChatMessages, sendChatMessage } from "../services/chatSocket";

function WorldChat() {
  const { user, setUser } = useContext(ChatsContext);
  const [messages, setMessages] = useState([
    {
      id: "system-welcome",
      username: "System",
      message: "Welcome to Whispr World Chat! Say hello to the globe.",
      date: new Date().toISOString(),
    },
  ]);
  const [message, setMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const retryMessage = useRef(null);
  const [isConnected, setIsConnected] = useState(false);
  const [editNameOpen, setEditNameOpen] = useState(false);
  const [tempName, setTempName] = useState("");

  const messagesEndRef = useRef(null);
  const chatSocketRef = useRef(null);
  const navigate = useNavigate();

  // Determine current active username
  const currentUsername =
    user?.user?.name || user?.name || user?.username || "Guest";

  useEffect(() => {
    titleHandler("World Chat");

    const receive = (incoming) => {
      const records = incoming.map((item) => ({
        id: item.id,
        username: item.senderId,
        message: item.text,
        date: item.date,
      }));
      setMessages((previous) => [
        previous[0],
        ...mergeChatMessages(previous.slice(1), records),
      ]);
    };
    const socket = createChatSocket("world", {
      onConnect: () => setIsConnected(true),
      onDisconnect: () => setIsConnected(false),
      onMessage: (item) => receive([item]),
      onHistory: receive,
    });
    chatSocketRef.current = socket;
    const historyRequest = new AbortController();
    fetchChatHistory("world", undefined, historyRequest.signal)
      .then((history) => { if (!historyRequest.signal.aborted) receive(history); })
      .catch(() => { /* WebSocket history also loads when the connection is ready. */ });
    return () => {
      historyRequest.abort();
      chatSocketRef.current = null;
      socket.close();
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const submit = async (event) => {
    event.preventDefault();
    const text = message.trim();
    if (!text || isSending) return;
    const previousAttempt = retryMessage.current;
    const payload = previousAttempt?.text === text && previousAttempt.senderId === currentUsername
      ? previousAttempt
      : { id: uuid(), text, senderId: currentUsername };
    retryMessage.current = payload;
    setIsSending(true);
    setSendError("");
    try {
      const saved = await sendChatMessage(chatSocketRef.current, "world", payload);
      setMessages((previous) => [
        previous[0],
        ...mergeChatMessages(previous.slice(1), [{
          id: saved.id,
          username: saved.senderId,
          message: saved.text,
          date: saved.date,
        }]),
      ]);
      retryMessage.current = null;
      setMessage("");
    } catch (error) {
      setSendError(error.message || "Message could not be sent");
    } finally {
      setIsSending(false);
    }
  };

  const handleUpdateName = () => {
    if (tempName.trim()) {
      const trimmed = tempName.trim();
      const updatedUser = {
        ...(user || {}),
        user: {
          ...(user?.user || {}),
          name: trimmed,
        },
      };
      if (setUser) {
        setUser(updatedUser);
      }
      try {
        localStorage.setItem("user", JSON.stringify(updatedUser));
      } catch (err) {
        // ignore
      }
    }
    setEditNameOpen(false);
  };

  const getInitials = (name) => {
    if (!name) return "?";
    return name.charAt(0).toUpperCase();
  };

  return (
    <Box
      sx={{
        width: "100vw",
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        p: { xs: 0, md: 3 },
        backgroundColor: "#000000",
      }}
    >
      <Background />

      <Box
        sx={{
          width: { xs: "100%", md: "min(1100px, 94vw)" },
          height: { xs: "100vh", md: "min(860px, 90vh)" },
          borderRadius: { xs: 0, md: "16px" },
          backgroundColor: "#09090b",
          border: { xs: "none", md: "1px solid rgba(255, 255, 255, 0.12)" },
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* World Chat Header */}
        <Box
          sx={{
            padding: { xs: "12px 16px", sm: "16px 24px" },
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: "1px solid rgba(255, 255, 255, 0.1)",
            background: "#09090b",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
            <IconButton
              onClick={() => navigate(-1)}
              sx={{
                color: "#a1a1aa",
                p: 0.8,
                borderRadius: "8px",
                background: "rgba(255, 255, 255, 0.04)",
                "&:hover": { color: "#ffffff", backgroundColor: "rgba(255, 255, 255, 0.1)" },
              }}
            >
              <ArrowBackRoundedIcon sx={{ fontSize: 20 }} />
            </IconButton>

            <Box
              sx={{
                width: 38,
                height: 38,
                borderRadius: "8px",
                backgroundColor: "rgba(255, 255, 255, 0.08)",
                border: "1px solid rgba(255, 255, 255, 0.2)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#ffffff",
              }}
            >
              <PublicRoundedIcon sx={{ fontSize: 20 }} />
            </Box>

            <Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "#ffffff", lineHeight: 1.2 }}>
                  World Chat
                </Typography>
                <Chip
                  label={isConnected ? "LIVE" : "RECONNECTING"}
                  size="small"
                  sx={{
                    height: 18,
                    fontSize: "0.65rem",
                    fontWeight: 800,
                    backgroundColor: isConnected ? "rgba(34, 197, 94, 0.2)" : "rgba(239, 68, 68, 0.2)",
                    color: isConnected ? "#4ade80" : "#f87171",
                    border: `1px solid ${isConnected ? "rgba(74, 222, 128, 0.3)" : "rgba(239, 68, 68, 0.3)"}`,
                  }}
                />
              </Box>
              <Typography variant="caption" sx={{ color: "#a1a1aa", fontSize: "0.75rem" }}>
                Public global community stream backed by MongoDB & WebSockets
              </Typography>
            </Box>
          </Box>

          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
            {/* Active user handle chip */}
            <Chip
              onClick={() => {
                setTempName(currentUsername);
                setEditNameOpen(true);
              }}
              icon={<EditRoundedIcon sx={{ fontSize: "14px !important", color: "#a1a1aa" }} />}
              label={`@${currentUsername}`}
              size="small"
              sx={{
                cursor: "pointer",
                backgroundColor: "rgba(255, 255, 255, 0.06)",
                color: "#ffffff",
                border: "1px solid rgba(255, 255, 255, 0.15)",
                "&:hover": { backgroundColor: "rgba(255, 255, 255, 0.12)" },
              }}
            />

            <Button
              size="small"
              onClick={() => navigate("/chat")}
              sx={{
                display: { xs: "none", sm: "inline-flex" },
                fontSize: "0.8rem",
                color: "#ffffff",
                borderColor: "rgba(255, 255, 255, 0.25)",
                "&:hover": { borderColor: "#ffffff" },
              }}
              variant="outlined"
            >
              Direct Messages
            </Button>
          </Box>
        </Box>

        {/* Message Stream */}
        <Box
          sx={{
            flex: 1,
            overflowY: "auto",
            padding: { xs: "16px 14px", sm: "24px 28px" },
            display: "flex",
            flexDirection: "column",
            gap: 1.8,
            background: "#000000",
          }}
        >
          {messages.map((item, index) => {
            const isMe = item.username === currentUsername;
            const timeStr = formatMessageTime(item.date);

            return (
              <motion.div
                key={item.id || index}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.15 }}
                style={{
                  display: "flex",
                  justifyContent: isMe ? "flex-end" : "flex-start",
                  width: "100%",
                }}
              >
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "flex-end",
                    gap: 1.2,
                    maxWidth: { xs: "88%", sm: "75%", md: "65%" },
                    flexDirection: isMe ? "row-reverse" : "row",
                  }}
                >
                  <Avatar
                    sx={{
                      width: 32,
                      height: 32,
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      bgcolor: isMe ? "#ffffff" : "#27272a",
                      color: isMe ? "#000000" : "#ffffff",
                      border: "1px solid rgba(255, 255, 255, 0.12)",
                      mb: 0.5,
                    }}
                  >
                    {getInitials(item.username)}
                  </Avatar>

                  <Box sx={{ display: "flex", flexDirection: "column", alignItems: isMe ? "flex-end" : "flex-start" }}>
                    <Typography
                      variant="caption"
                      sx={{
                        color: "#a1a1aa",
                        fontSize: "0.72rem",
                        fontWeight: 600,
                        mb: 0.3,
                        px: 0.5,
                      }}
                    >
                      {item.username}
                    </Typography>

                    <Box
                      sx={{
                        padding: "10px 16px",
                        borderRadius: isMe ? "12px 12px 3px 12px" : "12px 12px 12px 3px",
                        backgroundColor: isMe ? "#ffffff" : "#27272a",
                        border: isMe ? "none" : "1px solid rgba(255, 255, 255, 0.08)",
                        color: isMe ? "#000000" : "#ffffff",
                        wordBreak: "break-word",
                      }}
                    >
                      <Typography
                        variant="body2"
                        sx={{
                          fontSize: "0.92rem",
                          lineHeight: 1.5,
                          fontWeight: isMe ? 500 : 400,
                        }}
                      >
                        {item.message}
                      </Typography>

                      {timeStr && (
                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "flex-end",
                            gap: 0.5,
                            mt: 0.4,
                          }}
                        >
                          <Typography
                            variant="caption"
                            sx={{
                              fontSize: "0.68rem",
                              color: isMe ? "rgba(0, 0, 0, 0.6)" : "#a1a1aa",
                            }}
                          >
                            {timeStr}
                          </Typography>
                          {isMe && (
                            <DoneRoundedIcon titleAccess="Saved by server"
                              sx={{
                                fontSize: 13,
                                color: "rgba(0, 0, 0, 0.7)",
                              }}
                            />
                          )}
                        </Box>
                      )}
                    </Box>
                  </Box>
                </Box>
              </motion.div>
            );
          })}
          <div ref={messagesEndRef} />
        </Box>

        {sendError && <Alert severity="error">{sendError}. Press Send to retry.</Alert>}

        {/* Input Bar */}
        <Box
          component="form"
          onSubmit={submit}
          sx={{
            padding: { xs: "12px 14px", sm: "16px 24px" },
            borderTop: "1px solid rgba(255, 255, 255, 0.1)",
            background: "#09090b",
            display: "flex",
            alignItems: "center",
            gap: 1.2,
          }}
        >
          <TextField
            fullWidth
            size="small"
            placeholder={`Broadcast as @${currentUsername}...`}
            value={message}
            disabled={isSending}
            inputProps={{ maxLength: MAX_MESSAGE_LENGTH }}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit(e);
              }
            }}
            sx={{
              "& .MuiOutlinedInput-root": {
                borderRadius: "8px",
                backgroundColor: "rgba(255, 255, 255, 0.04)",
                fontSize: "0.92rem",
              },
            }}
          />

          <Button
            type="submit"
            variant="contained"
            disabled={!message.trim() || isSending}
            endIcon={<SendRoundedIcon sx={{ fontSize: "16px !important" }} />}
            sx={{
              py: 1.1,
              px: { xs: 2, sm: 3 },
              borderRadius: "8px",
              backgroundColor: "#ffffff",
              color: "#000000",
              fontWeight: 700,
              fontSize: "0.875rem",
              "&:hover": {
                backgroundColor: "#e4e4e7",
              },
            }}
          >
            Send
          </Button>
        </Box>
      </Box>

      {/* Nickname Edit Modal */}
      <Dialog
        open={editNameOpen}
        onClose={() => setEditNameOpen(false)}
        PaperProps={{
          sx: {
            backgroundColor: "#18181b",
            color: "#ffffff",
            borderRadius: "14px",
            border: "1px solid rgba(255, 255, 255, 0.15)",
            p: 1,
            minWidth: 300,
          },
        }}
      >
        <DialogTitle sx={{ fontWeight: 700, fontSize: "1.1rem" }}>
          Change Nickname
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ color: "#a1a1aa", mb: 2 }}>
            Choose a display handle for the World Chat room:
          </Typography>
          <TextField
            fullWidth
            autoFocus
            size="small"
            value={tempName}
            onChange={(e) => setTempName(e.target.value)}
            placeholder="e.g. Neo, CyberNinja..."
            sx={{
              "& .MuiOutlinedInput-root": {
                borderRadius: "8px",
                backgroundColor: "rgba(255, 255, 255, 0.05)",
                color: "#ffffff",
              },
            }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setEditNameOpen(false)} sx={{ color: "#a1a1aa" }}>
            Cancel
          </Button>
          <Button
            onClick={handleUpdateName}
            variant="contained"
            sx={{
              backgroundColor: "#ffffff",
              color: "#000000",
              fontWeight: 700,
              "&:hover": { backgroundColor: "#e4e4e7" },
            }}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

export default WorldChat;
