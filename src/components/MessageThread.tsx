// MessageThread.tsx - Real-time messaging component for trade communication

import { useState, useEffect, useRef } from "react";
import { useCurrentAccount, useSignAndExecuteTransaction, useSuiClient } from "@mysten/dapp-kit";
import { Transaction } from "@mysten/sui/transactions";
import type { MessageThread as MessageThreadType } from "../types/escrow";
import { formatAddress, formatTimestamp } from "../types/escrow";
import { PACKAGE_ID, CLOCK_ID } from "../lib/constants";

// Walrus Testnet configuration
const WALRUS_PUBLISHER_URL = "https://publisher.walrus-testnet.walrus.space";
const WALRUS_AGGREGATOR_URL = "https://aggregator.walrus-testnet.walrus.space";

// Image cache for Walrus blobs (to avoid re-fetching)
const imageCache: Map<string, string> = new Map();

// Maximum image size in bytes (500KB compressed)
const MAX_IMAGE_SIZE = 500 * 1024;

interface MessageThreadProps {
  threadId: string;
  tradeId: string;
  onClose: () => void;
}

// Helper to compress image and return as Blob
const compressImageToBlob = (file: File, maxSize: number = MAX_IMAGE_SIZE): Promise<Blob> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let { width, height } = img;

        // Calculate new dimensions (max 800px on longest side for chat)
        const maxDimension = 800;
        if (width > height && width > maxDimension) {
          height = (height * maxDimension) / width;
          width = maxDimension;
        } else if (height > maxDimension) {
          width = (width * maxDimension) / height;
          height = maxDimension;
        }

        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Could not get canvas context"));
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);

        // Convert to blob with quality reduction
        const tryQuality = (quality: number) => {
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                reject(new Error("Failed to create blob"));
                return;
              }
              if (blob.size > maxSize && quality > 0.1) {
                tryQuality(quality - 0.1);
              } else if (blob.size > maxSize) {
                reject(new Error("Image too large even after compression"));
              } else {
                resolve(blob);
              }
            },
            "image/jpeg",
            quality
          );
        };

        tryQuality(0.8);
      };
      img.onerror = () => reject(new Error("Failed to load image"));
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
};

// Upload image to Walrus and return blob ID
const uploadToWalrus = async (imageBlob: Blob): Promise<string> => {
  const response = await fetch(`${WALRUS_PUBLISHER_URL}/v1/blobs`, {
    method: "PUT",
    body: imageBlob,
    headers: {
      "Content-Type": "image/jpeg",
    },
  });

  if (!response.ok) {
    throw new Error(`Walrus upload failed: ${response.statusText}`);
  }

  const result = await response.json();

  // Walrus returns either newlyCreated or alreadyCertified
  if (result.newlyCreated) {
    return result.newlyCreated.blobObject.blobId;
  } else if (result.alreadyCertified) {
    return result.alreadyCertified.blobId;
  }

  throw new Error("Unexpected Walrus response format");
};

// Fetch image from Walrus by blob ID
const fetchFromWalrus = async (blobId: string): Promise<string> => {
  // Check cache first
  if (imageCache.has(blobId)) {
    return imageCache.get(blobId)!;
  }

  const response = await fetch(`${WALRUS_AGGREGATOR_URL}/v1/blobs/${blobId}`);

  if (!response.ok) {
    throw new Error(`Failed to fetch from Walrus: ${response.statusText}`);
  }

  const blob = await response.blob();
  const dataUrl = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.readAsDataURL(blob);
  });

  // Cache the result
  imageCache.set(blobId, dataUrl);

  return dataUrl;
};

export default function MessageThread({ threadId, onClose }: MessageThreadProps) {
  const account = useCurrentAccount();
  const client = useSuiClient();
  const { mutate: signAndExecute } = useSignAndExecuteTransaction();

  const [thread, setThread] = useState<MessageThreadType | null>(null);
  const [newMessage, setNewMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedImageBlob, setSelectedImageBlob] = useState<Blob | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [viewingImage, setViewingImage] = useState<string | null>(null);
  const [loadedImages, setLoadedImages] = useState<Map<string, string>>(new Map());

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Use ref instead of state to prevent re-triggering during polling
  const hasMarkedReadRef = useRef(false);

  // Fetch thread data
  const fetchThread = async () => {
    if (!threadId) return;

    try {
      const threadObj = await client.getObject({
        id: threadId,
        options: { showContent: true },
      });

      if (threadObj.data?.content?.dataType === "moveObject") {
        const fields = threadObj.data.content.fields as any;

        const threadData: MessageThreadType = {
          id: threadId,
          tradeId: fields.trade_id,
          threadType: fields.thread_type,
          participantA: fields.participant_a,
          participantB: fields.participant_b,
          messages: fields.messages.map((msg: any) => {
            // Handle nested fields structure from Sui
            const msgFields = msg.fields || msg;

            console.log("=== RAW MESSAGE FROM SUI ===");
            console.log(JSON.stringify(msg, null, 2));

            // Extract timestamp - u64 from Move (milliseconds)
            let timestamp = msgFields.timestamp;
            console.log("Raw timestamp:", timestamp, typeof timestamp);
            if (typeof timestamp === 'object' && timestamp !== null) {
              timestamp = timestamp.fields?.value || timestamp.value || Object.values(timestamp)[0];
            }
            // Make sure it's a valid number
            const timestampNum = Number(timestamp);
            const finalTimestamp = !isNaN(timestampNum) && timestampNum > 0 ? timestampNum : Date.now();
            console.log("Final timestamp:", finalTimestamp);

            // Extract content - String from Move
            // In Sui, String is stored as UTF-8 bytes string directly
            let content = msgFields.content;
            console.log("Raw content:", content, typeof content);
            if (typeof content === 'object' && content !== null) {
              // Try all possible formats
              if (typeof content.fields === 'string') {
                content = content.fields;
              } else if (content.fields?.bytes) {
                content = content.fields.bytes;
              } else if (content.bytes) {
                content = content.bytes;
              } else if (content.fields) {
                // If fields is an object, try to get string value
                content = JSON.stringify(content.fields);
              }
            }
            console.log("Final content:", content);

            // Extract sender - address
            let sender = msgFields.sender;
            if (typeof sender === 'object' && sender !== null) {
              sender = sender.fields?.value || sender.value || sender;
            }

            // Extract is_system - bool
            let isSystem = msgFields.is_system;
            if (typeof isSystem === 'object' && isSystem !== null) {
              isSystem = isSystem.fields?.value || isSystem.value || isSystem;
            }

            console.log("=== PARSED MESSAGE ===");
            console.log({ sender, content, timestamp: finalTimestamp, isSystem });

            return {
              sender: String(sender || ""),
              content: String(content || ""),
              timestamp: String(finalTimestamp),
              isSystem: Boolean(isSystem),
            };
          }),
          createdAt: fields.created_at,
          lastMessageAt: fields.last_message_at,
          unreadCountA: fields.unread_count_a,
          unreadCountB: fields.unread_count_b,
        };

        setThread(threadData);
        setLoading(false);

        // Mark messages as read once when opening thread (if there are unread messages)
        // Use ref to prevent multiple calls during polling
        if (!hasMarkedReadRef.current && account?.address) {
          const isParticipantA = account.address === threadData.participantA;
          const isParticipantB = account.address === threadData.participantB;
          const hasUnread = (isParticipantA && threadData.unreadCountA > 0) ||
                           (isParticipantB && threadData.unreadCountB > 0);

          if (hasUnread) {
            // Set flag immediately to prevent duplicate calls
            hasMarkedReadRef.current = true;
            markMessagesAsRead();
          }
        }
      }
    } catch (err) {
      console.error("Error fetching thread:", err);
      setError("Failed to load messages");
      setLoading(false);
    }
  };

  // Mark messages as read for current user
  const markMessagesAsRead = async () => {
    if (!account?.address) return;

    try {
      const tx = new Transaction();
      tx.moveCall({
        target: `${PACKAGE_ID}::messaging::mark_messages_read`,
        arguments: [
          tx.object(threadId),
          tx.object(CLOCK_ID),
        ],
      });

      signAndExecute(
        { transaction: tx },
        {
          onSuccess: () => {
            console.log("Messages marked as read");
            // Refresh to update unread counts after a short delay
            setTimeout(() => fetchThread(), 1000);
          },
          onError: (err) => {
            console.error("Error marking messages as read:", err);
            // Reset flag on error so user can try again next time they open chat
            hasMarkedReadRef.current = false;
          },
        }
      );
    } catch (err) {
      console.error("Error marking messages as read:", err);
      hasMarkedReadRef.current = false;
    }
  };

  // Handle image file selection
  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith("image/")) {
      setError("Please select an image file (PNG, JPG, etc.)");
      return;
    }

    // Validate file size (max 5MB before compression)
    if (file.size > 5 * 1024 * 1024) {
      setError("Image too large. Maximum size is 5MB.");
      return;
    }

    setUploadingImage(true);
    setError("");

    try {
      // Compress to blob for Walrus upload
      const compressedBlob = await compressImageToBlob(file);
      setSelectedImageBlob(compressedBlob);

      // Create preview URL
      const previewUrl = URL.createObjectURL(compressedBlob);
      setImagePreview(previewUrl);
    } catch (err) {
      console.error("Error processing image:", err);
      setError("Failed to process image. Try a smaller image.");
    } finally {
      setUploadingImage(false);
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  // Cancel image selection
  const cancelImageSelection = () => {
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
    }
    setSelectedImageBlob(null);
    setImagePreview(null);
  };

  // Check if message content is an image reference (Walrus blob ID)
  const isImageMessage = (content: string): boolean => {
    return content.startsWith("[WALRUS:");
  };

  // Extract Walrus blob ID from message content
  const extractBlobId = (content: string): string | null => {
    const match = content.match(/\[WALRUS:([^\]]+)\]/);
    return match ? match[1] : null;
  };

  // Load image from Walrus
  const loadWalrusImage = async (blobId: string) => {
    if (loadedImages.has(blobId)) return;

    try {
      const imageData = await fetchFromWalrus(blobId);
      setLoadedImages(prev => new Map(prev).set(blobId, imageData));
    } catch (err) {
      console.error("Error loading image from Walrus:", err);
    }
  };

  // Send message (text or image)
  const handleSendMessage = async (isImageSend: boolean = false) => {
    // For image send, we need selectedImageBlob; for text send, we need newMessage
    if (isImageSend) {
      if (!selectedImageBlob || !account?.address || sending) return;
    } else {
      if (!newMessage.trim() || !account?.address || sending) return;
      if (newMessage.length > 1000) {
        setError("Message is too long (max 1000 characters)");
        return;
      }
    }

    setSending(true);
    setError("");

    try {
      let messageContent: string;

      if (isImageSend && selectedImageBlob) {
        // Upload image to Walrus and get blob ID
        setError("Uploading image to Walrus...");
        const blobId = await uploadToWalrus(selectedImageBlob);
        setError("");
        messageContent = `[WALRUS:${blobId}]`;
      } else {
        messageContent = newMessage;
      }

      const tx = new Transaction();

      // Convert message to bytes
      const messageBytes = Array.from(new TextEncoder().encode(messageContent));

      tx.moveCall({
        target: `${PACKAGE_ID}::messaging::send_message`,
        arguments: [
          tx.object(threadId),
          tx.pure.vector("u8", messageBytes),
          tx.object(CLOCK_ID),
        ],
      });

      signAndExecute(
        { transaction: tx },
        {
          onSuccess: () => {
            setNewMessage("");
            if (imagePreview) {
              URL.revokeObjectURL(imagePreview);
            }
            setSelectedImageBlob(null);
            setImagePreview(null);
            setTimeout(() => {
              fetchThread();
              scrollToBottom();
            }, 1500);
          },
          onError: (err) => {
            console.error("Error sending message:", err);
            setError("Failed to send message. Please try again.");
          },
        }
      );
    } catch (err) {
      console.error("Error sending message:", err);
      setError("Failed to send message");
    } finally {
      setSending(false);
    }
  };

  // Auto-scroll to bottom
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Poll for new messages every 5 seconds
  useEffect(() => {
    fetchThread();
    const interval = setInterval(fetchThread, 5000);
    return () => clearInterval(interval);
  }, [threadId]);

  // Scroll to bottom when messages change
  useEffect(() => {
    scrollToBottom();
  }, [thread?.messages]);

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  if (loading) {
    return (
      <div style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "rgba(0,0,0,0.7)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
      }}>
        <div style={{
          background: "white",
          padding: "40px",
          borderRadius: "10px",
          textAlign: "center",
        }}>
          <div style={{ fontSize: "18px", marginBottom: "10px" }}>Loading messages...</div>
        </div>
      </div>
    );
  }

  if (!thread) {
    return (
      <div style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "rgba(0,0,0,0.7)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
      }}>
        <div style={{
          background: "white",
          padding: "40px",
          borderRadius: "10px",
          textAlign: "center",
        }}>
          <div style={{ fontSize: "18px", marginBottom: "20px", color: "#e74c3c" }}>
            Message thread not found
          </div>
          <button
            onClick={onClose}
            style={{
              padding: "10px 20px",
              background: "#3498db",
              color: "white",
              border: "none",
              borderRadius: "5px",
              cursor: "pointer",
            }}
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const otherParticipant = account?.address === thread.participantA
    ? thread.participantB
    : thread.participantA;

  return (
    <div style={{
      position: "fixed",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: "rgba(0,0,0,0.7)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 1000,
      padding: window.innerWidth < 768 ? "10px" : "20px",
    }}>
      <div style={{
        background: "white",
        borderRadius: "10px",
        width: "100%",
        maxWidth: "700px",
        height: window.innerWidth < 768 ? "100%" : "80vh",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}>
        {/* Header */}
        <div style={{
          padding: window.innerWidth < 768 ? "15px" : "20px",
          borderBottom: "2px solid #ecf0f1",
          background: "#3498db",
          color: "white",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}>
          <div>
            <div style={{ fontSize: window.innerWidth < 768 ? "16px" : "18px", fontWeight: "bold" }}>
              💬 Trade Chat
            </div>
            <div style={{ fontSize: window.innerWidth < 768 ? "11px" : "13px", opacity: 0.9, marginTop: "5px" }}>
              {formatAddress(otherParticipant, window.innerWidth < 768 ? 6 : 10)}
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "rgba(255,255,255,0.2)",
              color: "white",
              border: "none",
              borderRadius: "50%",
              width: "35px",
              height: "35px",
              cursor: "pointer",
              fontSize: "20px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            ✕
          </button>
        </div>

        {/* Messages */}
        <div style={{
          flex: 1,
          overflowY: "auto",
          padding: window.innerWidth < 768 ? "15px" : "20px",
          background: "#f8f9fa",
        }}>
          {thread.messages.length === 0 ? (
            <div style={{
              textAlign: "center",
              color: "#7f8c8d",
              padding: "40px 20px",
            }}>
              No messages yet. Start the conversation!
            </div>
          ) : (
            thread.messages.map((msg, index) => {
              const isMine = msg.sender === account?.address;
              const isSystem = msg.isSystem;

              return (
                <div
                  key={index}
                  style={{
                    marginBottom: "15px",
                    display: "flex",
                    justifyContent: isSystem ? "center" : (isMine ? "flex-end" : "flex-start"),
                  }}
                >
                  {isSystem ? (
                    <div style={{
                      background: "#ecf0f1",
                      padding: "8px 15px",
                      borderRadius: "15px",
                      fontSize: window.innerWidth < 768 ? "12px" : "13px",
                      color: "#7f8c8d",
                      fontStyle: "italic",
                      maxWidth: "80%",
                      textAlign: "center",
                    }}>
                      🤖 {msg.content}
                    </div>
                  ) : (
                    <div style={{
                      background: isMine ? "#3498db" : "white",
                      color: isMine ? "white" : "#2c3e50",
                      padding: window.innerWidth < 768 ? "10px 12px" : "12px 15px",
                      borderRadius: "15px",
                      maxWidth: "70%",
                      boxShadow: "0 2px 5px rgba(0,0,0,0.1)",
                    }}>
                      {isImageMessage(msg.content) ? (
                        // Render Walrus image message
                        (() => {
                          const blobId = extractBlobId(msg.content);
                          if (!blobId) return <div>Invalid image</div>;

                          const imageData = loadedImages.get(blobId);

                          // Trigger loading if not loaded yet
                          if (!imageData) {
                            loadWalrusImage(blobId);
                          }

                          return (
                            <div>
                              {imageData ? (
                                <img
                                  src={imageData}
                                  alt="Shared image"
                                  style={{
                                    maxWidth: "100%",
                                    maxHeight: "300px",
                                    borderRadius: "8px",
                                    cursor: "pointer",
                                  }}
                                  onClick={() => setViewingImage(imageData)}
                                />
                              ) : (
                                <div style={{
                                  padding: "20px",
                                  background: isMine ? "rgba(255,255,255,0.1)" : "#f0f0f0",
                                  borderRadius: "8px",
                                  textAlign: "center",
                                  fontSize: "13px",
                                  color: isMine ? "rgba(255,255,255,0.7)" : "#888",
                                }}>
                                  📷 Loading image...
                                  <div style={{ fontSize: "11px", marginTop: "4px" }}>
                                    Fetching from Walrus
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()
                      ) : (
                        // Render text message
                        <div style={{
                          fontSize: window.innerWidth < 768 ? "13px" : "14px",
                          wordBreak: "break-word",
                        }}>
                          {msg.content}
                        </div>
                      )}
                      <div style={{
                        fontSize: "11px",
                        opacity: 0.7,
                        marginTop: "5px",
                        textAlign: "right",
                      }}>
                        {formatTimestamp(msg.timestamp)}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div style={{
          padding: window.innerWidth < 768 ? "15px" : "20px",
          borderTop: "2px solid #ecf0f1",
          background: "white",
        }}>
          {error && (
            <div style={{
              color: "#e74c3c",
              fontSize: "13px",
              marginBottom: "10px",
              padding: "8px",
              background: "#ffeaa7",
              borderRadius: "5px",
            }}>
              ⚠️ {error}
            </div>
          )}

          {/* Image Preview */}
          {imagePreview && (
            <div style={{
              marginBottom: "15px",
              padding: "10px",
              background: "#f0f0f0",
              borderRadius: "10px",
              position: "relative",
            }}>
              <div style={{
                fontSize: "12px",
                color: "#666",
                marginBottom: "8px",
                fontWeight: "600",
              }}>
                📷 Image to send:
              </div>
              <img
                src={imagePreview}
                alt="Preview"
                style={{
                  maxWidth: "200px",
                  maxHeight: "150px",
                  borderRadius: "8px",
                  border: "2px solid #ddd",
                }}
              />
              <div style={{ marginTop: "10px", display: "flex", gap: "10px" }}>
                <button
                  onClick={() => handleSendMessage(true)}
                  disabled={sending}
                  style={{
                    padding: "8px 16px",
                    background: sending ? "#95a5a6" : "#27ae60",
                    color: "white",
                    border: "none",
                    borderRadius: "20px",
                    cursor: sending ? "not-allowed" : "pointer",
                    fontSize: "13px",
                    fontWeight: "600",
                  }}
                >
                  {sending ? "Sending..." : "Send Image"}
                </button>
                <button
                  onClick={cancelImageSelection}
                  disabled={sending}
                  style={{
                    padding: "8px 16px",
                    background: "#e74c3c",
                    color: "white",
                    border: "none",
                    borderRadius: "20px",
                    cursor: sending ? "not-allowed" : "pointer",
                    fontSize: "13px",
                    fontWeight: "600",
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Hidden file input */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleImageSelect}
            accept="image/*"
            style={{ display: "none" }}
          />

          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            {/* Image upload button */}
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={sending || uploadingImage || !account?.address || !!imagePreview}
              title="Upload image (payment proof)"
              style={{
                padding: "10px 14px",
                background: uploadingImage ? "#95a5a6" : (imagePreview ? "#bdc3c7" : "#27ae60"),
                color: "white",
                border: "none",
                borderRadius: "25px",
                cursor: (sending || uploadingImage || !account?.address || !!imagePreview) ? "not-allowed" : "pointer",
                fontSize: "18px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {uploadingImage ? "..." : "📷"}
            </button>

            <input
              ref={inputRef}
              type="text"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !imagePreview && handleSendMessage()}
              placeholder={imagePreview ? "Send image first or cancel" : "Type your message..."}
              disabled={sending || !account?.address || !!imagePreview}
              style={{
                flex: 1,
                padding: window.innerWidth < 768 ? "10px" : "12px 15px",
                border: "2px solid #ecf0f1",
                borderRadius: "25px",
                fontSize: window.innerWidth < 768 ? "14px" : "15px",
                outline: "none",
                opacity: imagePreview ? 0.5 : 1,
              }}
              maxLength={1000}
            />
            <button
              onClick={() => handleSendMessage(false)}
              disabled={!newMessage.trim() || sending || !account?.address || !!imagePreview}
              style={{
                padding: window.innerWidth < 768 ? "10px 20px" : "12px 25px",
                background: (sending || !!imagePreview) ? "#95a5a6" : "#3498db",
                color: "white",
                border: "none",
                borderRadius: "25px",
                cursor: (!newMessage.trim() || sending || !account?.address || !!imagePreview) ? "not-allowed" : "pointer",
                fontSize: window.innerWidth < 768 ? "14px" : "15px",
                fontWeight: "bold",
                minWidth: window.innerWidth < 768 ? "70px" : "80px",
              }}
            >
              {sending ? "..." : "Send"}
            </button>
          </div>

          <div style={{
            fontSize: "11px",
            color: "#7f8c8d",
            marginTop: "8px",
            display: "flex",
            justifyContent: "space-between",
          }}>
            <span>📷 Tap camera to share payment proof</span>
            <span>{newMessage.length}/1000</span>
          </div>
        </div>

        {/* Full-size image viewer modal */}
        {viewingImage && (
          <div
            onClick={() => setViewingImage(null)}
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: "rgba(0,0,0,0.9)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 2000,
              cursor: "pointer",
              padding: "20px",
            }}
          >
            <div style={{ position: "relative", maxWidth: "100%", maxHeight: "100%" }}>
              <img
                src={viewingImage}
                alt="Full size"
                style={{
                  maxWidth: "90vw",
                  maxHeight: "90vh",
                  objectFit: "contain",
                  borderRadius: "8px",
                }}
              />
              <button
                onClick={() => setViewingImage(null)}
                style={{
                  position: "absolute",
                  top: "-15px",
                  right: "-15px",
                  background: "#e74c3c",
                  color: "white",
                  border: "none",
                  borderRadius: "50%",
                  width: "35px",
                  height: "35px",
                  cursor: "pointer",
                  fontSize: "18px",
                  fontWeight: "bold",
                }}
              >
                ✕
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
