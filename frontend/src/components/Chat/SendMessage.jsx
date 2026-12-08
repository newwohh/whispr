import React, { useContext, useEffect, useRef, useState } from "react";
import { UserContext } from "../../context/UserContext";
import {
  Alert,
  Avatar,
  Box,
  IconButton,
  TextField,
  Typography,
  ClickAwayListener,
  Button,
} from "@mui/material";
import { v4 as uuid } from "uuid";
import { ChatsContext } from "../../context/ChatContext";
import { motion, AnimatePresence } from "framer-motion";
import EmojiPicker, { Theme as EmojiTheme } from "emoji-picker-react";
import EmojiEmotionsOutlinedIcon from "@mui/icons-material/EmojiEmotionsOutlined";
import SendRoundedIcon from "@mui/icons-material/SendRounded";
import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import ChatBubbleOutlineRoundedIcon from "@mui/icons-material/ChatBubbleOutlineRounded";
import DoneRoundedIcon from "@mui/icons-material/DoneRounded";
import PublicRoundedIcon from "@mui/icons-material/PublicRounded";
import { useNavigate } from "react-router-dom";
import { createChatSocket, fetchChatHistory, MAX_MESSAGE_LENGTH, mergeChatMessages, sendChatMessage } from "../../services/chatSocket";

function SendMessage() {
  const [showEmoji, setShowEmoji] = useState(false);
  const [text, setText] = useState("");
  const [messages, setMessages] = useState([]);
  const [isConnected, setIsConnected] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const retryMessage = useRef(null);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const socketRef = useRef(null);
  const { selectedUser, setSelectedUser } = useContext(UserContext);
  const { user } = useContext(ChatsContext);
  const navigate = useNavigate();

  const currentUser = String(user?.user?.id ?? "");
  const accessToken = user?.token?.access;
  const recipient = selectedUser?.selectedUid;
  const isUserSelected = Boolean(accessToken && selectedUser?.name && /^[1-9]\d*$/.test(recipient));
  const room = `direct/${recipient}`;

  useEffect(() => {
    if (!isUserSelected) return;
    const receive = (incoming) => {
      setMessages((previous) => mergeChatMessages(previous, incoming));
    };
    const socket = createChatSocket(room, {
      accessToken,
      onConnect: () => setIsConnected(true),
      onDisconnect: (code) => {
        setIsConnected(false);
        if (code === 1008) setSendError("Conversation unavailable. Sign in again to reconnect.");
      },
      onMessage: (item) => receive([item]),
      onHistory: receive,
    });
    socketRef.current = socket;
    const historyRequest = new AbortController();
    fetchChatHistory(room, accessToken, historyRequest.signal)
      .then((history) => { if (!historyRequest.signal.aborted) receive(history); })
      .catch(() => { /* WebSocket history also loads when the connection is ready. */ });
    return () => {
      historyRequest.abort();
      socketRef.current = null;
      socket.close();
    };
  }, [accessToken, isUserSelected, room]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async () => {
    const messageText = text.trim();
    if (!messageText || !isUserSelected || isSending) return;

    const payload = retryMessage.current?.text === messageText
      ? retryMessage.current
      : { id: uuid(), text: messageText };
    retryMessage.current = payload;
    setIsSending(true);
    setSendError("");
    try {
      const saved = await sendChatMessage(socketRef.current, room, payload, accessToken);
      setMessages((previous) => mergeChatMessages(previous, [saved]));
      retryMessage.current = null;
      setText("");
    } catch (error) {
      setSendError(error.message || "Message could not be sent");
    } finally {
      setIsSending(false);
    }
  };

  const handleEmojiClick = (emojiData) => {
    if (!isSending && emojiData?.emoji && text.length + emojiData.emoji.length <= MAX_MESSAGE_LENGTH) {
      setText((prev) => prev + emojiData.emoji);
    }
  };

  const formatMessageTime = (dateObj) => {
    if (!dateObj) return "";
    try {
      if (typeof dateObj === "string" || typeof dateObj === "number") {
        return new Date(dateObj).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      }
      if (typeof dateObj.toDate === "function") {
        return dateObj.toDate().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      }
      if (dateObj.seconds) {
        return new Date(dateObj.seconds * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      }
    } catch (e) {
      // fallback
    }
    return "";
  };

  if (!isUserSelected) {
    return (
      <Box
        sx={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: 4,
          textAlign: "center",
          background: "#000000",
        }}
      >
        <Box
          sx={{
            width: 64,
            height: 64,
            borderRadius: "14px",
            backgroundColor: "rgba(255, 255, 255, 0.08)",
            border: "1px solid rgba(255, 255, 255, 0.2)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            mb: 2.5,
            color: "#ffffff",
          }}
        >
          <ChatBubbleOutlineRoundedIcon sx={{ fontSize: 30 }} />
        </Box>
        <Typography variant="h5" sx={{ fontWeight: 700, color: "#ffffff", mb: 1 }}>
          Your Whispr Messages
        </Typography>
        <Typography
          variant="body2"
          sx={{ color: "#a1a1aa", maxWidth: "380px", mb: 3.5, lineHeight: 1.6 }}
        >
          Select a contact from the sidebar to start a real-time conversation or jump into the open global channel.
        </Typography>
        <Button
          variant="outlined"
          startIcon={<PublicRoundedIcon />}
          onClick={() => navigate("/worldchat")}
          sx={{
            borderRadius: "8px",
            borderColor: "rgba(255, 255, 255, 0.3)",
            color: "#ffffff",
            "&:hover": {
              borderColor: "#ffffff",
              backgroundColor: "rgba(255, 255, 255, 0.08)",
            },
          }}
        >
          Open World Chat Room
        </Button>
      </Box>
    );
  }

  const selectedName = selectedUser.name;
  const initial = selectedName.charAt(0).toUpperCase();

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        width: "100%",
        background: "#000000",
        position: "relative",
      }}
    >
      {/* Active Chat Header */}
      <Box
        sx={{
          padding: { xs: "12px 16px", sm: "16px 20px" },
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid rgba(255, 255, 255, 0.1)",
          background: "#09090b",
          zIndex: 5,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
          {/* Back button for mobile */}
          <IconButton
            onClick={() => setSelectedUser({ name: "", selectedUid: "" })}
            sx={{
              display: { xs: "inline-flex", md: "none" },
              color: "#a1a1aa",
              p: 0.5,
              mr: 0.5,
              "&:hover": { color: "#ffffff" },
            }}
          >
            <ArrowBackRoundedIcon />
          </IconButton>

          <Box sx={{ position: "relative" }}>
            <Avatar
              sx={{
                width: 40,
                height: 40,
                fontSize: "1rem",
                fontWeight: 700,
                backgroundColor: "#ffffff",
                color: "#000000",
              }}
            >
              {initial}
            </Avatar>
            <Box
              sx={{
                position: "absolute",
                bottom: 1,
                right: 1,
                width: 9,
                height: 9,
                bgcolor: isConnected ? "#4ade80" : "#ffffff",
                borderRadius: "50%",
                border: "2px solid #000000",
              }}
            />
          </Box>

          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, color: "#ffffff", lineHeight: 1.2 }}>
              {selectedName}
            </Typography>
            <Typography variant="caption" sx={{ color: isConnected ? "#4ade80" : "#a1a1aa", fontSize: "0.75rem", display: "flex", alignItems: "center", gap: 0.5 }}>
              ● {isConnected ? "Connected live" : "Connecting..."}
            </Typography>
          </Box>
        </Box>
      </Box>

      {/* Message Timeline */}
      <Box
        sx={{
          flex: 1,
          overflowY: "auto",
          padding: { xs: "16px 14px", sm: "20px 24px" },
          display: "flex",
          flexDirection: "column",
          gap: 1.5,
          background: "#000000",
        }}
      >
        {messages.length === 0 ? (
          <Box sx={{ my: "auto", textAlign: "center", color: "#71717a" }}>
            <Typography variant="body2" sx={{ fontSize: "0.9rem" }}>
              No messages yet with {selectedName}.
            </Typography>
            <Typography variant="caption" sx={{ color: "#71717a" }}>
              Send a greeting below to start the conversation! 👋
            </Typography>
          </Box>
        ) : (
          messages.map((msg, idx) => {
            const isMe = msg.senderId === currentUser;
            const timeString = formatMessageTime(msg.date);

            return (
              <motion.div
                key={msg.id || idx}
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
                    gap: 1,
                    maxWidth: { xs: "85%", sm: "70%" },
                    flexDirection: isMe ? "row-reverse" : "row",
                  }}
                >
                  {!isMe && (
                    <Avatar
                      sx={{
                        width: 28,
                        height: 28,
                        fontSize: "0.75rem",
                        bgcolor: "#27272a",
                        color: "#ffffff",
                        border: "1px solid rgba(255, 255, 255, 0.1)",
                        mb: 0.5,
                      }}
                    >
                      {initial}
                    </Avatar>
                  )}

                  <Box
                    sx={{
                      padding: "10px 15px",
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
                      {msg.text}
                    </Typography>

                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "flex-end",
                        gap: 0.5,
                        mt: 0.5,
                      }}
                    >
                      {timeString && (
                        <Typography
                          variant="caption"
                          sx={{
                            fontSize: "0.68rem",
                            color: isMe ? "rgba(0, 0, 0, 0.6)" : "#a1a1aa",
                          }}
                        >
                          {timeString}
                        </Typography>
                      )}
                      {isMe && (
                        <DoneRoundedIcon titleAccess="Saved by server"
                          sx={{ fontSize: 13, color: "rgba(0, 0, 0, 0.7)" }}
                        />
                      )}
                    </Box>
                  </Box>
                </Box>
              </motion.div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </Box>

      {/* Input Bar */}
      <Box
        sx={{
          padding: { xs: "12px 14px", sm: "16px 20px" },
          borderTop: "1px solid rgba(255, 255, 255, 0.1)",
          background: "#09090b",
          position: "relative",
        }}
      >
        {/* Emoji Picker Popover */}
        <AnimatePresence>
          {showEmoji && (
            <ClickAwayListener onClickAway={() => setShowEmoji(false)}>
              <Box
                sx={{
                  position: "absolute",
                  bottom: "75px",
                  left: { xs: "10px", sm: "20px" },
                  zIndex: 20,
                  boxShadow: "0 15px 40px rgba(0, 0, 0, 0.9)",
                  borderRadius: "12px",
                  border: "1px solid rgba(255, 255, 255, 0.15)",
                  overflow: "hidden",
                }}
              >
                <EmojiPicker
                  theme={EmojiTheme.DARK}
                  onEmojiClick={handleEmojiClick}
                  searchPlaceHolder="Search emoji..."
                  width={320}
                  height={400}
                />
              </Box>
            </ClickAwayListener>
          )}
        </AnimatePresence>

        {sendError && <Alert severity="error" sx={{ mb: 1 }}>{sendError}</Alert>}
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <IconButton
            onClick={() => setShowEmoji(!showEmoji)}
            sx={{
              color: showEmoji ? "#ffffff" : "#a1a1aa",
              backgroundColor: showEmoji ? "rgba(255, 255, 255, 0.1)" : "transparent",
              "&:hover": { color: "#ffffff", backgroundColor: "rgba(255, 255, 255, 0.08)" },
            }}
          >
            <EmojiEmotionsOutlinedIcon />
          </IconButton>

          <TextField
            inputRef={inputRef}
            fullWidth
            size="small"
            placeholder={`Message ${selectedName}...`}
            value={text}
            disabled={isSending}
            inputProps={{ maxLength: MAX_MESSAGE_LENGTH }}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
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

          <IconButton
            onClick={handleSend}
            aria-label="Send message"
            disabled={!text.trim() || isSending}
            sx={{
              width: 38,
              height: 38,
              borderRadius: "8px",
              backgroundColor: text.trim() ? "#ffffff" : "rgba(255, 255, 255, 0.08)",
              color: text.trim() ? "#000000" : "#52525b",
              transition: "all 0.15s ease",
              "&:hover": {
                backgroundColor: text.trim() ? "#e4e4e7" : "rgba(255, 255, 255, 0.08)",
              },
            }}
          >
            <SendRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Box>
      </Box>
    </Box>
  );
}

export default SendMessage;
