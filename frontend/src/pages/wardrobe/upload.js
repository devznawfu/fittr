import React, { useState, useRef, useEffect } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import Layout from "../../components/Layout";
import { itemsApi } from "../../lib/api";
import { compressImage } from "../../lib/imageCompression";

export default function UploadPage() {
  const router = useRouter();
  const fileInputRef = useRef(null);

  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [name, setName] = useState("");
  const [categoryHint, setCategoryHint] = useState("auto");

  const [uploading, setUploading] = useState(false);
  const [jobId, setJobId] = useState(null);
  const [jobStatus, setJobStatus] = useState(null);
  const [calmStatusText, setCalmStatusText] = useState("");
  const [completedItem, setCompletedItem] = useState(null);
  const [error, setError] = useState("");

  const handleFileChange = (selectedFile) => {
    if (!selectedFile) return;
    setFile(selectedFile);
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    if (!name) {
      const cleanName = selectedFile.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
      setName(cleanName.charAt(0).toUpperCase() + cleanName.slice(1));
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) {
      setError("Please choose a photo to upload.");
      return;
    }

    setError("");
    setUploading(true);
    setCalmStatusText("Optimizing photograph dimensions & quality...");

    try {
      // Compress and scale photo to stay well below payload limits
      const optimizedFile = await compressImage(file, {
        maxDimension: 2000,
        maxSizeBytes: 4 * 1024 * 1024,
        quality: 0.85,
      });

      setCalmStatusText("Transmitting photograph to computer vision gateway...");

      const formData = new FormData();
      formData.append("file", optimizedFile);
      formData.append("name", name || "Garment Piece");
      formData.append("category", categoryHint);

      const data = await itemsApi.uploadGarment(formData);
      setJobId(data.job_id);
      setCalmStatusText("Photo registered in pipeline. Commencing analysis...");
    } catch (err) {
      const message = err.message || "Upload failed. Please check your image and try again.";
      setError(message);
      setUploading(false);
    }
  };

  // Poll CV pipeline status calmly
  useEffect(() => {
    if (!jobId || jobStatus === "completed" || jobStatus === "failed") return;

    const interval = setInterval(async () => {
      try {
        const data = await itemsApi.pollJob(jobId);
        setJobStatus(data.status);
        if (data.current_step) {
          setCalmStatusText(data.current_step);
        }

        if (data.status === "completed") {
          clearInterval(interval);
          setCompletedItem(data.item);
          setUploading(false);
          setCalmStatusText("Analysis complete. Background segmented and tags indexed.");
        } else if (data.status === "failed") {
          clearInterval(interval);
          setUploading(false);
          setError(data.error_message || "Computer vision pipeline could not process this image.");
        }
      } catch (pollErr) {
        console.error("Job poll error:", pollErr);
      }
    }, 1200);

    return () => clearInterval(interval);
  }, [jobId, jobStatus]);

  const resetForm = () => {
    setFile(null);
    setPreviewUrl(null);
    setName("");
    setJobId(null);
    setJobStatus(null);
    setCompletedItem(null);
    setCalmStatusText("");
    setError("");
  };

  return (
    <Layout>
      <div className="max-w-xl mx-auto py-6">
        {/* Header */}
        <div className="mb-8">
          <Link href="/wardrobe" className="text-xs text-[#3B322C]/60 hover:text-[#3B322C] mb-2 inline-block">
            &larr; Back to Wardrobe
          </Link>
          <h1 className="text-2xl font-semibold text-[#3B322C]">Upload Garment</h1>
          <p className="text-xs text-[#3B322C]/60 mt-1">
            Flatlay photos on plain sheets or floors work best. Computer vision will segment the background automatically.
          </p>
        </div>

        {error && (
          <div className="mb-6 p-3 rounded-lg bg-[#E27D60]/10 border border-[#E27D60]/30 text-xs text-[#E27D60]">
            {error}
          </div>
        )}

        {/* Calm Status Progress Indicator (No blocking spinners) */}
        {calmStatusText && (
          <div className="mb-6 p-4 rounded-xl bg-[#F2ECE0]/80 border border-[#85A389]/30 flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <span className={`w-2 h-2 rounded-full ${jobStatus === "completed" ? "bg-[#85A389]" : "bg-[#E27D60] animate-pulse"}`}></span>
              <span className="text-xs text-[#3B322C] font-medium">{calmStatusText}</span>
            </div>
            {jobStatus === "processing" && (
              <span className="text-[11px] text-[#3B322C]/50 font-mono">CV Active</span>
            )}
          </div>
        )}

        {/* Completed View */}
        {completedItem ? (
          <div className="bg-[#F2ECE0]/60 p-6 rounded-2xl border border-[#85A389]/40 space-y-6">
            <div className="text-center">
              <span className="text-xs text-[#85A389] font-semibold uppercase tracking-wider">
                Successfully Indexed
              </span>
              <h2 className="text-xl font-semibold text-[#3B322C] mt-1">{completedItem.name}</h2>
            </div>

            {/* Display Segmented Image */}
            <div className="w-48 h-48 mx-auto p-4 bg-[#F9F6F0] rounded-xl border border-[#3B322C]/10 flex items-center justify-center">
              <img
                src={completedItem.processed_image_url || completedItem.raw_image_url}
                alt={completedItem.name}
                className="max-h-full max-w-full object-contain"
              />
            </div>

            {/* Detected Tag Pills */}
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
              <span className="px-3 py-1 rounded-full bg-[#85A389]/15 text-[#85A389] font-medium capitalize">
                Category: {completedItem.category}
              </span>
              <span className="px-3 py-1 rounded-full bg-[#E27D60]/15 text-[#E27D60] font-medium capitalize">
                Color: {completedItem.color}
              </span>
              {completedItem.subcategory && (
                <span className="px-3 py-1 rounded-full bg-[#3B322C]/10 text-[#3B322C] capitalize">
                  {completedItem.subcategory}
                </span>
              )}
            </div>

            <div className="flex items-center justify-center space-x-3 pt-4 border-t border-[#3B322C]/10">
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2.5 rounded-xl bg-[#F9F6F0] text-[#3B322C] text-xs font-medium border border-[#3B322C]/15 hover:border-[#3B322C]/40"
              >
                Upload Another Item
              </button>
              <Link
                href={`/wardrobe/item/${completedItem.id}`}
                className="px-5 py-2.5 rounded-xl bg-[#E27D60] text-[#F9F6F0] text-xs font-semibold hover:bg-[#E27D60]/90"
              >
                Inspect & Edit Tags &rarr;
              </Link>
            </div>
          </div>
        ) : (
          /* Upload Form */
          <form onSubmit={handleUpload} className="space-y-6">
            {/* Minimalist Dashed Drop Zone */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
                previewUrl
                  ? "border-[#85A389] bg-[#F2ECE0]/40"
                  : "border-[#3B322C]/20 hover:border-[#85A389] bg-[#F2ECE0]/20 hover:bg-[#F2ECE0]/40"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />

              {previewUrl ? (
                <div className="space-y-3">
                  <div className="w-36 h-36 mx-auto rounded-lg overflow-hidden flex items-center justify-center bg-[#F9F6F0] p-2 border border-[#3B322C]/10">
                    <img src={previewUrl} alt="Preview" className="max-h-full max-w-full object-contain" />
                  </div>
                  <p className="text-xs text-[#85A389] font-medium">Click to select a different photo</p>
                </div>
              ) : (
                <div className="space-y-2 py-4">
                  <div className="w-10 h-10 mx-auto rounded-full bg-[#85A389]/15 flex items-center justify-center text-[#85A389]">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M12 4v16m8-8H4" />
                    </svg>
                  </div>
                  <p className="text-xs font-semibold text-[#3B322C]">
                    Drop garment photo here, or browse
                  </p>
                  <p className="text-[11px] text-[#3B322C]/50">
                    Supports JPEG, PNG, WebP up to 10MB
                  </p>
                </div>
              )}
            </div>

            {/* Optional Metadata Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#3B322C] mb-1">
                  Item Label (Optional)
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Linen Camp Shirt"
                  className="w-full px-3 py-2 rounded-lg bg-[#F2ECE0]/60 border border-[#3B322C]/15 text-xs text-[#3B322C] focus:outline-none focus:border-[#E27D60]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#3B322C] mb-1">
                  Category Hint
                </label>
                <select
                  value={categoryHint}
                  onChange={(e) => setCategoryHint(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#F2ECE0]/60 border border-[#3B322C]/15 text-xs text-[#3B322C] focus:outline-none focus:border-[#E27D60]"
                >
                  <option value="auto">Auto-detect with Vision Model</option>
                  <option value="upperwear">Upperwear (Tees, shirts, knits)</option>
                  <option value="lowerwear">Lowerwear (Pants, jeans, shorts)</option>
                  <option value="footwear">Footwear (Shoes, sneakers)</option>
                  <option value="outerwear">Outerwear (Jackets, coats)</option>
                  <option value="accessories">Accessories (Bags, belts)</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={uploading || !file}
              className={`w-full py-3 rounded-xl text-xs font-semibold text-[#F9F6F0] transition-colors ${
                uploading || !file
                  ? "bg-[#3B322C]/30 cursor-not-allowed"
                  : "bg-[#E27D60] hover:bg-[#E27D60]/90"
              }`}
            >
              {uploading ? "Analyzing garment..." : "Upload & Analyze with CV"}
            </button>
          </form>
        )}
      </div>
    </Layout>
  );
}

