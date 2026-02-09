// components/AdminQuestionResponseModal.tsx - Modal for parties to respond to admin questions
import { useState, useRef } from "react";

// Walrus Testnet configuration for image upload
const WALRUS_PUBLISHER_URL = "https://publisher.walrus-testnet.walrus.space";

// Maximum image size (500KB)
const MAX_IMAGE_SIZE = 500 * 1024;

// Compress image to blob
const compressImageToBlob = (file: File, maxSize: number = MAX_IMAGE_SIZE): Promise<Blob> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let { width, height } = img;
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

// Upload image to Walrus
const uploadToWalrus = async (imageBlob: Blob): Promise<string> => {
  const response = await fetch(`${WALRUS_PUBLISHER_URL}/v1/blobs`, {
    method: "PUT",
    body: imageBlob,
    headers: { "Content-Type": "image/jpeg" },
  });
  if (!response.ok) {
    throw new Error(`Walrus upload failed: ${response.statusText}`);
  }
  const result = await response.json();
  if (result.newlyCreated) {
    return result.newlyCreated.blobObject.blobId;
  } else if (result.alreadyCertified) {
    return result.alreadyCertified.blobId;
  }
  throw new Error("Unexpected Walrus response format");
};

export interface AdminQuestion {
  id: string;
  question: string;
  askedAt: number;
  targetRole: "buyer" | "vendor" | "both";
  answers: {
    buyer?: { answer: string; answeredAt: number; imageIds?: string[] };
    vendor?: { answer: string; answeredAt: number; imageIds?: string[] };
  };
}

interface AdminQuestionResponseModalProps {
  isOpen: boolean;
  onClose: () => void;
  escrowId: string;
  questions: AdminQuestion[];
  userRole: "buyer" | "vendor";
  onAnswerSubmitted: () => void;
}

export default function AdminQuestionResponseModal({
  isOpen,
  onClose,
  escrowId,
  questions,
  userRole,
  onAnswerSubmitted,
}: AdminQuestionResponseModalProps) {
  const [selectedQuestion, setSelectedQuestion] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [images, setImages] = useState<{ file: File; preview: string }[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  // Filter questions that are for this user
  const myQuestions = questions.filter(
    (q) => q.targetRole === "both" || q.targetRole === userRole
  );

  // Get unanswered questions
  const unansweredQuestions = myQuestions.filter((q) => !q.answers[userRole]);

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    setUploadError("");

    for (const file of Array.from(files)) {
      if (!file.type.startsWith("image/")) {
        setUploadError("Please select only image files");
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        setUploadError("Image too large. Maximum 5MB per image.");
        continue;
      }
      if (images.length >= 2) {
        setUploadError("Maximum 2 images allowed per answer");
        break;
      }

      const preview = URL.createObjectURL(file);
      setImages((prev) => [...prev, { file, preview }]);
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const removeImage = (index: number) => {
    setImages((prev) => {
      const newImages = [...prev];
      URL.revokeObjectURL(newImages[index].preview);
      newImages.splice(index, 1);
      return newImages;
    });
  };

  const handleSubmitAnswer = async () => {
    if (!selectedQuestion || !answer.trim()) {
      alert("Please select a question and provide an answer");
      return;
    }

    setSubmitting(true);
    setUploadError("");

    try {
      // Upload images to Walrus
      const imageIds: string[] = [];
      if (images.length > 0) {
        setUploadingImages(true);
        for (const img of images) {
          try {
            const blob = await compressImageToBlob(img.file);
            const blobId = await uploadToWalrus(blob);
            imageIds.push(blobId);
          } catch (err) {
            console.error("Error uploading image:", err);
            setUploadError("Failed to upload some images");
          }
        }
        setUploadingImages(false);
      }

      // Load existing questions from localStorage
      const questionsKey = `admin_questions_${escrowId}`;
      const existingQuestions: AdminQuestion[] = JSON.parse(
        localStorage.getItem(questionsKey) || "[]"
      );

      // Find and update the question with our answer
      const updatedQuestions = existingQuestions.map((q) => {
        if (q.id === selectedQuestion) {
          return {
            ...q,
            answers: {
              ...q.answers,
              [userRole]: {
                answer: answer.trim(),
                answeredAt: Date.now(),
                imageIds: imageIds.length > 0 ? imageIds : undefined,
              },
            },
          };
        }
        return q;
      });

      // Save back to localStorage
      localStorage.setItem(questionsKey, JSON.stringify(updatedQuestions));

      // Reset form
      setSelectedQuestion(null);
      setAnswer("");
      images.forEach((img) => URL.revokeObjectURL(img.preview));
      setImages([]);

      alert("Answer submitted successfully!");
      onAnswerSubmitted();

      // If no more unanswered questions, close modal
      if (unansweredQuestions.length <= 1) {
        onClose();
      }
    } finally {
      setSubmitting(false);
      setUploadingImages(false);
    }
  };

  const handleClose = () => {
    if (!submitting) {
      setSelectedQuestion(null);
      setAnswer("");
      images.forEach((img) => URL.revokeObjectURL(img.preview));
      setImages([]);
      setUploadError("");
      onClose();
    }
  };

  const formatTimestamp = (timestamp: number): string => {
    return new Date(timestamp).toLocaleString();
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.6)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        padding: "20px",
      }}
      onClick={handleClose}
    >
      <div
        style={{
          backgroundColor: "white",
          borderRadius: "12px",
          width: "100%",
          maxWidth: "500px",
          maxHeight: "90vh",
          overflow: "auto",
          boxShadow: "0 20px 60px rgba(0, 0, 0, 0.3)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: "20px",
            borderBottom: "1px solid #e5e5e5",
            backgroundColor: "#faf5ff",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 style={{ margin: 0, color: "#7c3aed", display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "24px" }}>❓</span>
              Admin Questions
            </h3>
            <button
              onClick={handleClose}
              disabled={submitting}
              style={{
                background: "none",
                border: "none",
                fontSize: "24px",
                cursor: submitting ? "not-allowed" : "pointer",
                color: "#666",
              }}
            >
              ×
            </button>
          </div>
          <p style={{ margin: "10px 0 0 0", fontSize: "14px", color: "#6b21a8" }}>
            The admin needs more information to resolve your dispute.
          </p>
        </div>

        {/* Body */}
        <div style={{ padding: "20px" }}>
          {unansweredQuestions.length === 0 ? (
            <div
              style={{
                padding: "30px",
                textAlign: "center",
                backgroundColor: "#d1fae5",
                borderRadius: "8px",
              }}
            >
              <div style={{ fontSize: "32px", marginBottom: "10px" }}>✅</div>
              <div style={{ fontSize: "14px", color: "#065f46" }}>
                You have answered all admin questions!
              </div>
            </div>
          ) : (
            <>
              {/* Question Selection */}
              <div style={{ marginBottom: "20px" }}>
                <label style={{ display: "block", marginBottom: "8px", fontWeight: "600", color: "#333" }}>
                  Select a question to answer:
                </label>
                {unansweredQuestions.map((q, index) => (
                  <div
                    key={q.id}
                    onClick={() => setSelectedQuestion(q.id)}
                    style={{
                      padding: "12px",
                      backgroundColor: selectedQuestion === q.id ? "#ede9fe" : "#f9fafb",
                      border: selectedQuestion === q.id ? "2px solid #7c3aed" : "1px solid #e5e5e5",
                      borderRadius: "8px",
                      marginBottom: "8px",
                      cursor: "pointer",
                    }}
                  >
                    <div style={{ fontSize: "12px", color: "#7c3aed", fontWeight: "600" }}>
                      Question {index + 1}
                    </div>
                    <div style={{ fontSize: "14px", color: "#333", marginTop: "4px" }}>
                      {q.question}
                    </div>
                    <div style={{ fontSize: "11px", color: "#9ca3af", marginTop: "4px" }}>
                      Asked: {formatTimestamp(q.askedAt)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Answer Form */}
              {selectedQuestion && (
                <>
                  <div style={{ marginBottom: "20px" }}>
                    <label style={{ display: "block", marginBottom: "8px", fontWeight: "600", color: "#333" }}>
                      Your Answer *
                    </label>
                    <textarea
                      value={answer}
                      onChange={(e) => setAnswer(e.target.value)}
                      disabled={submitting}
                      placeholder="Provide a detailed answer to help resolve the dispute..."
                      style={{
                        width: "100%",
                        padding: "12px",
                        border: "1px solid #d1d5db",
                        borderRadius: "8px",
                        fontSize: "14px",
                        minHeight: "100px",
                        resize: "vertical",
                        fontFamily: "inherit",
                      }}
                    />
                  </div>

                  {/* Image Upload */}
                  <div style={{ marginBottom: "20px" }}>
                    <label style={{ display: "block", marginBottom: "8px", fontWeight: "600", color: "#333" }}>
                      Attach Screenshot (Optional)
                    </label>
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleImageSelect}
                      accept="image/*"
                      multiple
                      style={{ display: "none" }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={submitting || images.length >= 2}
                      style={{
                        width: "100%",
                        padding: "10px",
                        backgroundColor: images.length >= 2 ? "#e5e5e5" : "#f0fdf4",
                        color: images.length >= 2 ? "#999" : "#166534",
                        border: "2px dashed #10b981",
                        borderRadius: "8px",
                        cursor: submitting || images.length >= 2 ? "not-allowed" : "pointer",
                        fontSize: "13px",
                      }}
                    >
                      📷 {images.length >= 2 ? "Maximum 2 images" : "Add Screenshot"}
                    </button>

                    {uploadError && (
                      <div style={{ color: "#ef4444", fontSize: "12px", marginTop: "8px" }}>
                        ⚠️ {uploadError}
                      </div>
                    )}

                    {/* Image Previews */}
                    {images.length > 0 && (
                      <div style={{ display: "flex", gap: "10px", marginTop: "12px" }}>
                        {images.map((img, index) => (
                          <div
                            key={index}
                            style={{
                              position: "relative",
                              width: "60px",
                              height: "60px",
                              borderRadius: "6px",
                              overflow: "hidden",
                              border: "2px solid #d1d5db",
                            }}
                          >
                            <img
                              src={img.preview}
                              alt={`Attachment ${index + 1}`}
                              style={{ width: "100%", height: "100%", objectFit: "cover" }}
                            />
                            <button
                              type="button"
                              onClick={() => removeImage(index)}
                              disabled={submitting}
                              style={{
                                position: "absolute",
                                top: "-5px",
                                right: "-5px",
                                width: "18px",
                                height: "18px",
                                borderRadius: "50%",
                                backgroundColor: "#ef4444",
                                color: "white",
                                border: "none",
                                cursor: "pointer",
                                fontSize: "10px",
                              }}
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {unansweredQuestions.length > 0 && (
          <div
            style={{
              padding: "20px",
              borderTop: "1px solid #e5e5e5",
              display: "flex",
              gap: "10px",
            }}
          >
            <button
              onClick={handleClose}
              disabled={submitting}
              style={{
                flex: 1,
                padding: "12px",
                backgroundColor: "#f3f4f6",
                color: "#374151",
                border: "1px solid #d1d5db",
                borderRadius: "8px",
                cursor: submitting ? "not-allowed" : "pointer",
                fontWeight: "600",
                fontSize: "14px",
              }}
            >
              Close
            </button>
            <button
              onClick={handleSubmitAnswer}
              disabled={submitting || !selectedQuestion || !answer.trim()}
              style={{
                flex: 1,
                padding: "12px",
                backgroundColor:
                  submitting || !selectedQuestion || !answer.trim() ? "#d8b4fe" : "#7c3aed",
                color: "white",
                border: "none",
                borderRadius: "8px",
                cursor:
                  submitting || !selectedQuestion || !answer.trim() ? "not-allowed" : "pointer",
                fontWeight: "600",
                fontSize: "14px",
              }}
            >
              {uploadingImages ? "Uploading..." : submitting ? "Submitting..." : "Submit Answer"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
