// components/DisputeModal.tsx - Modal for opening disputes with reason, evidence, and image upload
import { useState, useRef } from "react";

// Walrus Testnet configuration for image upload
const WALRUS_PUBLISHER_URL = "https://publisher.walrus-testnet.walrus.space";

export interface DisputeData {
  reason: string;
  category: string;
  evidence: string;
  imageIds: string[]; // Walrus blob IDs for uploaded images
}

interface DisputeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: DisputeData) => void;
  tradeAmount: string;
  currencySymbol: string;
  counterpartyRole: "buyer" | "vendor" | "seller";
}

const DISPUTE_CATEGORIES = [
  { value: "payment_not_received", label: "Payment not received", forRole: "both" },
  { value: "wrong_amount", label: "Wrong payment amount", forRole: "both" },
  { value: "payment_not_confirmed", label: "Payment sent but not confirmed", forRole: "buyer" },
  { value: "funds_not_released", label: "Funds not released after payment", forRole: "buyer" },
  { value: "fake_payment_proof", label: "Fake/forged payment proof", forRole: "vendor" },
  { value: "scam_attempt", label: "Scam/fraud attempt", forRole: "both" },
  { value: "unresponsive", label: "Counterparty unresponsive", forRole: "both" },
  { value: "other", label: "Other issue", forRole: "both" },
];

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

export default function DisputeModal({
  isOpen,
  onClose,
  onSubmit,
  tradeAmount,
  currencySymbol,
  counterpartyRole,
}: DisputeModalProps) {
  const [category, setCategory] = useState("");
  const [reason, setReason] = useState("");
  const [evidence, setEvidence] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [images, setImages] = useState<{ file: File; preview: string }[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  // Determine user's functional role based on counterparty (for category filtering)
  // For dispute categories: buyer = locked crypto, vendor = sends fiat
  // seller in CREATE_TRADE maps to buyer functional role (locked crypto)
  const userFunctionalRole =
    counterpartyRole === "buyer" ? "vendor" :
    counterpartyRole === "seller" ? "vendor" : "buyer";

  const availableCategories = DISPUTE_CATEGORIES.filter(
    (cat) => cat.forRole === "both" || cat.forRole === userFunctionalRole
  );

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
      if (images.length >= 3) {
        setUploadError("Maximum 3 images allowed");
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

  const handleSubmit = async () => {
    if (!category) {
      alert("Please select a dispute category");
      return;
    }
    if (!reason.trim() || reason.trim().length < 20) {
      alert("Please provide a detailed reason (at least 20 characters)");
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

      await onSubmit({
        category,
        reason: reason.trim(),
        evidence: evidence.trim(),
        imageIds,
      });
    } finally {
      setSubmitting(false);
      setUploadingImages(false);
    }
  };

  const handleClose = () => {
    if (!submitting) {
      setCategory("");
      setReason("");
      setEvidence("");
      // Clean up image previews
      images.forEach((img) => URL.revokeObjectURL(img.preview));
      setImages([]);
      setUploadError("");
      onClose();
    }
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
            backgroundColor: "#fef2f2",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 style={{ margin: 0, color: "#991b1b", display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "24px" }}>⚠️</span>
              Open Dispute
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
          <p style={{ margin: "10px 0 0 0", fontSize: "14px", color: "#7f1d1d" }}>
            Trade: {tradeAmount} {currencySymbol} with {counterpartyRole}
          </p>
        </div>

        {/* Body */}
        <div style={{ padding: "20px" }}>
          {/* Warning */}
          <div
            style={{
              padding: "12px",
              backgroundColor: "#fef3c7",
              border: "1px solid #f59e0b",
              borderRadius: "8px",
              marginBottom: "20px",
              fontSize: "13px",
              color: "#92400e",
            }}
          >
            <strong>Important:</strong> Opening a dispute will freeze this trade until an admin reviews it.
            Please provide accurate information - false disputes may affect your reputation.
          </div>

          {/* Category Selection */}
          <div style={{ marginBottom: "20px" }}>
            <label style={{ display: "block", marginBottom: "8px", fontWeight: "600", color: "#333" }}>
              Dispute Category *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              disabled={submitting}
              style={{
                width: "100%",
                padding: "12px",
                border: "1px solid #d1d5db",
                borderRadius: "8px",
                fontSize: "14px",
                backgroundColor: "white",
              }}
            >
              <option value="">Select a category...</option>
              {availableCategories.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          {/* Detailed Reason */}
          <div style={{ marginBottom: "20px" }}>
            <label style={{ display: "block", marginBottom: "8px", fontWeight: "600", color: "#333" }}>
              Detailed Explanation *
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={submitting}
              placeholder="Please describe what happened in detail. Include dates, times, and specific issues..."
              style={{
                width: "100%",
                padding: "12px",
                border: "1px solid #d1d5db",
                borderRadius: "8px",
                fontSize: "14px",
                minHeight: "120px",
                resize: "vertical",
                fontFamily: "inherit",
              }}
            />
            <div style={{ fontSize: "12px", color: "#666", marginTop: "4px" }}>
              {reason.length}/500 characters (minimum 20)
            </div>
          </div>

          {/* Evidence */}
          <div style={{ marginBottom: "20px" }}>
            <label style={{ display: "block", marginBottom: "8px", fontWeight: "600", color: "#333" }}>
              Text Evidence (Optional)
            </label>
            <textarea
              value={evidence}
              onChange={(e) => setEvidence(e.target.value)}
              disabled={submitting}
              placeholder="Paste any relevant evidence: transaction IDs, payment references, or links..."
              style={{
                width: "100%",
                padding: "12px",
                border: "1px solid #d1d5db",
                borderRadius: "8px",
                fontSize: "14px",
                minHeight: "80px",
                resize: "vertical",
                fontFamily: "inherit",
              }}
            />
          </div>

          {/* Image Evidence Upload */}
          <div style={{ marginBottom: "20px" }}>
            <label style={{ display: "block", marginBottom: "8px", fontWeight: "600", color: "#333" }}>
              Screenshot Evidence (Optional)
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
              disabled={submitting || images.length >= 3}
              style={{
                width: "100%",
                padding: "12px",
                backgroundColor: images.length >= 3 ? "#e5e5e5" : "#f0fdf4",
                color: images.length >= 3 ? "#999" : "#166534",
                border: "2px dashed #10b981",
                borderRadius: "8px",
                cursor: submitting || images.length >= 3 ? "not-allowed" : "pointer",
                fontSize: "14px",
                fontWeight: "500",
              }}
            >
              📷 {images.length >= 3 ? "Maximum 3 images" : "Add Screenshot Evidence"}
            </button>
            <div style={{ fontSize: "11px", color: "#666", marginTop: "4px" }}>
              Upload payment screenshots, receipts, or other proof (max 3 images)
            </div>

            {uploadError && (
              <div style={{ color: "#ef4444", fontSize: "12px", marginTop: "8px" }}>
                ⚠️ {uploadError}
              </div>
            )}

            {/* Image Previews */}
            {images.length > 0 && (
              <div style={{ display: "flex", gap: "10px", marginTop: "12px", flexWrap: "wrap" }}>
                {images.map((img, index) => (
                  <div
                    key={index}
                    style={{
                      position: "relative",
                      width: "80px",
                      height: "80px",
                      borderRadius: "8px",
                      overflow: "hidden",
                      border: "2px solid #d1d5db",
                    }}
                  >
                    <img
                      src={img.preview}
                      alt={`Evidence ${index + 1}`}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => removeImage(index)}
                      disabled={submitting}
                      style={{
                        position: "absolute",
                        top: "-5px",
                        right: "-5px",
                        width: "20px",
                        height: "20px",
                        borderRadius: "50%",
                        backgroundColor: "#ef4444",
                        color: "white",
                        border: "none",
                        cursor: "pointer",
                        fontSize: "12px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Admin will see chat */}
          <div
            style={{
              padding: "12px",
              backgroundColor: "#dbeafe",
              border: "1px solid #3b82f6",
              borderRadius: "8px",
              marginBottom: "20px",
              fontSize: "13px",
              color: "#1e40af",
            }}
          >
            <strong>Note:</strong> The admin will have access to your chat history with the {counterpartyRole} to help resolve this dispute fairly.
          </div>
        </div>

        {/* Footer */}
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
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting || !category || reason.length < 20}
            style={{
              flex: 1,
              padding: "12px",
              backgroundColor: submitting || !category || reason.length < 20 ? "#fca5a5" : "#ef4444",
              color: "white",
              border: "none",
              borderRadius: "8px",
              cursor: submitting || !category || reason.length < 20 ? "not-allowed" : "pointer",
              fontWeight: "600",
              fontSize: "14px",
            }}
          >
            {uploadingImages ? "Uploading images..." : submitting ? "Submitting..." : "Open Dispute"}
          </button>
        </div>
      </div>
    </div>
  );
}
